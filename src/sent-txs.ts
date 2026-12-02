import { DataSource } from "typeorm";

const SENT_TXS_TTL_MS = 60 * 1000;

const SENT_TXS_SQL = `SELECT DATE_FORMAT(created, '%Y-%m-%d') AS day,
              COUNT(DISTINCT txid) AS txids,
              COUNT(DISTINCT IF(os = 'ios', txid, NULL)) AS ios_txids,
              COUNT(DISTINCT IF(os = 'android', txid, NULL)) AS android_txids,
              COUNT(DISTINCT token) AS devices
       FROM token_to_txid
       WHERE created >= CURDATE() - INTERVAL 7 DAY
       GROUP BY day
       ORDER BY day`;

export type SentTxDay = {
  day: string;
  txids: number;
  ios_txids: number;
  android_txids: number;
  devices: number;
};

let sentTxsCache: { at: number; rows: SentTxDay[] } | undefined;
let sentTxsInflight: Promise<SentTxDay[] | undefined> | undefined;

export function clearSentTxsCache() {
  sentTxsCache = undefined;
  sentTxsInflight = undefined;
}

function mapSentTxRows(sentTxRows: Array<Record<string, unknown>>): SentTxDay[] {
  return sentTxRows.map((row) => ({
    day: String(row.day).slice(0, 10),
    txids: Number(row.txids),
    ios_txids: Number(row.ios_txids),
    android_txids: Number(row.android_txids),
    devices: Number(row.devices),
  }));
}

async function readSentTxs(connection: Pick<DataSource, "query">): Promise<SentTxDay[] | undefined> {
  try {
    const sentTxRows = (await connection.query(SENT_TXS_SQL)) as Array<Record<string, unknown>>;
    const rows = mapSentTxRows(sentTxRows);
    sentTxsCache = { at: Date.now(), rows };
    return rows;
  } catch (error) {
    console.error("sent_txs query failed:", error);
    if (sentTxsCache) sentTxsCache = { at: Date.now(), rows: sentTxsCache.rows };
    return sentTxsCache?.rows;
  }
}

export function loadSentTxs(connection: Pick<DataSource, "query">): Promise<SentTxDay[] | undefined> {
  const now = Date.now();
  if (sentTxsCache && now - sentTxsCache.at < SENT_TXS_TTL_MS) {
    return Promise.resolve(sentTxsCache.rows);
  }
  if (!sentTxsInflight) {
    sentTxsInflight = readSentTxs(connection).finally(() => {
      sentTxsInflight = undefined;
    });
  }
  return sentTxsInflight;
}
