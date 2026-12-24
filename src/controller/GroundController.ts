import { DataSource } from "typeorm";
import { NextFunction, Request, Response } from "express";
import { TokenToAddress } from "../entity/TokenToAddress";
import { TokenToHash } from "../entity/TokenToHash";
import { TokenToTxid } from "../entity/TokenToTxid";
import { TokenConfiguration } from "../entity/TokenConfiguration";
import { TokenKey } from "../entity/TokenKey";
import { SendQueue } from "../entity/SendQueue";
import { PushLog } from "../entity/PushLog";
import { KeyValue } from "../entity/KeyValue";
import dataSource from "../data-source";
import { paths, components } from "../openapi/api";
import { ADDRESS_IGNORE_LIST } from "../address-ignore-list";
import { PUSH_IDENTITY_MAX_LENGTH, fitsVarcharColumn, isDataTooLongError, normalizeOs, PUSH_IDENTITY_REJECT_MESSAGE, pushIdentityFitsStorage } from "../push-identity";
import { ENQUEUE_MAX_BYTES, LIGHTNING_MEMO_MAX_LENGTH, NOTIFICATION_PAYLOAD_REJECT_MESSAGE, NOTIFICATION_PAYLOAD_TOO_LONG_MESSAGE, notificationPayloadIsSendable } from "../notification-payload";
import { loadSentTxs } from "../sent-txs";
import { parseEncKey, registerTokenKey } from "../token-key";
import { anyTransportEnabled, transportEnabled } from "../transports";
import { parseEndpoint } from "../endpoint-guard";
import { vapidPublicKey } from "../vapid";
require("dotenv").config();
const pck = require("../../package.json");
if (!process.env.JAWSDB_MARIA_URL || !anyTransportEnabled()) {
  console.error("not all env variables set");
  process.exit();
}

const LAST_PROCESSED_BLOCK = "LAST_PROCESSED_BLOCK";

export class GroundController {
  private _tokenToAddressRepository;
  private _tokenToHashRepository;
  private _tokenToTxidRepository;
  private _tokenConfigurationRepository;
  private _tokenKeyRepository;
  private _sendQueueRepository;
  private _connection: DataSource;

  constructor(connection: DataSource) {
    this._connection = connection;
  }

  get tokenToAddressRepository() {
    if (this._tokenToAddressRepository) {
      return this._tokenToAddressRepository;
    }

    this._tokenToAddressRepository = this._connection.getRepository(TokenToAddress);
    return this._tokenToAddressRepository;
  }

  get tokenToHashRepository() {
    if (this._tokenToHashRepository) {
      return this._tokenToHashRepository;
    }
    this._tokenToHashRepository = this._connection.getRepository(TokenToHash);
    return this._tokenToHashRepository;
  }

  get tokenToTxidRepository() {
    if (this._tokenToTxidRepository) {
      return this._tokenToTxidRepository;
    }

    this._tokenToTxidRepository = this._connection.getRepository(TokenToTxid);
    return this._tokenToTxidRepository;
  }

  get tokenConfigurationRepository() {
    if (this._tokenConfigurationRepository) {
      return this._tokenConfigurationRepository;
    }

    this._tokenConfigurationRepository = this._connection.getRepository(TokenConfiguration);
    return this._tokenConfigurationRepository;
  }

  get tokenKeyRepository() {
    if (this._tokenKeyRepository) {
      return this._tokenKeyRepository;
    }

    this._tokenKeyRepository = this._connection.getRepository(TokenKey);
    return this._tokenKeyRepository;
  }

  get sendQueueRepository() {
    if (this._sendQueueRepository) {
      return this._sendQueueRepository;
    }

    this._sendQueueRepository = this._connection.getRepository(SendQueue);
    return this._sendQueueRepository;
  }

