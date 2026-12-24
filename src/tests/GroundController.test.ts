import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { DataSource } from "typeorm";
import { Request, Response, NextFunction } from "express";
import { createHash } from "node:crypto";

// Mock TypeORM entities
vi.mock("../entity/TokenToAddress", () => ({
  TokenToAddress: class TokenToAddress {},
}));
vi.mock("../entity/TokenToHash", () => ({
  TokenToHash: class TokenToHash {},
}));
vi.mock("../entity/TokenToTxid", () => ({
  TokenToTxid: class TokenToTxid {},
}));
vi.mock("../entity/TokenConfiguration", () => ({
  TokenConfiguration: class TokenConfiguration {
    id!: number;
    token!: string;
    os!: string;
    level_all: boolean = true;
    level_transactions: boolean = true;
    level_price: boolean = true;
    level_news: boolean = true;
    level_tips: boolean = true;
    lang: string = "en";
    app_version: string = "1.0.0";
    created!: Date;
    last_online: Date = new Date();
  },
}));
vi.mock("../entity/TokenKey", () => ({
  TokenKey: class TokenKey {},
}));
vi.mock("../entity/SendQueue", () => ({
  SendQueue: class SendQueue {},
}));
vi.mock("../entity/PushLog", () => ({
  PushLog: class PushLog {},
}));
vi.mock("../entity/KeyValue", () => ({
  KeyValue: class KeyValue {},
}));

// Mock data-source to prevent initialization
const mockConnection = {
  getRepository: vi.fn().mockReturnValue({}),
  createQueryBuilder: vi.fn().mockReturnValue({
    delete: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          execute: vi.fn().mockResolvedValue({}),
        }),
      }),
    }),
    where: vi.fn().mockReturnThis(),
    execute: vi.fn().mockResolvedValue({}),
  }),
  query: vi.fn().mockResolvedValue([]),
};

vi.mock("../data-source", () => ({
  default: {
    initialize: vi.fn().mockResolvedValue(mockConnection),
  },
}));

// Mock dotenv
vi.mock("dotenv", () => ({
  config: vi.fn(),
}));

// Mock require to prevent package.json access during module initialization
vi.mock("../../package.json", () => ({
  name: "groundcontrol",
  description: "GroundControl push server API",
  version: "3.0.1",
}));

// Mock global functions to prevent module initialization issues
global.setInterval = vi.fn() as any;
global.console = {
  ...console,
  log: vi.fn(),
  error: vi.fn(),
};

// Mock environment variables
const originalEnv = { ...process.env };

