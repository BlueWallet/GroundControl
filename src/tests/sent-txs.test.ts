import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DataSource } from "typeorm";
import { clearSentTxsCache, loadSentTxs } from "../sent-txs";

const SENT_TXS_SQL = `SELECT DATE_FORMAT(created, '%Y-%m-%d') AS day,
              COUNT(DISTINCT txid) AS txids,
              COUNT(DISTINCT IF(os = 'ios', txid, NULL)) AS ios_txids,
              COUNT(DISTINCT IF(os = 'android', txid, NULL)) AS android_txids,
              COUNT(DISTINCT token) AS devices
       FROM token_to_txid
       WHERE created >= CURDATE() - INTERVAL 7 DAY
       GROUP BY day
       ORDER BY day`;

function connectionWith(query: DataSource["query"]): Pick<DataSource, "query"> {
  return { query };
}

describe("loadSentTxs", () => {
  beforeEach(() => {
    clearSentTxsCache();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("asks MariaDB for the daily distinct txid count", async () => {
    const query = vi.fn().mockResolvedValue([]);

    await expect(loadSentTxs(connectionWith(query))).resolves.toEqual([]);

    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith(SENT_TXS_SQL);
  });

  it("turns driver count strings into numbers and keeps the calendar day", async () => {
    const query = vi.fn().mockResolvedValue([
      { day: "2026-11-30 00:00:00", txids: "4", ios_txids: "3", android_txids: "2", devices: "5" },
      { day: "2026-12-01", txids: 1, ios_txids: 0, android_txids: 1, devices: 1 },
    ]);

    await expect(loadSentTxs(connectionWith(query))).resolves.toEqual([
      { day: "2026-11-30", txids: 4, ios_txids: 3, android_txids: 2, devices: 5 },
      { day: "2026-12-01", txids: 1, ios_txids: 0, android_txids: 1, devices: 1 },
    ]);
  });

  it("runs the query again only after one minute", async () => {
    const query = vi.fn().mockResolvedValue([{ day: "2026-12-02", txids: "1", ios_txids: "1", android_txids: "0", devices: "1" }]);

    await loadSentTxs(connectionWith(query));
    vi.setSystemTime(new Date("2026-12-02T12:00:59Z"));
    await loadSentTxs(connectionWith(query));
    expect(query).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date("2026-12-02T12:01:00Z"));
    await loadSentTxs(connectionWith(query));
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("returns the last count when a later query fails", async () => {
    const rows = [{ day: "2026-12-02", txids: "8", ios_txids: "5", android_txids: "3", devices: "6" }];
    const query = vi.fn().mockResolvedValueOnce(rows).mockRejectedValueOnce(new Error("db down"));

    const first = await loadSentTxs(connectionWith(query));
    vi.setSystemTime(new Date("2026-12-02T12:01:00Z"));
    const second = await loadSentTxs(connectionWith(query));
    const third = await loadSentTxs(connectionWith(query));

    expect(second).toEqual(first);
    expect(third).toEqual([{ day: "2026-12-02", txids: 8, ios_txids: 5, android_txids: 3, devices: 6 }]);
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("starts the cache minute when the query finishes", async () => {
    const query = vi.fn().mockImplementation(async () => {
      vi.setSystemTime(new Date("2026-12-02T12:01:30Z"));
      return [{ day: "2026-12-02", txids: "1", ios_txids: "1", android_txids: "0", devices: "1" }];
    });

    await loadSentTxs(connectionWith(query));
    vi.setSystemTime(new Date("2026-12-02T12:02:29Z"));
    await loadSentTxs(connectionWith(query));

    expect(query).toHaveBeenCalledTimes(1);
  });

  it("shares one query across overlapping callers", async () => {
    let release: (rows: Array<Record<string, unknown>>) => void = () => {};
    const query = vi.fn().mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      })
    );
    const row = [{ day: "2026-12-02", txids: "1", ios_txids: "1", android_txids: "0", devices: "1" }];
    const expected = [{ day: "2026-12-02", txids: 1, ios_txids: 1, android_txids: 0, devices: 1 }];

    const first = loadSentTxs(connectionWith(query));
    const second = loadSentTxs(connectionWith(query));
    release(row);

    await expect(first).resolves.toEqual(expected);
    await expect(second).resolves.toEqual(expected);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it("returns no count when the first query fails", async () => {
    const query = vi.fn().mockRejectedValueOnce(new Error("db down")).mockResolvedValueOnce([]);

    await expect(loadSentTxs(connectionWith(query))).resolves.toBeUndefined();
    await expect(loadSentTxs(connectionWith(query))).resolves.toEqual([]);
    expect(query).toHaveBeenCalledTimes(2);
  });
});