  /**
   * Submit bitcoin addressess that you wish to be notified about to specific push token. Token serves as unique identifier of a device/user. Also, OS of the token
   *
   * @param request
   * @param response
   * @param next
   */
  async majorTomToGroundControl(request: Request, response: Response, next: NextFunction) {
    const body: paths["/majorTomToGroundControl"]["post"]["requestBody"]["content"]["application/json"] = request.body;

    // todo: checks that we are receiving data and that there are not too much records in it (probably 1000 addresses for a start is enough)

    if (!body.addresses || !Array.isArray(body.addresses)) {
      body.addresses = [];
    }
    if (!body.hashes || !Array.isArray(body.hashes)) {
      body.hashes = [];
    }
    if (!body.txids || !Array.isArray(body.txids)) {
      body.txids = [];
    }

    if (!body.token || !body.os) {
      response.status(500).send("token not provided");
      return;
    }
    if (this.rejectIfPushIdentityDoesNotFit(response, body.os, body.token)) return;

    // todo: refactor into single batch save
    for (const address of body.addresses) {
      if (!fitsVarcharColumn(address) || ADDRESS_IGNORE_LIST.includes(address)) {
        continue;
      }

      // todo: validate bitcoin address
      console.log(body.token, "->", address);
      try {
        await this.tokenToAddressRepository.save({
          address,
          token: body.token,
          os: body.os,
        });
      } catch (error) {
        if (error?.code !== "ER_DUP_ENTRY" && !isDataTooLongError(error)) throw error; // already subscribed
      }
    }

    // todo: refactor into single batch save
    for (const hash of body.hashes) {
      if (!fitsVarcharColumn(hash)) continue;
      // todo: validate hash
      console.log(body.token, "->", hash);
      try {
        await this.tokenToHashRepository.save({
          hash,
          token: body.token,
          os: body.os,
        });
      } catch (error) {
        if (error?.code !== "ER_DUP_ENTRY" && !isDataTooLongError(error)) throw error; // already subscribed
      }
    }

    // todo: refactor into single batch save
    for (const txid of body.txids) {
      if (!fitsVarcharColumn(txid)) continue;
      // todo: validate txid
      console.log(body.token, "->", txid);
      try {
        await this.tokenToTxidRepository.save({
          txid,
          token: body.token,
          os: body.os,
        });
      } catch (error) {
        if (error?.code !== "ER_DUP_ENTRY" && !isDataTooLongError(error)) throw error; // already subscribed
      }
    }
    response.status(201).send("");
  }

  async unsubscribe(request: Request, response: Response, next: NextFunction) {
    const body: paths["/unsubscribe"]["post"]["requestBody"]["content"]["application/json"] = request.body;
    // todo: checks that we are receiving data and that there are not too much records in it (probably 1000 addresses for a start is enough)

    if (!body.addresses || !Array.isArray(body.addresses)) {
      body.addresses = [];
    }
    if (!body.hashes || !Array.isArray(body.hashes)) {
      body.hashes = [];
    }
    if (!body.txids || !Array.isArray(body.txids)) {
      body.txids = [];
    }

    if (!body.token || !body.os) {
      response.status(500).send("token not provided");
      return;
    }

    for (const address of body.addresses) {
      const addressRecord = await this.tokenToAddressRepository.findOneBy({ os: body.os, token: body.token, address });
      if (addressRecord) await this.tokenToAddressRepository.remove(addressRecord);
    }

    for (const hash of body.hashes) {
      const hashRecord = await this.tokenToHashRepository.findOneBy({ os: body.os, token: body.token, hash });
      if (hashRecord) await this.tokenToHashRepository.remove(hashRecord);
    }

    for (const txid of body.txids) {
      const txidRecord = await this.tokenToTxidRepository.findOneBy({ os: body.os, token: body.token, txid });
      if (txidRecord) await this.tokenToTxidRepository.remove(txidRecord);
    }

    response.status(201).send("");
  }

  /**
   * POST request handler that notifies us that specific ln invoice was paid
   *
   * @param request
   * @param response
   * @param next
   */
  async lightningInvoiceGotSettled(request: Request, response: Response, next: NextFunction) {
    const body: paths["/lightningInvoiceGotSettled"]["post"]["requestBody"]["content"]["application/json"] = request.body;

    if (!body.hash) {
      response.status(500).send("preimage hash is not provided");
      return;
    }

    const hash = String(body.hash);
    const memo = typeof body.memo === "string" ? Array.from(body.memo).slice(0, LIGHTNING_MEMO_MAX_LENGTH).join("") : undefined;

    const tokenToHashAll = await this.tokenToHashRepository.find({
      where: {
        hash,
      },
    });
    for (const tokenToHash of tokenToHashAll) {
      process.env.VERBOSE && console.log("enqueueing to token", tokenToHash.token, tokenToHash.os);
      const pushNotification: components["schemas"]["PushNotificationLightningInvoicePaid"] = {
        sat: body.amt_paid_sat,
        badge: 1,
        type: 1,
        level: "transactions",
        os: normalizeOs(tokenToHash.os),
        token: tokenToHash.token,
        hash,
        memo,
      };

      await this.sendQueueRepository.save({
        data: JSON.stringify(pushNotification),
      });
    }

    response.status(200).send("");
  }

