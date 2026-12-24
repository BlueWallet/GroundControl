import { GoogleAuth } from "google-auth-library";
import { DataSource } from "typeorm";
import { PushLog } from "../entity/PushLog";
import { TokenToAddress } from "../entity/TokenToAddress";
import { TokenToHash } from "../entity/TokenToHash";
import { TokenToTxid } from "../entity/TokenToTxid";
import { components } from "../openapi/api";
import { StringUtils } from "../utils/stringUtils";
import { assertNotificationPayloadIsSendable } from "../notification-payload";
import { anyTransportEnabled, transportEnabled } from "../transports";
import { sendWebPush } from "../unifiedpush";
import { vapidAuthorization } from "../vapid";
const jwt = require("jsonwebtoken");
const http2 = require("http2");
require("dotenv").config();

const MARIADB_TEXT_MAX_BYTES = 65535;
const LOG_PREVIEW_LENGTH = 1024;

if (!anyTransportEnabled()) {
  console.error("not all env variables set");
  process.exit();
}

let auth: GoogleAuth;
if (transportEnabled("android")) {
  const keyFileStr = Buffer.from(process.env.GOOGLE_KEY_FILE, "hex").toString("ascii");
  require("fs").writeFileSync("/tmp/google_key_file.json", keyFileStr, { encoding: "ascii" });
  auth = new GoogleAuth({
    keyFile: "/tmp/google_key_file.json",
    scopes: "https://www.googleapis.com/auth/cloud-platform",
  });
}

/**
 * Since we cant attach any code to openapi schema definition, this is a repository of transforming pushnotification object
 * (thats created from apenapi schema) to actual payload thats gona be pushed to fcm/apns. In most basic case we would
 * need to only fill title/body according to user language.
 *
 * One method per each notification type.
 *
 * @see https://dev.to/jakubkoci/react-native-push-notifications-313i
 * @see https://developer.apple.com/documentation/usernotifications/setting_up_a_remote_notification_server/sending_notification_requests_to_apns
 * @see https://developer.apple.com/documentation/usernotifications/setting_up_a_remote_notification_server/generating_a_remote_notification
 * @see https://firebase.google.com/docs/cloud-messaging/http-server-ref
 */
export class GroundControlToMajorTom {
  protected static _jwtToken: string = "";
  protected static _jwtTokenMicroTimestamp: number = 0;

  static async getGoogleCredentials() {
    const client = await auth.getClient();
    const accessTokenResponse = await client.getAccessToken();
    return accessTokenResponse.token; // `accessTokenResponse.token` contains the short-lived access token
  }

  static getApnsJwtToken(): string {
    if (+new Date() - GroundControlToMajorTom._jwtTokenMicroTimestamp < 1800 * 1000) {
      return GroundControlToMajorTom._jwtToken;
    }

    const key = Buffer.from(process.env.APNS_P8, "hex").toString("utf8");
    const jwtToken = jwt.sign(
      {
        iss: process.env.APPLE_TEAM_ID, // "team ID" of your developer account
        iat: Math.round(+new Date() / 1000),
      },
      key,
      {
        header: {
          alg: "ES256",
          kid: process.env.APNS_P8_KID, // issuer key which is "key ID" of your p8 file
        },
      }
    );

    GroundControlToMajorTom._jwtTokenMicroTimestamp = +new Date();
    GroundControlToMajorTom._jwtToken = jwtToken;

    return jwtToken;
  }

  static async pushOnchainAddressGotUnconfirmedTransaction(
    dataSource: DataSource,
    serverKey: string,
    apnsP8: string,
    pushNotification: components["schemas"]["PushNotificationOnchainAddressGotUnconfirmedTransaction"]
  ): Promise<void> {
    assertNotificationPayloadIsSendable(pushNotification);
    const fcmPayload = {
      message: {
        token: "",
        data: {
          badge: String(pushNotification.badge),
          tag: pushNotification.txid,
        },
        notification: {
          title: "New unconfirmed transaction",
          body: "You received new transfer on " + StringUtils.shortenAddress(pushNotification.address),
        },
      },
    };

    const apnsPayload = {
      aps: {
        badge: pushNotification.badge,
        alert: {
          title: "New Transaction - Pending",
          body: "Received transaction on " + StringUtils.shortenAddress(pushNotification.address),
        },
        sound: "default",
      },
      data: {},
    };

    if (pushNotification.os === "android") return GroundControlToMajorTom._pushToFcm(dataSource, serverKey, pushNotification.token, fcmPayload, pushNotification);
    if (pushNotification.os === "ios") return GroundControlToMajorTom._pushToApns(dataSource, apnsP8, pushNotification.token, apnsPayload, pushNotification, pushNotification.txid);
  }

