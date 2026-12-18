import "reflect-metadata";
import { SendQueue } from "./entity/SendQueue";
import { GroundControlToMajorTom } from "./class/GroundControlToMajorTom";
import { TokenConfiguration } from "./entity/TokenConfiguration";
import { TokenKey } from "./entity/TokenKey";
import { NOTIFICATION_LEVEL_NEWS, NOTIFICATION_LEVEL_PRICE, NOTIFICATION_LEVEL_TIPS, NOTIFICATION_LEVEL_TRANSACTIONS } from "./openapi/constants";
import dataSource from "./data-source";
import { components } from "./openapi/api";
import { isDataTooLongError, PUSH_IDENTITY_MAX_LENGTH, pushIdentityFitsStorage } from "./push-identity";
import { MalformedNotificationError, notificationPayloadIsSendable } from "./notification-payload";
import { planDelivery } from "./encrypted-push";
import { transportConfigError, transportEnabled } from "./transports";
require("dotenv").config();
if (transportConfigError()) {
  console.error("not all env variables set:", transportConfigError());
  process.exit();
}

process
  .on("unhandledRejection", (reason, p) => {
    console.error(reason, "Unhandled Rejection at Promise", p);
    process.exit(1);
  })
  .on("uncaughtException", (err) => {
    console.error(err, "Uncaught Exception thrown");
    process.exit(1);
  });