  async ping(request: Request, response: Response, next: NextFunction) {
    const keyValueRepository = this._connection.getRepository(KeyValue);
    const sendQueueRepository = this._connection.getRepository(SendQueue);
    const keyVal = await keyValueRepository.findOneBy({ key: LAST_PROCESSED_BLOCK });
    const send_queue_size = await sendQueueRepository.count();

    const sent_24h = await this._connection.createQueryBuilder(PushLog, "PushLog").where("PushLog.created >= NOW() - INTERVAL 24 HOUR AND PushLog.success = :success", { success: true }).getCount();
    const sent_txs = await loadSentTxs(this._connection);

    const serverInfo: paths["/ping"]["get"]["responses"]["200"]["content"]["application/json"] = {
      name: pck.name,
      description: pck.description,
      version: pck.version,
      uptime: Math.floor(process.uptime()),
      last_processed_block: keyVal ? +keyVal.value : 0,
      send_queue_size,
      sent_24h,
      ...(sent_txs ? { sent_txs } : {}),
      ...(vapidPublicKey() ? { vapid_public_key: vapidPublicKey() } : {}),
    };

    return serverInfo;
  }

  async setTokenConfiguration(request: Request, response: Response, next: NextFunction) {
    const body: paths["/setTokenConfiguration"]["post"]["requestBody"]["content"]["application/json"] = request.body;
    if (this.rejectIfPushIdentityDoesNotFit(response, body?.os, body?.token)) return;
    if (this.rejectIfOptionalColumnTooLong(response, body?.lang) || this.rejectIfOptionalColumnTooLong(response, body?.app_version)) return;
    const encKey = typeof body.enc === "undefined" ? undefined : parseEncKey(body.enc);
    if (encKey === null) {
      response.status(400).send("invalid enc");
      return;
    }
    if (encKey && body.os !== normalizeOs(body.os)) {
      // the sender looks the key up by the normalized os; under any other spelling it would never be found
      response.status(400).send("invalid os");
      return;
    }
    let endpoint: string | undefined;
    if (body.os === "unifiedpush") {
      if (!transportEnabled("unifiedpush")) {
        response.status(400).send("unifiedpush is not enabled");
        return;
      }
      // this transport has no unencrypted path, so a token is of no use without a key and the endpoint to deliver to
      if (encKey) {
        endpoint = parseEndpoint(body.endpoint, body.token);
        if (!endpoint) {
          response.status(400).send("invalid endpoint");
          return;
        }
      } else if (!(await this.tokenKeyRepository.findOneBy({ token: body.token, os: body.os }))) {
        response.status(400).send("enc required");
        return;
      }
    }
    let tokenConfig = await this.tokenConfigurationRepository.findOneBy({ token: body.token, os: body.os });
    if (!tokenConfig) {
      tokenConfig = new TokenConfiguration();
      tokenConfig.token = body.token;
      tokenConfig.os = body.os;
      try {
        await this.tokenConfigurationRepository.save(tokenConfig);
      } catch (error) {
        if (error?.code !== "ER_DUP_ENTRY") throw error;
        // lost a create race: a concurrent request already inserted this (token, os); use that row
        tokenConfig = await this.tokenConfigurationRepository.findOneBy({ token: body.token, os: body.os });
        if (!tokenConfig) throw error;
      }
    }

    if (encKey) {
      if ((await registerTokenKey(this.tokenKeyRepository, body.token, body.os, encKey, endpoint)) === "conflict") {
        response.status(409).send("encryption key conflict");
        return;
      }
    } else if (tokenConfig.redacted && typeof body.redacted !== "undefined" && !body.redacted && (await this.tokenKeyRepository.findOneBy({ token: body.token, os: body.os }))) {
      // a device that lost its key asked for contentless pushes. only the key holder may turn the content
      // back on, otherwise Apple or Google could do that and read what the lost key was protecting
      response.status(403).send("redacted cannot be disabled");
      return;
    }

    if (typeof body.level_all !== "undefined") tokenConfig.level_all = !!body.level_all;
    if (typeof body.level_transactions !== "undefined") tokenConfig.level_transactions = !!body.level_transactions;
    if (typeof body.level_price !== "undefined") tokenConfig.level_price = !!body.level_price;
    if (typeof body.level_news !== "undefined") tokenConfig.level_news = !!body.level_news;
    if (typeof body.level_tips !== "undefined") tokenConfig.level_tips = !!body.level_tips;
    if (typeof body.lang !== "undefined") tokenConfig.lang = String(body.lang);
    if (typeof body.app_version !== "undefined") tokenConfig.app_version = String(body.app_version);
    if (typeof body.redacted !== "undefined") tokenConfig.redacted = !!body.redacted;
    tokenConfig.last_online = new Date();

    await this.tokenConfigurationRepository.save(tokenConfig);
    // a server that does not know about encryption answers a request with a key the same way as any other.
    // this is how the device tells that its key was taken, and that hiding the content is now its own job
    response.status(200).send(encKey ? { encrypted: true } : "");
  }