describe("GroundController", () => {
  let mockDataSource: DataSource;
  let mockRepository: any;
  let mockQueryBuilder: any;
  let mockKeyRepository: any;
  let groundController: any;
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let mockNext: NextFunction;

  beforeEach(async () => {
    // Reset mocks
    vi.clearAllMocks();
    mockConnection.query.mockResolvedValue([]);

    // Set up require mock to return the mocked crypto module
    (global as any).require = vi.fn().mockImplementation((module: string) => {
      if (module === "crypto") {
        return {
          createHash: vi.fn().mockReturnValue({
            update: vi.fn().mockReturnThis(),
            digest: vi.fn().mockReturnValue("6c60f404f8167a38fc70eaf8c17cd92e60f96e3f9dd9b6b5d3b9b5d5c5b5a5a5"),
          }),
        };
      }
      const originalRequire = require;
      return originalRequire(module);
    });

    // Set up environment variables
    process.env.JAWSDB_MARIA_URL = "mock-db-url";
    process.env.GOOGLE_KEY_FILE = "mock-google-key";
    process.env.APNS_P8 = "mock-apns-p8";
    process.env.APNS_TOPIC = "com.mock.app";
    process.env.APPLE_TEAM_ID = "MOCK_TEAM_ID";
    process.env.APNS_P8_KID = "MOCK_KEY_ID";
    process.env.GOOGLE_PROJECT_ID = "mock-project-id";

    // Mock QueryBuilder
    mockQueryBuilder = {
      delete: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      execute: vi.fn().mockResolvedValue({}),
      getCount: vi.fn().mockResolvedValue(10),
    };

    // Mock Repository
    mockRepository = {
      save: vi.fn().mockResolvedValue({}),
      find: vi.fn().mockResolvedValue([]),
      findOneBy: vi.fn().mockResolvedValue(null),
      remove: vi.fn().mockResolvedValue({}),
      count: vi.fn().mockResolvedValue(5),
      createQueryBuilder: vi.fn().mockReturnValue(mockQueryBuilder),
    };

    // Mock DataSource
    mockDataSource = {
      getRepository: vi.fn().mockReturnValue(mockRepository),
      createQueryBuilder: vi.fn().mockReturnValue(mockQueryBuilder),
      query: vi.fn().mockResolvedValue([]),
    } as any;

    // Mock Express objects
    mockResponse = {
      status: vi.fn().mockReturnThis(),
      send: vi.fn().mockReturnThis(),
    };
    mockNext = vi.fn();

    // Dynamically import GroundController after setting up environment
    const { GroundController } = await import("../controller/GroundController");
    groundController = new GroundController((mockConnection as unknown) as DataSource);

    // Mock the connection property by directly setting repositories
    (groundController as any)._tokenToAddressRepository = mockRepository;
    (groundController as any)._tokenToHashRepository = mockRepository;
    (groundController as any)._tokenToTxidRepository = mockRepository;
    (groundController as any)._tokenConfigurationRepository = mockRepository;
    (groundController as any)._sendQueueRepository = mockRepository;
    mockKeyRepository = { insert: vi.fn().mockResolvedValue({}), findOneBy: vi.fn().mockResolvedValue(null) };
    (groundController as any)._tokenKeyRepository = mockKeyRepository;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
  });

  describe("majorTomToGroundControl", () => {
    beforeEach(() => {
      mockRequest = {
        body: {
          token: "test-token",
          os: "ios",
          addresses: ["bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh"],
          hashes: ["hash123"],
          txids: ["txid123"],
        },
      };
    });

    it("should save addresses, hashes, and txids successfully", async () => {
      await groundController.majorTomToGroundControl(mockRequest, mockResponse, mockNext);

      expect(mockRepository.save).toHaveBeenCalledTimes(3);
      expect(mockRepository.save).toHaveBeenCalledWith({
        address: "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh",
        token: "test-token",
        os: "ios",
      });
      expect(mockRepository.save).toHaveBeenCalledWith({
        hash: "hash123",
        token: "test-token",
        os: "ios",
      });
      expect(mockRepository.save).toHaveBeenCalledWith({
        txid: "txid123",
        token: "test-token",
        os: "ios",
      });
      expect(mockResponse.status).toHaveBeenCalledWith(201);
      expect(mockResponse.send).toHaveBeenCalledWith("");
    });

    it("should handle missing token", async () => {
      mockRequest.body.token = undefined;

      await groundController.majorTomToGroundControl(mockRequest, mockResponse, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(500);
      expect(mockResponse.send).toHaveBeenCalledWith("token not provided");
    });

    it("should handle missing os", async () => {
      mockRequest.body.os = undefined;

      await groundController.majorTomToGroundControl(mockRequest, mockResponse, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(500);
      expect(mockResponse.send).toHaveBeenCalledWith("token not provided");
    });

    it("should reject a token that does not fit the token column", async () => {
      mockRequest.body.token = "A".repeat(40000);

      await groundController.majorTomToGroundControl(mockRequest, mockResponse, mockNext);

      expect(mockRepository.save).not.toHaveBeenCalled();
      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockResponse.send).toHaveBeenCalledWith("token or os missing or too long");
    });

    it("should skip an address that does not fit the address column", async () => {
      mockRequest.body.addresses = ["A".repeat(40000)];
      mockRequest.body.hashes = ["hash123"];
      mockRequest.body.txids = [];

      await groundController.majorTomToGroundControl(mockRequest, mockResponse, mockNext);

      expect(mockRepository.save).toHaveBeenCalledTimes(1);
      expect(mockRepository.save).toHaveBeenCalledWith({
        hash: "hash123",
        token: "test-token",
        os: "ios",
      });
      expect(mockResponse.status).toHaveBeenCalledWith(201);
    });

    it("should skip a non-string address", async () => {
      mockRequest.body.addresses = [{ nested: true }];
      mockRequest.body.hashes = [];
      mockRequest.body.txids = [];

      await groundController.majorTomToGroundControl(mockRequest, mockResponse, mockNext);

      expect(mockRepository.save).not.toHaveBeenCalled();
      expect(mockResponse.status).toHaveBeenCalledWith(201);
    });

    it("should skip a subscription MariaDB rejects as too long", async () => {
      const tooLong: any = new Error("Data too long for column 'address'");
      tooLong.code = "ER_DATA_TOO_LONG";
      mockRepository.save.mockRejectedValueOnce(tooLong).mockResolvedValue({});

      await groundController.majorTomToGroundControl(mockRequest, mockResponse, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(201);
    });

    it("should skip ignored addresses", async () => {
      mockRequest.body.addresses = ["1NXNHZr6Pbzi3VStcgaxwEhspTWNXQ3Q4G"]; // This is in the ignore list

      await groundController.majorTomToGroundControl(mockRequest, mockResponse, mockNext);

      expect(mockRepository.save).toHaveBeenCalledTimes(2); // Only hash and txid, not address
      expect(mockResponse.status).toHaveBeenCalledWith(201);
    });

    it("should handle empty arrays gracefully", async () => {
      mockRequest.body.addresses = [];
      mockRequest.body.hashes = [];
      mockRequest.body.txids = [];

      await groundController.majorTomToGroundControl(mockRequest, mockResponse, mockNext);

      expect(mockRepository.save).not.toHaveBeenCalled();
      expect(mockResponse.status).toHaveBeenCalledWith(201);
    });

    it("should handle missing arrays by defaulting to empty arrays", async () => {
      mockRequest.body.addresses = undefined;
      mockRequest.body.hashes = undefined;
      mockRequest.body.txids = undefined;

      await groundController.majorTomToGroundControl(mockRequest, mockResponse, mockNext);

      expect(mockRepository.save).not.toHaveBeenCalled();
      expect(mockResponse.status).toHaveBeenCalledWith(201);
    });

    it("should treat duplicate subscriptions as success", async () => {
      const duplicateError: any = new Error("Duplicate entry");
      duplicateError.code = "ER_DUP_ENTRY";
      mockRepository.save.mockRejectedValue(duplicateError);

      await groundController.majorTomToGroundControl(mockRequest, mockResponse, mockNext);

      expect(mockRepository.save).toHaveBeenCalledTimes(3);
      expect(mockResponse.status).toHaveBeenCalledWith(201);
    });

    it("should propagate non-duplicate save errors", async () => {
      const dbError: any = new Error("Connection lost");
      dbError.code = "PROTOCOL_CONNECTION_LOST";
      mockRepository.save.mockRejectedValueOnce(dbError);

      await expect(groundController.majorTomToGroundControl(mockRequest, mockResponse, mockNext)).rejects.toThrow("Connection lost");
    });
  });

  describe("unsubscribe", () => {
    beforeEach(() => {
      mockRequest = {
        body: {
          token: "test-token",
          os: "ios",
          addresses: ["bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh"],
          hashes: ["hash123"],
          txids: ["txid123"],
        },
      };
    });

    it("should remove addresses, hashes, and txids successfully", async () => {
      const mockAddressRecord = { id: 1, address: "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh" };
      const mockHashRecord = { id: 2, hash: "hash123" };
      const mockTxidRecord = { id: 3, txid: "txid123" };

      mockRepository.findOneBy.mockResolvedValueOnce(mockAddressRecord).mockResolvedValueOnce(mockHashRecord).mockResolvedValueOnce(mockTxidRecord);

      await groundController.unsubscribe(mockRequest, mockResponse, mockNext);

      expect(mockRepository.findOneBy).toHaveBeenCalledTimes(3);
      expect(mockRepository.remove).toHaveBeenCalledTimes(3);
      expect(mockRepository.remove).toHaveBeenCalledWith(mockAddressRecord);
      expect(mockRepository.remove).toHaveBeenCalledWith(mockHashRecord);
      expect(mockRepository.remove).toHaveBeenCalledWith(mockTxidRecord);
      expect(mockResponse.status).toHaveBeenCalledWith(201);
    });

    it("should handle missing token", async () => {
      mockRequest.body.token = undefined;

      await groundController.unsubscribe(mockRequest, mockResponse, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(500);
      expect(mockResponse.send).toHaveBeenCalledWith("token not provided");
    });

    it("should skip removal when records are not found", async () => {
      mockRepository.findOneBy.mockResolvedValue(null);

      await groundController.unsubscribe(mockRequest, mockResponse, mockNext);

      expect(mockRepository.findOneBy).toHaveBeenCalledTimes(3);
      expect(mockRepository.remove).not.toHaveBeenCalled();
      expect(mockResponse.status).toHaveBeenCalledWith(201);
    });
  });

  describe("setTokenConfiguration", () => {
    beforeEach(() => {
      mockRequest = {
        body: {
          token: "test-token",
          os: "ios",
          level_all: false,
          level_transactions: true,
          level_price: false,
          level_news: true,
          level_tips: false,
          lang: "es",
          app_version: "2.0.0",
        },
      };
    });

    it("should update existing token configuration", async () => {
      const existingConfig = {
        token: "test-token",
        os: "ios",
        level_all: true,
        level_transactions: false,
        level_price: true,
        level_news: false,
        level_tips: true,
        lang: "en",
        app_version: "1.0.0",
      };
      mockRepository.findOneBy.mockResolvedValue(existingConfig);

      await groundController.setTokenConfiguration(mockRequest, mockResponse, mockNext);

      expect(mockRepository.findOneBy).toHaveBeenCalledWith({
        token: "test-token",
        os: "ios",
      });
      expect(existingConfig.level_all).toBe(false);
      expect(existingConfig.level_transactions).toBe(true);
      expect(existingConfig.lang).toBe("es");
      expect(existingConfig.app_version).toBe("2.0.0");
      expect(mockRepository.save).toHaveBeenCalledWith(existingConfig);
      expect(mockResponse.status).toHaveBeenCalledWith(200);
    });

    it("should create new token configuration if not found", async () => {
      mockRepository.findOneBy.mockResolvedValue(null);

      await groundController.setTokenConfiguration(mockRequest, mockResponse, mockNext);

      expect(mockRepository.save).toHaveBeenCalled();
      expect(mockResponse.status).toHaveBeenCalledWith(200);
    });

    it("should apply settings when creating a new configuration", async () => {
      mockRepository.findOneBy.mockResolvedValue(null);

      await groundController.setTokenConfiguration(mockRequest, mockResponse, mockNext);

      const lastSaved = mockRepository.save.mock.calls[mockRepository.save.mock.calls.length - 1][0];
      expect(lastSaved.level_all).toBe(false);
      expect(lastSaved.level_price).toBe(false);
      expect(lastSaved.lang).toBe("es");
      expect(lastSaved.app_version).toBe("2.0.0");
      expect(mockResponse.status).toHaveBeenCalledWith(200);
    });

    it("should apply settings to concurrently created configuration (ER_DUP_ENTRY)", async () => {
      const concurrentlyCreatedConfig: any = {
        token: "test-token",
        os: "ios",
        level_all: true,
        lang: "en",
      };
      const duplicateError: any = new Error("Duplicate entry");
      duplicateError.code = "ER_DUP_ENTRY";

      mockRepository.findOneBy.mockResolvedValueOnce(null).mockResolvedValueOnce(concurrentlyCreatedConfig);
      mockRepository.save.mockRejectedValueOnce(duplicateError).mockResolvedValue({});

      await groundController.setTokenConfiguration(mockRequest, mockResponse, mockNext);

      expect(concurrentlyCreatedConfig.level_all).toBe(false);
      expect(concurrentlyCreatedConfig.lang).toBe("es");
      expect(mockRepository.save).toHaveBeenLastCalledWith(concurrentlyCreatedConfig);
      expect(mockResponse.status).toHaveBeenCalledWith(200);
    });

    it("should reject a lang value that does not fit the column", async () => {
      mockRequest.body.lang = "A".repeat(40000);

      await groundController.setTokenConfiguration(mockRequest, mockResponse, mockNext);

      expect(mockRepository.save).not.toHaveBeenCalled();
      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockResponse.send).toHaveBeenCalledWith("lang or app_version too long");
    });

    it("should reject a token that does not fit the token column", async () => {
      mockRequest.body.token = "A".repeat(40000);

      await groundController.setTokenConfiguration(mockRequest, mockResponse, mockNext);

      expect(mockRepository.save).not.toHaveBeenCalled();
      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockResponse.send).toHaveBeenCalledWith("token or os missing or too long");
    });

    it("should propagate non-duplicate save errors", async () => {
      const dbError: any = new Error("Connection lost");
      dbError.code = "PROTOCOL_CONNECTION_LOST";

      mockRepository.findOneBy.mockResolvedValue(null);
      mockRepository.save.mockRejectedValueOnce(dbError);

      await expect(groundController.setTokenConfiguration(mockRequest, mockResponse, mockNext)).rejects.toThrow("Connection lost");
    });

    const ENC = { v: 1, p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" };
    const dup = Object.assign(new Error("dup"), { code: "ER_DUP_ENTRY" });

    it("stores the first key and answers 200", async () => {
      mockRepository.findOneBy.mockResolvedValue({ token: "test-token", os: "ios", redacted: true });
      mockRequest.body = { token: "test-token", os: "ios", enc: ENC, redacted: false };
      await groundController.setTokenConfiguration(mockRequest, mockResponse, mockNext);
      expect(mockKeyRepository.insert).toHaveBeenCalledWith({ token: "test-token", os: "ios", ...ENC });
      expect(mockRepository.save).toHaveBeenCalledWith(expect.objectContaining({ redacted: false }));
      expect(mockResponse.status).toHaveBeenCalledWith(200);
      // the device learns from the answer that the key was taken; an older server answers with an empty body
      expect(mockResponse.send).toHaveBeenCalledWith({ encrypted: true });
    });

    it("answers 400 for a malformed key and saves nothing", async () => {
      mockRequest.body = { token: "test-token", os: "ios", enc: { v: 1, p256dh: "x", auth: "y" } };
      await groundController.setTokenConfiguration(mockRequest, mockResponse, mockNext);
      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockResponse.send).toHaveBeenCalledWith("invalid enc");
      expect(mockKeyRepository.insert).not.toHaveBeenCalled();
      expect(mockRepository.save).not.toHaveBeenCalled();
    });

    it("answers 409 for a different key and changes nothing", async () => {
      const config = { token: "test-token", os: "ios", level_all: true, redacted: false };
      mockRepository.findOneBy.mockResolvedValue(config);
      mockKeyRepository.insert.mockRejectedValue(dup);
      mockKeyRepository.findOneBy.mockResolvedValue({ ...ENC, auth: "AAAAAAAAAAAAAAAAAAAAAA" });
      mockRequest.body = { token: "test-token", os: "ios", enc: ENC, level_all: false };
      await groundController.setTokenConfiguration(mockRequest, mockResponse, mockNext);
      expect(mockResponse.status).toHaveBeenCalledWith(409);
      expect(mockResponse.send).toHaveBeenCalledWith("encryption key conflict");
      expect(config.level_all).toBe(true);
      expect(mockRepository.save).not.toHaveBeenCalled();
    });

    it("is idempotent when the first registration is repeated", async () => {
      mockRepository.findOneBy.mockResolvedValue({ token: "test-token", os: "ios", redacted: false });
      mockKeyRepository.insert.mockRejectedValue(dup);
      mockKeyRepository.findOneBy.mockResolvedValue({ ...ENC });
      mockRequest.body = { token: "test-token", os: "ios", enc: ENC, redacted: false };
      await groundController.setTokenConfiguration(mockRequest, mockResponse, mockNext);
      expect(mockResponse.status).toHaveBeenCalledWith(200);
    });

    it("refuses to disable redacted for a keyed token without the key", async () => {
      const config = { token: "test-token", os: "ios", redacted: true };
      mockRepository.findOneBy.mockResolvedValue(config);
      mockKeyRepository.findOneBy.mockResolvedValue({ ...ENC });
      mockRequest.body = { token: "test-token", os: "ios", redacted: false };
      await groundController.setTokenConfiguration(mockRequest, mockResponse, mockNext);
      expect(mockResponse.status).toHaveBeenCalledWith(403);
      expect(mockResponse.send).toHaveBeenCalledWith("redacted cannot be disabled");
      expect(config.redacted).toBe(true);
      expect(mockRepository.save).not.toHaveBeenCalled();
    });

    it("disables redacted for a keyed token when the same key is presented", async () => {
      const config = { token: "test-token", os: "ios", redacted: true };
      mockRepository.findOneBy.mockResolvedValue(config);
      mockKeyRepository.insert.mockRejectedValue(dup);
      mockKeyRepository.findOneBy.mockResolvedValue({ ...ENC });
      mockRequest.body = { token: "test-token", os: "ios", enc: ENC, redacted: false };
      await groundController.setTokenConfiguration(mockRequest, mockResponse, mockNext);
      expect(mockResponse.status).toHaveBeenCalledWith(200);
      expect(config.redacted).toBe(false);
    });

    it("lets anyone enable redacted for a keyed token", async () => {
      const config = { token: "test-token", os: "ios", redacted: false };
      mockRepository.findOneBy.mockResolvedValue(config);
      mockKeyRepository.findOneBy.mockResolvedValue({ ...ENC });
      mockRequest.body = { token: "test-token", os: "ios", redacted: true };
      await groundController.setTokenConfiguration(mockRequest, mockResponse, mockNext);
      expect(mockResponse.status).toHaveBeenCalledWith(200);
      expect(config.redacted).toBe(true);
    });

    describe("UnifiedPush", () => {
      const ENDPOINT = "https://ntfy.sh/upABCDEF123456?up=1";
      const TOKEN = "e8a2c5bf0c3b9a2f0e0f2f4b1a6a2f6d1c9f3c1c4e7c2f8d9a0b1c2d3e4f5a6b";

      beforeEach(() => {
        process.env.VAPID_PRIVATE_KEY = "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw";
      });

      it("answers 400 when the server does not deliver to UnifiedPush", async () => {
        delete process.env.VAPID_PRIVATE_KEY;
        const token = createHash("sha256").update(ENDPOINT).digest("hex");
        mockRequest.body = { token, os: "unifiedpush", enc: ENC, endpoint: ENDPOINT };
        await groundController.setTokenConfiguration(mockRequest, mockResponse, mockNext);
        expect(mockResponse.status).toHaveBeenCalledWith(400);
        expect(mockResponse.send).toHaveBeenCalledWith("unifiedpush is not enabled");
        expect(mockKeyRepository.insert).not.toHaveBeenCalled();
      });

      it("stores the endpoint with the key when the token is its hash", async () => {
        const token = createHash("sha256").update(ENDPOINT).digest("hex");
        mockRequest.body = { token, os: "unifiedpush", enc: ENC, endpoint: ENDPOINT };
        await groundController.setTokenConfiguration(mockRequest, mockResponse, mockNext);
        expect(mockKeyRepository.insert).toHaveBeenCalledWith({ token, os: "unifiedpush", ...ENC, endpoint: ENDPOINT });
        expect(mockResponse.status).toHaveBeenCalledWith(200);
      });

      it("answers 400 when the endpoint is missing or is not what the token is the hash of", async () => {
        for (const endpoint of [undefined, ENDPOINT]) {
          mockRequest.body = { token: TOKEN, os: "unifiedpush", enc: ENC, endpoint };
          await groundController.setTokenConfiguration(mockRequest, mockResponse, mockNext);
          expect(mockResponse.status).toHaveBeenLastCalledWith(400);
          expect(mockResponse.send).toHaveBeenLastCalledWith("invalid endpoint");
        }
        expect(mockKeyRepository.insert).not.toHaveBeenCalled();
        expect(mockRepository.save).not.toHaveBeenCalled();
      });

      it("answers 400 without a key, because there is no unencrypted delivery", async () => {
        mockRequest.body = { token: TOKEN, os: "unifiedpush", level_all: true };
        await groundController.setTokenConfiguration(mockRequest, mockResponse, mockNext);
        expect(mockResponse.status).toHaveBeenCalledWith(400);
        expect(mockResponse.send).toHaveBeenCalledWith("enc required");
        expect(mockRepository.save).not.toHaveBeenCalled();
      });

      it("accepts later settings changes without the key", async () => {
        mockKeyRepository.findOneBy.mockResolvedValue({ ...ENC, endpoint: ENDPOINT });
        mockRequest.body = { token: TOKEN, os: "unifiedpush", level_all: false };
        await groundController.setTokenConfiguration(mockRequest, mockResponse, mockNext);
        expect(mockResponse.status).toHaveBeenCalledWith(200);
        expect(mockRepository.save).toHaveBeenCalledWith(expect.objectContaining({ level_all: false }));
      });
    });

    it("answers 400 to a key for an os the sender would not look it up by", async () => {
      for (const os of ["macos", "iOS", "UnifiedPush", "Android"]) {
        mockRequest.body = { token: "test-token", os, enc: ENC };
        await groundController.setTokenConfiguration(mockRequest, mockResponse, mockNext);
        expect(mockResponse.status, os).toHaveBeenLastCalledWith(400);
        expect(mockResponse.send, os).toHaveBeenLastCalledWith("invalid os");
      }
      expect(mockKeyRepository.insert).not.toHaveBeenCalled();
      expect(mockRepository.save).not.toHaveBeenCalled();
    });

    it("keeps the legacy behaviour for a token without a key", async () => {
      const config = { token: "test-token", os: "ios", redacted: true };
      mockRepository.findOneBy.mockResolvedValue(config);
      mockRequest.body = { token: "test-token", os: "ios", redacted: false };
      await groundController.setTokenConfiguration(mockRequest, mockResponse, mockNext);
      expect(mockResponse.status).toHaveBeenCalledWith(200);
      expect(config.redacted).toBe(false);
      expect(mockKeyRepository.insert).not.toHaveBeenCalled();
      expect(mockResponse.send).toHaveBeenCalledWith("");
    });
  });

  describe("enqueue", () => {
    it("should enqueue notification data", async () => {
      mockRequest = {
        body: {
          type: 1,
          os: "ios",
          token: "test-token",
          message: "Test notification",
        },
      };

      await groundController.enqueue(mockRequest, mockResponse, mockNext);

      expect(mockRepository.save).toHaveBeenCalledWith({
        data: JSON.stringify(mockRequest.body),
      });
      expect(mockResponse.status).toHaveBeenCalledWith(200);
    });

    it("should reject a token that does not fit token_configuration.token", async () => {
      mockRequest = {
        body: {
          type: 2,
          os: "ios",
          token: "A".repeat(40000),
        },
      };

      await groundController.enqueue(mockRequest, mockResponse, mockNext);

      expect(mockRepository.save).not.toHaveBeenCalled();
      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockResponse.send).toHaveBeenCalledWith("token or os missing or too long");
    });

    it("should reject a paid-address notification that has no address", async () => {
      mockRequest = {
        body: {
          type: 2,
          os: "ios",
          token: "test-token",
          txid: "abc",
        },
      };

      await groundController.enqueue(mockRequest, mockResponse, mockNext);

      expect(mockRepository.save).not.toHaveBeenCalled();
      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockResponse.send).toHaveBeenCalledWith("notification missing required field");
    });

    it("accepts 4096 bytes of queued JSON and rejects one byte more", async () => {
      const body = { type: 5, os: "android", token: "test-token", text: "é".repeat(1500) };
      body.text += "A".repeat(4096 - Buffer.byteLength(JSON.stringify(body)));
      await groundController.enqueue({ body }, mockResponse, mockNext);
      expect(mockResponse.status).toHaveBeenCalledWith(200);
      expect(mockRepository.save).toHaveBeenCalledWith({ data: JSON.stringify(body) });

      body.text += "A";
      await groundController.enqueue({ body }, mockResponse, mockNext);

      expect(mockRepository.save).toHaveBeenCalledTimes(1);
      expect(mockResponse.status).toHaveBeenLastCalledWith(400);
      expect(mockResponse.send).toHaveBeenCalledWith("notification too long");
    });
  });

  describe("lightningInvoiceGotSettled", () => {
    it.each([
      ["M".repeat(254) + "😀more", "M".repeat(254) + "😀"],
      ["coffee", "coffee"],
      [{ invalid: true }, undefined],
    ])("keeps up to 255 Unicode code points from a string memo (case %#)", async (memo, expected) => {
      mockRepository.find.mockResolvedValue([{ token: "test-token", os: "android" }]);
      mockRequest = { body: { hash: "abc123", amt_paid_sat: 1000, memo } };

      await groundController.lightningInvoiceGotSettled(mockRequest, mockResponse, mockNext);

      expect(JSON.parse(mockRepository.save.mock.calls[0][0].data).memo).toBe(expected);
      expect(mockResponse.status).toHaveBeenCalledWith(200);
    });
  });

  describe("getTokenConfiguration", () => {
    beforeEach(() => {
      mockRequest = {
        body: {
          token: "test-token",
          os: "ios",
        },
      };
    });

    it("should reject a token that does not fit the token column", async () => {
      mockRequest.body.token = "A".repeat(40000);

      const result = await groundController.getTokenConfiguration(mockRequest, mockResponse, mockNext);

      expect(result).toBeUndefined();
      expect(mockRepository.save).not.toHaveBeenCalled();
      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockResponse.send).toHaveBeenCalledWith("token or os missing or too long");
    });

    it("should return existing token configuration", async () => {
      const existingConfig = {
        level_all: true,
        level_transactions: false,
        level_price: true,
        level_news: false,
        level_tips: true,
        lang: "es",
        app_version: "2.0.0",
      };
      mockRepository.findOneBy.mockResolvedValue(existingConfig);

      const result = await groundController.getTokenConfiguration(mockRequest, mockResponse, mockNext);

      expect(result).toEqual({
        level_all: true,
        level_transactions: false,
        level_price: true,
        level_news: false,
        level_tips: true,
        lang: "es",
        app_version: "2.0.0",
      });
    });

    it("should create and return new token configuration if not found", async () => {
      mockRepository.findOneBy.mockResolvedValue(null);

      const result = await groundController.getTokenConfiguration(mockRequest, mockResponse, mockNext);

      expect(mockRepository.save).toHaveBeenCalled();
      expect(result).toEqual({
        level_all: true,
        level_transactions: true,
        level_price: true,
        level_news: true,
        level_tips: true,
        lang: "en",
        app_version: "1.0.0",
      });
    });

    it("should return existing configuration when concurrent request created it first (ER_DUP_ENTRY)", async () => {
      const concurrentlyCreatedConfig = {
        level_all: true,
        level_transactions: false,
        level_price: true,
        level_news: false,
        level_tips: true,
        redacted: false,
        lang: "es",
        app_version: "2.0.0",
      };
      const duplicateError: any = new Error("Duplicate entry 'test-token:ios' for key 'IDX_40ed4dd221d0ff99647ddfa6ec'");
      duplicateError.code = "ER_DUP_ENTRY";
      duplicateError.errno = 1062;

      mockRepository.findOneBy.mockResolvedValueOnce(null).mockResolvedValueOnce(concurrentlyCreatedConfig);
      mockRepository.save.mockRejectedValueOnce(duplicateError);

      const result = await groundController.getTokenConfiguration(mockRequest, mockResponse, mockNext);

      expect(mockRepository.findOneBy).toHaveBeenCalledTimes(2);
      expect(result).toEqual({
        level_all: true,
        level_transactions: false,
        level_price: true,
        level_news: false,
        level_tips: true,
        redacted: false,
        lang: "es",
        app_version: "2.0.0",
      });
    });

    it("should rethrow non-duplicate save errors", async () => {
      const dbError: any = new Error("Connection lost");
      dbError.code = "PROTOCOL_CONNECTION_LOST";

      mockRepository.findOneBy.mockResolvedValue(null);
      mockRepository.save.mockRejectedValueOnce(dbError);

      await expect(groundController.getTokenConfiguration(mockRequest, mockResponse, mockNext)).rejects.toThrow("Connection lost");
    });

    it("should rethrow duplicate error if re-fetch finds nothing", async () => {
      const duplicateError: any = new Error("Duplicate entry");
      duplicateError.code = "ER_DUP_ENTRY";

      mockRepository.findOneBy.mockResolvedValue(null);
      mockRepository.save.mockRejectedValueOnce(duplicateError);

      await expect(groundController.getTokenConfiguration(mockRequest, mockResponse, mockNext)).rejects.toThrow("Duplicate entry");
    });
  });

  describe("ping", () => {
    it("should report block height 0 when no block has been processed", async () => {
      mockConnection.getRepository.mockReturnValueOnce({ findOneBy: vi.fn().mockResolvedValue(null) }).mockReturnValueOnce({ count: vi.fn().mockResolvedValue(0) });
      mockConnection.createQueryBuilder.mockReturnValueOnce({
        where: vi.fn().mockReturnThis(),
        getCount: vi.fn().mockResolvedValue(0),
      });

      const result = await groundController.ping({} as Request, mockResponse as Response, mockNext);

      expect(result.last_processed_block).toBe(0);
      expect(result.send_queue_size).toBe(0);
      expect(result.vapid_public_key).toBeUndefined();
    });

    it("should report the VAPID public key when UnifiedPush is configured", async () => {
      process.env.VAPID_PRIVATE_KEY = "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw";
      mockConnection.getRepository.mockReturnValueOnce({ findOneBy: vi.fn().mockResolvedValue(null) }).mockReturnValueOnce({ count: vi.fn().mockResolvedValue(0) });
      mockConnection.createQueryBuilder.mockReturnValueOnce({
        where: vi.fn().mockReturnThis(),
        getCount: vi.fn().mockResolvedValue(0),
      });

      const result = await groundController.ping({} as Request, mockResponse as Response, mockNext);

      expect(result.vapid_public_key).toBe("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8");
    });
  });
});