  static async pushOnchainTxidGotConfirmed(dataSource: DataSource, serverKey: string, apnsP8: string, pushNotification: components["schemas"]["PushNotificationTxidGotConfirmed"]): Promise<void> {
    assertNotificationPayloadIsSendable(pushNotification);
    const fcmPayload = {
      message: {
        data: {
          badge: String(pushNotification.badge),
          tag: pushNotification.txid,
        },
        notification: {
          title: "Transaction - Confirmed",
          body: "Your transaction " + StringUtils.shortenTxid(pushNotification.txid) + " has been confirmed",
        },
      },
    };

    const apnsPayload = {
      aps: {
        badge: pushNotification.badge,
        alert: {
          title: "Transaction - Confirmed",
          body: "Your transaction " + StringUtils.shortenTxid(pushNotification.txid) + " has been confirmed",
        },
        sound: "default",
      },
      data: {},
    };

    if (pushNotification.os === "android") return GroundControlToMajorTom._pushToFcm(dataSource, serverKey, pushNotification.token, fcmPayload, pushNotification);
    if (pushNotification.os === "ios") return GroundControlToMajorTom._pushToApns(dataSource, apnsP8, pushNotification.token, apnsPayload, pushNotification, pushNotification.txid);
  }

  static async pushMessage(dataSource: DataSource, serverKey: string, apnsP8: string, pushNotification: components["schemas"]["PushNotificationMessage"]): Promise<void> {
    const fcmPayload = {
      message: {
        data: {},
        notification: {
          title: "Message",
          body: pushNotification.text,
        },
      },
    };

    const apnsPayload = {
      aps: {
        badge: pushNotification.badge,
        alert: {
          title: "Message",
          body: pushNotification.text,
        },
        sound: "default",
      },
      data: {},
    };

    if (pushNotification.os === "android") return GroundControlToMajorTom._pushToFcm(dataSource, serverKey, pushNotification.token, fcmPayload, pushNotification);
    if (pushNotification.os === "ios") return GroundControlToMajorTom._pushToApns(dataSource, apnsP8, pushNotification.token, apnsPayload, pushNotification, pushNotification.txid);
  }

  static async pushOnchainAddressWasPaid(dataSource: DataSource, serverKey: string, apnsP8: string, pushNotification: components["schemas"]["PushNotificationOnchainAddressGotPaid"]): Promise<void> {
    assertNotificationPayloadIsSendable(pushNotification);
    const fcmPayload = {
      message: {
        token: "",
        data: {
          badge: String(pushNotification.badge),
          tag: pushNotification.txid,
        },
        notification: {
          title: "+" + pushNotification.sat + " sats",
          body: "Received on " + StringUtils.shortenAddress(pushNotification.address),
        },
      },
    };

    const apnsPayload = {
      aps: {
        badge: pushNotification.badge,
        alert: {
          title: "+" + pushNotification.sat + " sats",
          body: "Received on " + StringUtils.shortenAddress(pushNotification.address),
        },
        sound: "default",
      },
      data: {},
    };

    if (pushNotification.os === "android") return GroundControlToMajorTom._pushToFcm(dataSource, serverKey, pushNotification.token, fcmPayload, pushNotification);
    if (pushNotification.os === "ios") return GroundControlToMajorTom._pushToApns(dataSource, apnsP8, pushNotification.token, apnsPayload, pushNotification, pushNotification.txid);
  }

  static async pushLightningInvoicePaid(dataSource: DataSource, serverKey: string, apnsP8: string, pushNotification: components["schemas"]["PushNotificationLightningInvoicePaid"]): Promise<void> {
    const fcmPayload = {
      message: {
        data: {
          badge: String(pushNotification.badge),
          tag: pushNotification.hash,
        },
        notification: {
          body: "Paid: " + (pushNotification.memo || "your invoice"),
          title: "+" + pushNotification.sat + " sats",
        },
      },
    };

    const apnsPayload = {
      aps: {
        badge: pushNotification.badge,
        alert: {
          title: "+" + pushNotification.sat + " sats",
          body: "Paid: " + (pushNotification.memo || "your invoice"),
        },
        sound: "default",
      },
      data: {},
    };

    if (pushNotification.os === "android") return GroundControlToMajorTom._pushToFcm(dataSource, serverKey, pushNotification.token, fcmPayload, pushNotification);
    if (pushNotification.os === "ios") return GroundControlToMajorTom._pushToApns(dataSource, apnsP8, pushNotification.token, apnsPayload, pushNotification, pushNotification.hash);
  }