  async enqueue(request: Request, response: Response, next: NextFunction) {
    const body: paths["/enqueue"]["post"]["requestBody"]["content"]["application/json"] = request.body;
    if (this.rejectIfPushIdentityDoesNotFit(response, body?.os, body?.token)) return;
    if (!notificationPayloadIsSendable(body)) {
      response.status(400).send(NOTIFICATION_PAYLOAD_REJECT_MESSAGE);
      return;
    }

    const data = JSON.stringify(body);
    if (Buffer.byteLength(data) > ENQUEUE_MAX_BYTES) {
      response.status(400).send(NOTIFICATION_PAYLOAD_TOO_LONG_MESSAGE);
      return;
    }

    process.env.VERBOSE && console.log("enqueueing", body);
    await this.sendQueueRepository.save({ data });
    response.status(200).send("");
  }

  async getTokenConfiguration(request: Request, response: Response, next: NextFunction) {
    const body: paths["/getTokenConfiguration"]["post"]["requestBody"]["content"]["application/json"] = request.body;
    if (this.rejectIfPushIdentityDoesNotFit(response, body?.os, body?.token)) return;
    let tokenConfig = await this.tokenConfigurationRepository.findOneBy({ token: body.token, os: body.os });
    if (!tokenConfig) {
      tokenConfig = new TokenConfiguration();
      tokenConfig.token = body.token;
      tokenConfig.os = body.os;
      try {
        await this.tokenConfigurationRepository.save(tokenConfig);
      } catch (error) {
        if (error?.code !== "ER_DUP_ENTRY") throw error;
        // lost a create race: a concurrent request already inserted this (token, os); use that row
        tokenConfig = await this.tokenConfigurationRepository.findOneBy({ token: body.token, os: body.os });
        if (!tokenConfig) throw error;
      }
    }

    const config: paths["/getTokenConfiguration"]["post"]["responses"]["200"]["content"]["application/json"] = {
      level_all: tokenConfig.level_all,
      level_news: tokenConfig.level_news,
      level_price: tokenConfig.level_price,
      level_transactions: tokenConfig.level_transactions,
      level_tips: tokenConfig.level_tips,
      redacted: tokenConfig.redacted,
      lang: tokenConfig.lang,
      app_version: tokenConfig.app_version,
    };

    return config;
  }

  private rejectIfPushIdentityDoesNotFit(response: Response, os: unknown, token: unknown): boolean {
    if (pushIdentityFitsStorage(os, token)) return false;
    response.status(400).send(PUSH_IDENTITY_REJECT_MESSAGE);
    return true;
  }

  private rejectIfOptionalColumnTooLong(response: Response, value: unknown): boolean {
    if (typeof value === "undefined") return false;
    if (String(value).length <= PUSH_IDENTITY_MAX_LENGTH) return false;
    response.status(400).send("lang or app_version too long");
    return true;
  }
}