dataSource
  .initialize()
  .then(async (connection) => {
    // start worker
    console.log("db connected");
    console.log("running groundcontrol worker-sender");
    console.log(require("fs").readFileSync("./bowie.txt").toString("ascii"));

    const sendQueueRepository = dataSource.getRepository(SendQueue);
    const tokenConfigurationRepository = dataSource.getRepository(TokenConfiguration);
    const tokenKeyRepository = dataSource.getRepository(TokenKey);

    while (1) {
      // getting random record so multiple workers wont fight for the same record to send
      const [record] = await sendQueueRepository
        .createQueryBuilder()
        .orderBy("RAND()") // mysql-specific
        .limit(1)
        .getMany();
      // ^^^ 'order by rand' is suboptimal, but will have to do for now, especially if we are aiming to keep
      // queue table near-empty

      if (!record) {
        await new Promise((resolve) => setTimeout(resolve, Math.floor(Math.random() * (60000 - 1000 + 1)) + 1000, false));
        continue;
      }
      // we atomically lock this record via mariadb's GET_LOCK and typeorm's raw query to allow us
      // run multiple sender workers in parallel

      const query = `SELECT GET_LOCK(?, ?) as result`;
      const result = await sendQueueRepository.query(query, [`send${record.id}`, 0]);
      if (result[0].result !== 1) {
        process.env.VERBOSE && console.log("could not acquire lock, skipping record");
        continue;
      }

      let payload;
      try {
        payload = JSON.parse(record.data);
      } catch (_) {
        process.env.VERBOSE && console.warn("bad json in data:", record.data);
        await sendQueueRepository.remove(record);
        continue;
      }

      // validate before querying: a missing identity throws in findOneBy, and a token longer
      // than token_configuration.token (varchar) raises ER_DATA_TOO_LONG. Either way the
      // poison record stays in the queue and the worker crash-loops unless we drop it here.
      if (!pushIdentityFitsStorage(payload?.os, payload?.token)) {
        const tokenLength = typeof payload?.token === "string" ? payload.token.length : 0;
        const osLength = typeof payload?.os === "string" ? payload.os.length : 0;
        console.warn(`dropping send_queue id=${record.id}: os/token missing or longer than ${PUSH_IDENTITY_MAX_LENGTH} (os length=${osLength}, token length=${tokenLength})`);
        await sendQueueRepository.remove(record);
        continue;
      }

      if (!transportEnabled(payload.os)) {
        console.warn(`dropping send_queue id=${record.id}: no transport for os ${payload.os}`);
        await sendQueueRepository.remove(record);
        continue;
      }

      let tokenConfig = await tokenConfigurationRepository.findOneBy({ os: payload.os, token: payload.token });
      if (!tokenConfig) {
        tokenConfig = new TokenConfiguration();
        tokenConfig.os = payload.os;
        tokenConfig.token = payload.token;
        try {
          await tokenConfigurationRepository.save(tokenConfig);
        } catch (error) {
          if (isDataTooLongError(error)) {
            console.warn(`dropping send_queue id=${record.id}: value exceeds token_configuration column length`);
            await sendQueueRepository.remove(record);
            continue;
          }
          if (error?.code !== "ER_DUP_ENTRY") throw error;
          // lost a create race with the API or another worker; use the existing row
          tokenConfig = await tokenConfigurationRepository.findOneBy({ os: payload.os, token: payload.token });
          if (!tokenConfig) throw error;
        }
      }

      let unsubscribed = false;

      if (!tokenConfig.level_all) unsubscribed = true; // user unsubscribed from all
      switch (payload.level) {
        case NOTIFICATION_LEVEL_TRANSACTIONS:
          if (!tokenConfig.level_transactions) unsubscribed = true;
          break;
        case NOTIFICATION_LEVEL_NEWS:
          if (!tokenConfig.level_news) unsubscribed = true;
          break;
        case NOTIFICATION_LEVEL_PRICE:
          if (!tokenConfig.level_price) unsubscribed = true;
          break;
        case NOTIFICATION_LEVEL_TIPS:
          if (!tokenConfig.level_tips) unsubscribed = true;
          break;
      }

      if (unsubscribed) {
        await sendQueueRepository.remove(record);
        continue;
      }

      // redacted: user wants to hide contents from apple/google. a token with a key gets ciphertext instead
      const tokenKey = await tokenKeyRepository.findOneBy({ os: payload.os, token: payload.token });
      const delivery = planDelivery(payload, !!tokenConfig.redacted, tokenKey, Date.now());
      if (!delivery) {
        console.warn(`dropping send_queue id=${record.id}: nothing to send`);
        await sendQueueRepository.remove(record);
        continue;
      }
      if ("plain" in delivery) payload = delivery.plain;

      if (!notificationPayloadIsSendable(payload)) {
        console.warn(`dropping send_queue id=${record.id}: type ${payload?.type} notification is missing a required field`);
        await sendQueueRepository.remove(record);
        continue;
      }

      const timeoutId = setTimeout(() => {
        console.error("timeout pushing to token, comitting suicide");
        process.exit(2);
      }, 21000);
      try {
        // only the credentials of the transport in use: the other one may be not configured at all
        const serverKey = payload.os === "android" ? await GroundControlToMajorTom.getGoogleCredentials() : "";
        const apnsJwt = payload.os === "ios" ? GroundControlToMajorTom.getApnsJwtToken() : "";
        if ("encrypted" in delivery) {
          process.env.VERBOSE && console.log("pushing encrypted to token", payload.token, payload.os);
          await GroundControlToMajorTom.pushEncrypted(connection, serverKey, apnsJwt, { token: payload.token, os: payload.os, endpoint: tokenKey.endpoint }, delivery.encrypted);
          await sendQueueRepository.remove(record);
          continue;
        }
        switch (payload.type) {
          case 2:
            payload = <components["schemas"]["PushNotificationOnchainAddressGotPaid"]>payload;
            process.env.VERBOSE && console.log("pushing to token", payload.token, payload.os);
            await GroundControlToMajorTom.pushOnchainAddressWasPaid(connection, serverKey, apnsJwt, payload);
            await sendQueueRepository.remove(record);
            break;
          case 3:
            payload = <components["schemas"]["PushNotificationOnchainAddressGotUnconfirmedTransaction"]>payload;
            process.env.VERBOSE && console.log("pushing to token", payload.token, payload.os);
            await GroundControlToMajorTom.pushOnchainAddressGotUnconfirmedTransaction(connection, serverKey, apnsJwt, payload);
            await sendQueueRepository.remove(record);
            break;
          case 1:
            payload = <components["schemas"]["PushNotificationLightningInvoicePaid"]>payload;
            process.env.VERBOSE && console.log("pushing to token", payload.token, payload.os);
            await GroundControlToMajorTom.pushLightningInvoicePaid(connection, serverKey, apnsJwt, payload);
            await sendQueueRepository.remove(record);
            break;
          case 4:
            payload = <components["schemas"]["PushNotificationTxidGotConfirmed"]>payload;
            process.env.VERBOSE && console.log("pushing to token", payload.token, payload.os);
            await GroundControlToMajorTom.pushOnchainTxidGotConfirmed(connection, serverKey, apnsJwt, payload);
            await sendQueueRepository.remove(record);
            break;
          case 5:
            payload = <components["schemas"]["PushNotificationMessage"]>payload;
            process.env.VERBOSE && console.log("pushing to token", payload.token, payload.os);
            await GroundControlToMajorTom.pushMessage(connection, serverKey, apnsJwt, payload);
            await sendQueueRepository.remove(record);
            break;
          default:
            process.env.VERBOSE && console.warn("malformed payload:", payload);
            await sendQueueRepository.remove(record);
        }
      } catch (error) {
        if (error instanceof MalformedNotificationError) {
          console.warn(`dropping send_queue id=${record.id}: ${error.message}`);
          await sendQueueRepository.remove(record);
          continue;
        }
        throw error;
      } finally {
        clearTimeout(timeoutId);
      }
    }
  })
  .catch((error) => {
    console.error("exception in sender:", error, "comitting suicide");
    process.exit(1);
  });