  /**
   * For a token that has an encryption key. Apple and Google get the ciphertext and nothing else:
   * no title, no badge, no data fields. The app decrypts and builds the text itself.
   */
  static async pushEncrypted(dataSource: DataSource, serverKey: string, apnsP8: string, target: { token: string; os: string; endpoint?: string }, push: { body: Buffer; collapseId?: string }): Promise<void> {
    const enc = push.body.toString("base64url");
    const noDataFields = {} as components["schemas"]["PushNotificationBase"];

    // data-only and high priority, so that the app is woken up to decrypt it
    const fcmPayload = { message: { data: { enc }, android: { priority: "HIGH", ttl: "86400s" } } };

    // the alert is what the user sees if the app's notification extension cannot decrypt
    const apnsPayload = { aps: { alert: { body: "New notification" }, "mutable-content": 1, sound: "default" }, enc, data: {} };

    if (target.os === "android") return GroundControlToMajorTom._pushToFcm(dataSource, serverKey, target.token, fcmPayload, noDataFields);
    if (target.os === "ios") return GroundControlToMajorTom._pushToApns(dataSource, apnsP8, target.token, apnsPayload, noDataFields, push.collapseId);
    if (target.os === "unifiedpush" && target.endpoint) return GroundControlToMajorTom._pushToUnifiedPush(dataSource, target.token, target.endpoint, push);
    console.warn(`nowhere to send an encrypted push for os ${target.os}`);
  }

  // the queue is sent one by one, so a push server that does not answer holds up everybody for the length of
  // the timeout. after a failure its host gets a pause, and messages for it are skipped meanwhile
  protected static unreachableUntil: Record<string, number> = {};

  protected static async _pushToUnifiedPush(dataSource: DataSource, token: string, endpoint: string, push: { body: Buffer; collapseId?: string }): Promise<void> {
    const paused = GroundControlToMajorTom.unreachableUntil;
    const host = String(endpoint.split("/")[2]).toLowerCase(); // endpoints are stored without userinfo, so this is host and port
    let response = "skipped: host did not respond a moment ago";
    let success = false;
    if (!(paused[host] > Date.now())) {
      try {
        // Topic makes the push server replace an undelivered message about the same event; it is limited to 32 characters
        const status = await sendWebPush(endpoint, push.body, { topic: push.collapseId?.slice(0, 32), authorization: vapidAuthorization(endpoint, Date.now()) });
        response = String(status);
        success = status >= 200 && status < 300;
        if (status === 404 || status === 410) await GroundControlToMajorTom.killDeadToken(dataSource, token);
      } catch (error) {
        // the endpoint is a server of the user's choice. when it is down the message is lost, and the sender goes on with the queue
        response = String(error?.message ?? error);
        for (const key of Object.keys(paused)) if (paused[key] <= Date.now()) delete paused[key];
        paused[host] = Date.now() + 60000;
      }
    }

    await GroundControlToMajorTom.savePushLog(dataSource, { token, os: "unifiedpush", payload: "", response, success });
  }

  protected static async _pushToApns(dataSource: DataSource, apnsP8: string, token: string, apnsPayload: object, pushNotification: components["schemas"]["PushNotificationBase"], collapseId): Promise<void> {
    for (const dataKey of Object.keys(pushNotification)) {
      if (["token", "os", "badge", "level"].includes(dataKey)) continue;
      apnsPayload["data"][dataKey] = pushNotification[dataKey];
    }
    const payload = JSON.stringify(apnsPayload);
    const client = http2.connect("https://api.push.apple.com");
    client.on("error", (err) => console.error(err));
    const response = await new Promise<Record<string, unknown>>((resolve) => {
      const headers = {
        ":method": "POST",
        "apns-topic": process.env.APNS_TOPIC,
        "apns-collapse-id": collapseId,
        "apns-expiration": Math.floor(+new Date() / 1000 + 3600 * 24),
        ":scheme": "https",
        ":path": "/3/device/" + token,
        authorization: `bearer ${apnsP8}`,
      };
      const request = client.request(headers);

      let responseHeaders = {};
      request.on("response", (headers) => {
        responseHeaders = headers;
      });
      request.on("error", (err) => {
        console.error("Apple push error:", err);
        resolve({ error: err });
      });

      request.setEncoding("utf8");

      let data = "";
      request.on("data", (chunk) => {
        data += chunk;
      });
      request.on("end", () => resolve({ ...responseHeaders, data }));
      request.end(payload);
    });
    client.close();
    GroundControlToMajorTom.processApnsResponse(dataSource, response, token);
    await GroundControlToMajorTom.savePushLog(dataSource, {
      token,
      os: "ios",
      payload,
      response: JSON.stringify(response),
      success: response[":status"] === 200,
    });
  }

