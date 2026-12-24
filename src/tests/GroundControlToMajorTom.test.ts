import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { EventEmitter } from "events";
import { DataSource } from "typeorm";
import { components } from "../openapi/api";

// Mock all TypeORM entities to avoid decorator issues
vi.mock("../entity/PushLog", () => ({
  PushLog: class PushLog {},
}));
vi.mock("../entity/TokenToAddress", () => ({
  TokenToAddress: class TokenToAddress {},
}));
vi.mock("../entity/TokenToHash", () => ({
  TokenToHash: class TokenToHash {},
}));
vi.mock("../entity/TokenToTxid", () => ({
  TokenToTxid: class TokenToTxid {},
}));

// Mock dependencies
vi.mock("google-auth-library");
vi.mock("jsonwebtoken");
vi.mock("../unifiedpush", () => ({
  sendWebPush: vi.fn(),
}));
vi.mock("dotenv", () => ({
  config: vi.fn(),
}));

// Mock environment variables
const originalEnv = { ...process.env };

describe("GroundControlToMajorTom", () => {
  let mockDataSource: DataSource;
  let mockRepository: any;
  let mockQueryBuilder: any;
  let GroundControlToMajorTom: any;
  let PushLog: any;
  let TokenToAddress: any;
  let TokenToHash: any;
  let TokenToTxid: any;

  beforeEach(async () => {
    // Reset mocks
    vi.clearAllMocks();

    // Set up environment variables
    process.env.APNS_P8 = "6d6f636b5f6170706c655f6b6579";
    process.env.APPLE_TEAM_ID = "MOCK_TEAM_ID";
    process.env.APNS_P8_KID = "MOCK_KEY_ID";
    process.env.GOOGLE_KEY_FILE = "6d6f636b5f676f6f676c655f6b6579";
    process.env.GOOGLE_PROJECT_ID = "mock-project-id";
    process.env.APNS_TOPIC = "com.mock.app";

    // Mock QueryBuilder
    mockQueryBuilder = {
      delete: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      execute: vi.fn().mockResolvedValue({}),
    };

    // Mock Repository
    mockRepository = {
      save: vi.fn().mockResolvedValue({}),
      createQueryBuilder: vi.fn().mockReturnValue(mockQueryBuilder),
    };

    // Mock DataSource
    mockDataSource = {
      getRepository: vi.fn().mockReturnValue(mockRepository),
    } as any;

    // Mock global fetch
    global.fetch = vi.fn();

    // Dynamically import the class after setting up environment
    // The sender uses require("fs"), which vi.mock does not intercept.
    vi.spyOn(require("fs"), "writeFileSync").mockImplementation(() => {});
    const groundControlModule = await import("../class/GroundControlToMajorTom");
    GroundControlToMajorTom = groundControlModule.GroundControlToMajorTom;

    const entityModules = await Promise.all([import("../entity/PushLog"), import("../entity/TokenToAddress"), import("../entity/TokenToHash"), import("../entity/TokenToTxid")]);

    [PushLog, TokenToAddress, TokenToHash, TokenToTxid] = entityModules.map((m) => Object.values(m)[0]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    // Restore original environment
    process.env = { ...originalEnv };
  });

  describe("getApnsJwtToken", () => {
    it("should return cached JWT token if still valid", () => {
      const mockToken = "cached-jwt-token";
      // Set static properties directly
      (GroundControlToMajorTom as any)._jwtToken = mockToken;
      (GroundControlToMajorTom as any)._jwtTokenMicroTimestamp = Date.now();

      const result = GroundControlToMajorTom.getApnsJwtToken();

      expect(result).toBe(mockToken);
    });
  });

  describe("pushOnchainAddressGotUnconfirmedTransaction", () => {
    const mockPushNotification: components["schemas"]["PushNotificationOnchainAddressGotUnconfirmedTransaction"] = {
      type: 3,
      token: "mock-token",
      os: "android",
      badge: 5,
      level: "transactions",
      sat: 50000,
      address: "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh",
      txid: "abc123def456789",
    };

    it("should call FCM for Android devices", async () => {
      const mockFcmPush = vi.spyOn(GroundControlToMajorTom as any, "_pushToFcm").mockResolvedValue(undefined);

      await GroundControlToMajorTom.pushOnchainAddressGotUnconfirmedTransaction(mockDataSource, "server-key", "apns-p8", mockPushNotification);

      expect(mockFcmPush).toHaveBeenCalledWith(
        mockDataSource,
        "server-key",
        "mock-token",
        expect.objectContaining({
          message: expect.objectContaining({
            data: expect.objectContaining({
              badge: "5",
              tag: "abc123def456789",
            }),
            notification: expect.objectContaining({
              title: "New unconfirmed transaction",
              body: expect.stringContaining("bc1qx....0wlh"),
            }),
          }),
        }),
        mockPushNotification
      );
    });

    it("should call APNS for iOS devices", async () => {
      const iosPushNotification = { ...mockPushNotification, os: "ios" as const };
      const mockApnsPush = vi.spyOn(GroundControlToMajorTom as any, "_pushToApns").mockResolvedValue(undefined);

      await GroundControlToMajorTom.pushOnchainAddressGotUnconfirmedTransaction(mockDataSource, "server-key", "apns-p8", iosPushNotification);

      expect(mockApnsPush).toHaveBeenCalledWith(
        mockDataSource,
        "apns-p8",
        "mock-token",
        expect.objectContaining({
          aps: expect.objectContaining({
            badge: 5,
            alert: expect.objectContaining({
              title: "New Transaction - Pending",
              body: expect.stringContaining("bc1qx....0wlh"),
            }),
            sound: "default",
          }),
        }),
        iosPushNotification,
        "abc123def456789"
      );
    });
  });

  describe("pushOnchainTxidGotConfirmed", () => {
    const mockPushNotification: components["schemas"]["PushNotificationTxidGotConfirmed"] = {
      type: 4,
      token: "mock-token",
      os: "android",
      badge: 3,
      level: "transactions",
      txid: "abc123def456789",
    };

    it("should call FCM for Android devices", async () => {
      const mockFcmPush = vi.spyOn(GroundControlToMajorTom as any, "_pushToFcm").mockResolvedValue(undefined);

      await GroundControlToMajorTom.pushOnchainTxidGotConfirmed(mockDataSource, "server-key", "apns-p8", mockPushNotification);

      expect(mockFcmPush).toHaveBeenCalledWith(
        mockDataSource,
        "server-key",
        "mock-token",
        expect.objectContaining({
          message: expect.objectContaining({
            data: expect.objectContaining({
              badge: "3",
              tag: "abc123def456789",
            }),
            notification: expect.objectContaining({
              title: "Transaction - Confirmed",
              body: expect.stringContaining("abc12....6789"),
            }),
          }),
        }),
        mockPushNotification
      );
    });

    it("should call APNS for iOS devices", async () => {
      const iosPushNotification = { ...mockPushNotification, os: "ios" as const };
      const mockApnsPush = vi.spyOn(GroundControlToMajorTom as any, "_pushToApns").mockResolvedValue(undefined);

      await GroundControlToMajorTom.pushOnchainTxidGotConfirmed(mockDataSource, "server-key", "apns-p8", iosPushNotification);

      expect(mockApnsPush).toHaveBeenCalledWith(
        mockDataSource,
        "apns-p8",
        "mock-token",
        expect.objectContaining({
          aps: expect.objectContaining({
            badge: 3,
            alert: expect.objectContaining({
              title: "Transaction - Confirmed",
              body: expect.stringContaining("abc12....6789"),
            }),
          }),
        }),
        iosPushNotification,
        "abc123def456789"
      );
    });
  });

  describe("pushMessage", () => {
    const mockPushNotification: components["schemas"]["PushNotificationMessage"] = {
      type: 5,
      token: "mock-token",
      os: "android",
      badge: 1,
      level: "transactions",
      text: "Hello, this is a test message!",
      txid: "optional-txid",
    };

    it("should call FCM for Android devices", async () => {
      const mockFcmPush = vi.spyOn(GroundControlToMajorTom as any, "_pushToFcm").mockResolvedValue(undefined);

      await GroundControlToMajorTom.pushMessage(mockDataSource, "server-key", "apns-p8", mockPushNotification);

      expect(mockFcmPush).toHaveBeenCalledWith(
        mockDataSource,
        "server-key",
        "mock-token",
        expect.objectContaining({
          message: expect.objectContaining({
            data: {},
            notification: expect.objectContaining({
              title: "Message",
              body: "Hello, this is a test message!",
            }),
          }),
        }),
        mockPushNotification
      );
    });

    it("should call APNS for iOS devices", async () => {
      const iosPushNotification = { ...mockPushNotification, os: "ios" as const };
      const mockApnsPush = vi.spyOn(GroundControlToMajorTom as any, "_pushToApns").mockResolvedValue(undefined);

      await GroundControlToMajorTom.pushMessage(mockDataSource, "server-key", "apns-p8", iosPushNotification);

      expect(mockApnsPush).toHaveBeenCalledWith(
        mockDataSource,
        "apns-p8",
        "mock-token",
        expect.objectContaining({
          aps: expect.objectContaining({
            badge: 1,
            alert: expect.objectContaining({
              title: "Message",
              body: "Hello, this is a test message!",
            }),
          }),
        }),
        iosPushNotification,
        "optional-txid"
      );
    });
  });

  describe("pushOnchainAddressWasPaid", () => {
    const mockPushNotification: components["schemas"]["PushNotificationOnchainAddressGotPaid"] = {
      type: 2,
      token: "mock-token",
      os: "android",
      badge: 2,
      level: "transactions",
      sat: 100000,
      address: "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh",
      txid: "abc123def456789",
    };

    it("should call FCM for Android devices", async () => {
      const mockFcmPush = vi.spyOn(GroundControlToMajorTom as any, "_pushToFcm").mockResolvedValue(undefined);

      await GroundControlToMajorTom.pushOnchainAddressWasPaid(mockDataSource, "server-key", "apns-p8", mockPushNotification);

      expect(mockFcmPush).toHaveBeenCalledWith(
        mockDataSource,
        "server-key",
        "mock-token",
        expect.objectContaining({
          message: expect.objectContaining({
            data: expect.objectContaining({
              badge: "2",
              tag: "abc123def456789",
            }),
            notification: expect.objectContaining({
              title: "+100000 sats",
              body: expect.stringContaining("bc1qx....0wlh"),
            }),
          }),
        }),
        mockPushNotification
      );
    });

    it("should refuse a paid notification whose address is missing", async () => {
      const { MalformedNotificationError } = await import("../notification-payload");
      const mockFcmPush = vi.spyOn(GroundControlToMajorTom as any, "_pushToFcm").mockResolvedValue(undefined);

      await expect(GroundControlToMajorTom.pushOnchainAddressWasPaid(mockDataSource, "server-key", "apns-p8", { ...mockPushNotification, address: undefined })).rejects.toBeInstanceOf(MalformedNotificationError);
      expect(mockFcmPush).not.toHaveBeenCalled();
    });
  });

  describe("pushLightningInvoicePaid", () => {
    const mockPushNotification: components["schemas"]["PushNotificationLightningInvoicePaid"] = {
      type: 1,
      token: "mock-token",
      os: "android",
      badge: 4,
      level: "transactions",
      sat: 25000,
      hash: "abcdef123456789",
      memo: "Payment for services",
    };

    it("should call FCM for Android devices with memo", async () => {
      const mockFcmPush = vi.spyOn(GroundControlToMajorTom as any, "_pushToFcm").mockResolvedValue(undefined);

      await GroundControlToMajorTom.pushLightningInvoicePaid(mockDataSource, "server-key", "apns-p8", mockPushNotification);

      expect(mockFcmPush).toHaveBeenCalledWith(
        mockDataSource,
        "server-key",
        "mock-token",
        expect.objectContaining({
          message: expect.objectContaining({
            data: expect.objectContaining({
              badge: "4",
              tag: "abcdef123456789",
            }),
            notification: expect.objectContaining({
              title: "+25000 sats",
              body: "Paid: Payment for services",
            }),
          }),
        }),
        mockPushNotification
      );
    });

    it("should handle missing memo gracefully", async () => {
      const notificationWithoutMemo = { ...mockPushNotification, memo: undefined };
      const mockFcmPush = vi.spyOn(GroundControlToMajorTom as any, "_pushToFcm").mockResolvedValue(undefined);

      await GroundControlToMajorTom.pushLightningInvoicePaid(mockDataSource, "server-key", "apns-p8", notificationWithoutMemo);

      expect(mockFcmPush).toHaveBeenCalledWith(
        mockDataSource,
        "server-key",
        "mock-token",
        expect.objectContaining({
          message: expect.objectContaining({
            notification: expect.objectContaining({
              body: "Paid: your invoice",
            }),
          }),
        }),
        notificationWithoutMemo
      );
    });
  });

  describe("pushEncrypted", () => {
    const push = { body: Buffer.from("CIPHERTEXT"), collapseId: "c".repeat(64) };

    it("sends a data-only high-priority FCM message with nothing but enc", async () => {
      (global.fetch as any).mockResolvedValue({ text: vi.fn().mockResolvedValue('{"name":"ok"}') });

      await GroundControlToMajorTom.pushEncrypted(mockDataSource, "bearer", "jwt", { token: "T", os: "android" }, push);

      const sent = JSON.parse((global.fetch as any).mock.calls[0][1].body);
      expect(sent).toEqual({ message: { token: "T", data: { enc: "Q0lQSEVSVEVYVA" }, android: { priority: "HIGH", ttl: "86400s" } } });
    });

    it("sends a generic mutable APNS alert with enc and a hashed collapse id", async () => {
      const mockApnsPush = vi.spyOn(GroundControlToMajorTom as any, "_pushToApns").mockResolvedValue(undefined);

      await GroundControlToMajorTom.pushEncrypted(mockDataSource, "bearer", "jwt", { token: "T", os: "ios" }, push);

      const [, , token, payload, dataFields, collapseId] = mockApnsPush.mock.calls[0];
      expect(token).toBe("T");
      expect(payload).toEqual({ aps: { alert: { body: "New notification" }, "mutable-content": 1, sound: "default" }, enc: "Q0lQSEVSVEVYVA", data: {} });
      expect(dataFields).toEqual({});
      expect(collapseId).toBe("c".repeat(64));
    });

    describe("to UnifiedPush", () => {
      const target = { token: "hash-of-endpoint", os: "unifiedpush", endpoint: "https://ntfy.sh/upABC" };
      let sendWebPush: any;

      beforeEach(async () => {
        sendWebPush = (await import("../unifiedpush")).sendWebPush;
        (GroundControlToMajorTom as any).unreachableUntil = {};
      });

      it("posts the raw ciphertext to the endpoint and logs the delivery", async () => {
        sendWebPush.mockResolvedValue(201);

        await GroundControlToMajorTom.pushEncrypted(mockDataSource, "", "", target, push);

        expect(sendWebPush).toHaveBeenCalledWith("https://ntfy.sh/upABC", push.body, { topic: "c".repeat(32), authorization: undefined });
        expect(mockRepository.save).toHaveBeenCalledWith({ token: "hash-of-endpoint", os: "unifiedpush", payload: "", response: "201", success: true });
        expect(mockQueryBuilder.delete).not.toHaveBeenCalled();
      });

      it("drops the subscriptions of an endpoint that is gone", async () => {
        for (const status of [404, 410]) {
          sendWebPush.mockResolvedValue(status);
          await GroundControlToMajorTom.pushEncrypted(mockDataSource, "", "", target, push);
        }

        expect(mockQueryBuilder.where).toHaveBeenCalledWith("token = :token", { token: "hash-of-endpoint" });
        expect(mockQueryBuilder.delete).toHaveBeenCalledTimes(6);
        expect(mockRepository.save).toHaveBeenLastCalledWith(expect.objectContaining({ response: "410", success: false }));
      });

      it("keeps the subscriptions when the server merely refuses the message", async () => {
        sendWebPush.mockResolvedValue(429);

        await GroundControlToMajorTom.pushEncrypted(mockDataSource, "", "", target, push);

        expect(mockQueryBuilder.delete).not.toHaveBeenCalled();
        expect(mockRepository.save).toHaveBeenCalledWith(expect.objectContaining({ response: "429", success: false }));
      });

      it("survives an unreachable endpoint", async () => {
        sendWebPush.mockRejectedValue(new Error("getaddrinfo ENOTFOUND ntfy.sh"));

        await GroundControlToMajorTom.pushEncrypted(mockDataSource, "", "", target, push);

        expect(mockRepository.save).toHaveBeenCalledWith(expect.objectContaining({ response: "getaddrinfo ENOTFOUND ntfy.sh", success: false }));
      });

      it("gives a host that did not respond a minute of rest, so that it cannot hold up the queue", async () => {
        vi.useFakeTimers();
        try {
          sendWebPush.mockRejectedValueOnce(new Error("timeout")).mockResolvedValue(201);
          await GroundControlToMajorTom.pushEncrypted(mockDataSource, "", "", target, push);
          await GroundControlToMajorTom.pushEncrypted(mockDataSource, "", "", { ...target, endpoint: "https://NTFY.sh/other" }, push);
          expect(sendWebPush).toHaveBeenCalledTimes(1);
          expect(mockRepository.save).toHaveBeenLastCalledWith(expect.objectContaining({ response: "skipped: host did not respond a moment ago", success: false }));

          // another server is not affected
          await GroundControlToMajorTom.pushEncrypted(mockDataSource, "", "", { ...target, endpoint: "https://push.example.org/up" }, push);
          expect(sendWebPush).toHaveBeenCalledTimes(2);

          vi.advanceTimersByTime(61000);
          await GroundControlToMajorTom.pushEncrypted(mockDataSource, "", "", target, push);
          expect(sendWebPush).toHaveBeenCalledTimes(3);
          expect(mockRepository.save).toHaveBeenLastCalledWith(expect.objectContaining({ response: "201", success: true }));
        } finally {
          vi.useRealTimers();
        }
      });

      it("signs the request when a VAPID key is configured", async () => {
        process.env.VAPID_PRIVATE_KEY = "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw";
        sendWebPush.mockResolvedValue(201);

        await GroundControlToMajorTom.pushEncrypted(mockDataSource, "", "", target, push);

        expect(sendWebPush.mock.calls[0][2].authorization).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8$/);
      });

      it("sends nothing without an endpoint", async () => {
        await GroundControlToMajorTom.pushEncrypted(mockDataSource, "", "", { token: "hash-of-endpoint", os: "unifiedpush" }, push);

        expect(sendWebPush).not.toHaveBeenCalled();
      });
    });
  });

  describe("killDeadToken", () => {
    it("should delete token from all related repositories", async () => {
      const mockToken = "dead-token";

      await GroundControlToMajorTom.killDeadToken(mockDataSource, mockToken);

      expect(mockDataSource.getRepository).toHaveBeenCalledWith(TokenToAddress);
      expect(mockDataSource.getRepository).toHaveBeenCalledWith(TokenToTxid);
      expect(mockDataSource.getRepository).toHaveBeenCalledWith(TokenToHash);
      expect(mockQueryBuilder.delete).toHaveBeenCalledTimes(3);
      expect(mockQueryBuilder.where).toHaveBeenCalledWith("token = :token", { token: mockToken });
      expect(mockQueryBuilder.execute).toHaveBeenCalledTimes(3);
    });

    it("should not reject when deleting a dead token fails", async () => {
      mockQueryBuilder.execute.mockRejectedValue(new Error("db down"));

      await expect(GroundControlToMajorTom.killDeadToken(mockDataSource, "dead-token")).resolves.toBeUndefined();
    });
  });

  describe("processFcmResponse", () => {
    it("should return true for successful response", () => {
      const successResponse = JSON.stringify({ name: "projects/mock-project/messages/123" });

      const result = GroundControlToMajorTom.processFcmResponse(mockDataSource, successResponse, "token");

      expect(result).toBe(true);
    });

    it("should kill dead token on 404 error and return false", async () => {
      const errorResponse = JSON.stringify({ error: { code: 404 } });
      const mockKillDeadToken = vi.spyOn(GroundControlToMajorTom, "killDeadToken").mockResolvedValue(undefined);

      const result = GroundControlToMajorTom.processFcmResponse(mockDataSource, errorResponse, "dead-token");

      expect(mockKillDeadToken).toHaveBeenCalledWith(mockDataSource, "dead-token");
      expect(result).toBe(false);
    });

    it("should kill dead token on UNREGISTERED error and return false", async () => {
      const errorResponse = JSON.stringify({
        error: {
          details: [{ errorCode: "UNREGISTERED" }],
        },
      });
      const mockKillDeadToken = vi.spyOn(GroundControlToMajorTom, "killDeadToken").mockResolvedValue(undefined);

      const result = GroundControlToMajorTom.processFcmResponse(mockDataSource, errorResponse, "unregistered-token");

      expect(mockKillDeadToken).toHaveBeenCalledWith(mockDataSource, "unregistered-token");
      expect(result).toBe(false);
    });

    it("should return false for invalid JSON response", () => {
      const invalidResponse = "invalid json";

      const result = GroundControlToMajorTom.processFcmResponse(mockDataSource, invalidResponse, "token");

      expect(result).toBe(false);
    });

    it("should return false for response without name field", () => {
      const responseWithoutName = JSON.stringify({ someOtherField: "value" });

      const result = GroundControlToMajorTom.processFcmResponse(mockDataSource, responseWithoutName, "token");

      expect(result).toBe(false);
    });
  });

  describe("processApnsResponse", () => {
    it("should kill dead token for Unregistered reason", async () => {
      const response = {
        data: JSON.stringify({ reason: "Unregistered" }),
      };
      const mockKillDeadToken = vi.spyOn(GroundControlToMajorTom, "killDeadToken").mockResolvedValue(undefined);

      GroundControlToMajorTom.processApnsResponse(mockDataSource, response, "unregistered-token");

      expect(mockKillDeadToken).toHaveBeenCalledWith(mockDataSource, "unregistered-token");
    });

    it("should kill dead token for BadDeviceToken reason", async () => {
      const response = {
        data: JSON.stringify({ reason: "BadDeviceToken" }),
      };
      const mockKillDeadToken = vi.spyOn(GroundControlToMajorTom, "killDeadToken").mockResolvedValue(undefined);

      GroundControlToMajorTom.processApnsResponse(mockDataSource, response, "bad-token");

      expect(mockKillDeadToken).toHaveBeenCalledWith(mockDataSource, "bad-token");
    });

    it("should kill dead token for DeviceTokenNotForTopic reason", async () => {
      const response = {
        data: JSON.stringify({ reason: "DeviceTokenNotForTopic" }),
      };
      const mockKillDeadToken = vi.spyOn(GroundControlToMajorTom, "killDeadToken").mockResolvedValue(undefined);

      GroundControlToMajorTom.processApnsResponse(mockDataSource, response, "wrong-topic-token");

      expect(mockKillDeadToken).toHaveBeenCalledWith(mockDataSource, "wrong-topic-token");
    });

    it("should not kill token for other reasons", async () => {
      const response = {
        data: JSON.stringify({ reason: "PayloadTooLarge" }),
      };
      const mockKillDeadToken = vi.spyOn(GroundControlToMajorTom, "killDeadToken").mockResolvedValue(undefined);

      GroundControlToMajorTom.processApnsResponse(mockDataSource, response, "valid-token");

      expect(mockKillDeadToken).not.toHaveBeenCalled();
    });

    it("should handle invalid JSON gracefully", async () => {
      const response = {
        data: "invalid json",
      };
      const mockKillDeadToken = vi.spyOn(GroundControlToMajorTom, "killDeadToken").mockResolvedValue(undefined);

      GroundControlToMajorTom.processApnsResponse(mockDataSource, response, "valid-token");

      expect(mockKillDeadToken).not.toHaveBeenCalled();
    });

    it("should handle response without data", async () => {
      const response = {};
      const mockKillDeadToken = vi.spyOn(GroundControlToMajorTom, "killDeadToken").mockResolvedValue(undefined);

      GroundControlToMajorTom.processApnsResponse(mockDataSource, response, "valid-token");

      expect(mockKillDeadToken).not.toHaveBeenCalled();
    });
  });

  describe("_pushToFcm", () => {
    it("should send push notification to FCM successfully", async () => {
      const mockResponse = {
        text: vi.fn().mockResolvedValue(JSON.stringify({ name: "projects/mock/messages/123" })),
      };
      vi.mocked(global.fetch).mockResolvedValue(mockResponse as any);

      const mockProcessFcmResponse = vi.spyOn(GroundControlToMajorTom, "processFcmResponse").mockReturnValue(true);

      const fcmPayload = {
        message: {
          token: "",
          data: { badge: "1" },
          notification: { title: "Test", body: "Test message" },
        },
      };

      const pushNotification: components["schemas"]["PushNotificationBase"] = {
        type: 5,
        token: "test-token",
        os: "android",
        badge: 1,
        level: "transactions",
      };

      await (GroundControlToMajorTom as any)._pushToFcm(mockDataSource, "bearer-token", "test-token", fcmPayload, pushNotification);

      expect(global.fetch).toHaveBeenCalledWith(
        `https://fcm.googleapis.com/v1/projects/${process.env.GOOGLE_PROJECT_ID}/messages:send`,
        expect.objectContaining({
          method: "POST",
          headers: {
            Authorization: "Bearer bearer-token",
            "Content-Type": "application/json",
          },
          body: expect.stringContaining("test-token"),
        })
      );
      expect(mockProcessFcmResponse).toHaveBeenCalled();
      expect(mockRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          token: "test-token",
          os: "android",
          success: true,
        })
      );
    });

    it("should handle FCM network errors gracefully", async () => {
      vi.mocked(global.fetch).mockRejectedValue(new Error("Network error"));

      const fcmPayload = {
        message: {
          token: "",
          data: { badge: "1" },
          notification: { title: "Test", body: "Test message" },
        },
      };

      const pushNotification: components["schemas"]["PushNotificationBase"] = {
        type: 5,
        token: "test-token",
        os: "android",
        badge: 1,
        level: "transactions",
      };

      // The method should reject when fetch fails
      await expect((GroundControlToMajorTom as any)._pushToFcm(mockDataSource, "bearer-token", "test-token", fcmPayload, pushNotification)).rejects.toThrow("Network error");
    });

    it("logs a shortened copy of a rejected FCM push without changing the request or response", async () => {
      const response = '{"error":{"code":400}}';
      vi.mocked(global.fetch).mockResolvedValue(new Response(response, { status: 400 }));
      const message = { type: 5, token: "test-token", os: "android", text: "A".repeat(50000) };

      await GroundControlToMajorTom.pushMessage(mockDataSource, "key", "p8", message);

      expect(JSON.parse(vi.mocked(global.fetch).mock.calls[0][1].body as string).message.notification.body).toBe(message.text);
      expect(mockRepository.save).toHaveBeenCalledTimes(1);
      const row = mockRepository.save.mock.calls[0][0];
      expect(row).toMatchObject({ token: message.token, os: message.os, response, success: false });
      expect(Buffer.byteLength(row.payload)).toBeLessThanOrEqual(65535);
      const logged = JSON.parse(row.payload).message;
      expect(logged.data.type).toBe("5");
      expect(logged.data.text).toMatch(/^A+…$/);
      expect(logged.notification.body).toBe(logged.data.text);
    });

    it("keeps a normal payload intact when only the provider response exceeds TEXT", async () => {
      vi.mocked(global.fetch).mockResolvedValue(new Response(JSON.stringify({ name: "projects/mock/messages/123", detail: "é".repeat(33000) })));
      const message = { type: 5, token: "test-token", os: "android", text: "hello" };

      await GroundControlToMajorTom.pushMessage(mockDataSource, "key", "p8", message);

      const row = mockRepository.save.mock.calls[0][0];
      expect(row.success).toBe(true);
      expect(JSON.parse(row.payload).message.notification.body).toBe("hello");
      expect(Buffer.byteLength(row.response)).toBeLessThanOrEqual(65535);
      expect(JSON.parse(row.response).truncated).toBe(true);
    });

    it("keeps the log row when many small fields exceed TEXT", async () => {
      const response = '{"error":{"code":400}}';
      vi.mocked(global.fetch).mockResolvedValue(new Response(response, { status: 400 }));
      const message = { type: 5, token: "test-token", os: "android", text: "A".repeat(900) };
      for (let i = 0; i < 64; i++) message[`field${i}`] = "B".repeat(990);
      expect(Buffer.byteLength(JSON.stringify(message))).toBeLessThanOrEqual(65535);

      await GroundControlToMajorTom.pushMessage(mockDataSource, "key", "p8", message);

      const row = mockRepository.save.mock.calls[0][0];
      expect(row).toMatchObject({ token: message.token, os: message.os, response, success: false });
      expect(Buffer.byteLength(row.payload)).toBeLessThanOrEqual(65535);
      expect(JSON.parse(row.payload).truncated).toBe(true);
    });

    it("should still fail the push when push_log save fails for another reason", async () => {
      vi.mocked(global.fetch).mockResolvedValue(new Response('{"name":"projects/mock/messages/123"}'));
      mockRepository.save.mockRejectedValue({ code: "ER_LOCK_DEADLOCK" });
      const message = { type: 5, token: "test-token", os: "android", text: "hello" };

      await expect(GroundControlToMajorTom.pushMessage(mockDataSource, "key", "p8", message)).rejects.toEqual({ code: "ER_LOCK_DEADLOCK" });
    });
  });

  describe("_pushToApns", () => {
    const message = { type: 5, token: "test-token", os: "ios", text: "hello" };
    let request: EventEmitter;

    beforeEach(() => {
      request = Object.assign(new EventEmitter(), { setEncoding: vi.fn(), end: vi.fn() });
      vi.spyOn(require("http2"), "connect").mockReturnValue({ on: vi.fn(), request: () => request, close: vi.fn() });
    });

    it("logs a successful APNs push once when multibyte text exceeds the byte limit", async () => {
      const push = GroundControlToMajorTom.pushMessage(mockDataSource, "key", "p8", { ...message, text: "😀".repeat(9000) });
      request.emit("response", { ":status": 200 });
      request.emit("end");

      await expect(push).resolves.toBeUndefined();
      expect(mockRepository.save).toHaveBeenCalledTimes(1);
      const row = mockRepository.save.mock.calls[0][0];
      expect(row).toMatchObject({ token: message.token, os: "ios", success: true });
      expect(JSON.parse(row.response)).toEqual({ ":status": 200, data: "" });
      expect(Buffer.byteLength(row.payload)).toBeLessThanOrEqual(65535);
      expect(JSON.parse(row.payload).aps.alert.body).toMatch(/^(😀)+…$/);
    });

    it.each(["end", "error"])("propagates other log failures after request %s", async (event) => {
      mockRepository.save.mockRejectedValue({ code: "ER_LOCK_DEADLOCK" });
      const push = GroundControlToMajorTom.pushMessage(mockDataSource, "key", "p8", message);
      request.emit("response", { ":status": 400 });
      request.emit(event, new Error("request failed"));

      await expect(push).rejects.toEqual({ code: "ER_LOCK_DEADLOCK" });
    });
  });
});