  protected static async _pushToFcm(dataSource: DataSource, bearer: string, token: string, fcmPayload: object, pushNotification: components["schemas"]["PushNotificationBase"]): Promise<void> {
    fcmPayload["message"]["token"] = token;

    // now, we pass some of the notification properties as data properties to FCM payload:
    for (let dataKey of Object.keys(pushNotification)) {
      if (["token", "os", "badge"].includes(dataKey)) continue;
      fcmPayload["message"]["data"][dataKey] = String(pushNotification[dataKey]);
    }

    // @ts-ignore
    const rawResponse = await fetch(`https://fcm.googleapis.com/v1/projects/${process.env.GOOGLE_PROJECT_ID}/messages:send`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${bearer}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(Object.assign({}, fcmPayload)),
    });

    let responseText = "";
    try {
      responseText = await rawResponse.text();
    } catch (error) {
      console.error("error getting response from FCM", error);
    }

    delete fcmPayload["message"]["token"]; // compacting a bit, we dont need token in payload as well

    const success = GroundControlToMajorTom.processFcmResponse(dataSource, responseText, token);

    await GroundControlToMajorTom.savePushLog(dataSource, {
      token: token,
      os: "android",
      payload: JSON.stringify(fcmPayload),
      response: responseText,
      success,
    });
  }

  private static async savePushLog(dataSource: DataSource, row: Omit<PushLog, "id" | "created">): Promise<void> {
    for (const field of ["payload", "response"] as const) {
      const text = row[field];
      if (Buffer.byteLength(text) <= MARIADB_TEXT_MAX_BYTES) continue;

      // Keep the payload structure and metadata when shortening the message is enough.
      if (field === "payload") {
        row.payload = JSON.stringify(JSON.parse(text), (_, value) => {
          if (typeof value !== "string" || value.length <= LOG_PREVIEW_LENGTH) return value;
          return Array.from(value).slice(0, LOG_PREVIEW_LENGTH).join("") + "…";
        });
        if (Buffer.byteLength(row.payload) <= MARIADB_TEXT_MAX_BYTES) continue;
      }

      // Many small fields or an oversized provider response can also exceed TEXT.
      row[field] = JSON.stringify({ truncated: true, preview: text.slice(0, LOG_PREVIEW_LENGTH) });
    }
    await dataSource.getRepository(PushLog).save(row);
  }

  static async killDeadToken(dataSource: DataSource, token: string) {
    console.log("deleting dead token", token);
    try {
      await dataSource.getRepository(TokenToAddress).createQueryBuilder().delete().where("token = :token", { token }).execute();
      await dataSource.getRepository(TokenToTxid).createQueryBuilder().delete().where("token = :token", { token }).execute();
      await dataSource.getRepository(TokenToHash).createQueryBuilder().delete().where("token = :token", { token }).execute();
    } catch (error) {
      // callers in the APNS/FCM response path do not await this. a rejection here
      // becomes an unhandledRejection and the sender process exits.
      console.error("failed to delete dead token", token, error);
    }
  }

  static processFcmResponse(dataSource: DataSource, responseText: string, token: string): boolean {
    try {
      const response = JSON.parse(responseText);

      if (response?.error) {
        if (response.error.code === 404) {
          GroundControlToMajorTom.killDeadToken(dataSource, token);
          return false;
        }

        // additonal check for the same thing, just for any case
        if (Array.isArray(response?.error?.details)) {
          for (const detail of response.error.details) {
            if (detail.errorCode === "UNREGISTERED") {
              GroundControlToMajorTom.killDeadToken(dataSource, token);
              return false;
            }
          }
        }
      }

      if (response?.name) {
        // thats a sign that payload is accepted and might be delivered
        return true;
      }
    } catch (_) {
      console.error("error parsing FCM response", responseText);
      return false;
    }

    return false;
  }

  static processApnsResponse(dataSource: DataSource, response, token: string) {
    if (response && response.data) {
      try {
        console.log("parsing", response.data);
        const data = JSON.parse(response.data);
        if (data && data.reason && ["Unregistered", "BadDeviceToken", "DeviceTokenNotForTopic"].includes(data.reason)) return GroundControlToMajorTom.killDeadToken(dataSource, token);
      } catch (_) {}
    }
  }
}
