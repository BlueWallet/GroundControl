import "reflect-metadata";
import { Repository } from "typeorm";
import { TokenToAddress } from "./entity/TokenToAddress";
import { SendQueue } from "./entity/SendQueue";
import dataSource from "./data-source";
import { components } from "./openapi/api";
import { LruCache } from "./lru-cache";
import { scriptPubKeyAddresses } from "./script-pub-key";
import { normalizeOs } from "./push-identity";
require("dotenv").config();
const url = require("url");

if (!process.env.BITCOIN_RPC) {
  console.error("not all env variables set");
  process.exit();
}

let jayson = require("jayson/promise");
let rpc = url.parse(process.env.BITCOIN_RPC);
let client = jayson.client.http(rpc);

const processedTxids = new LruCache(250000);

process
  .on("unhandledRejection", (reason, p) => {
    console.error(reason, "Unhandled Rejection at Promise", p);
    process.exit(1);
  })
  .on("uncaughtException", (err) => {
    console.error(err, "Uncaught Exception thrown");
    process.exit(1);
  });

let sendQueueRepository: Repository<SendQueue>;

async function processMempool() {
  process.env.VERBOSE && console.log("cached txids=", processedTxids.size);
  const responseGetrawmempool = await client.request("getrawmempool", []);
  if (!Array.isArray(responseGetrawmempool?.result)) {
    console.warn("getrawmempool returned no tx list");
    return;
  }
  process.env.VERBOSE && console.log(responseGetrawmempool.result.length, "txs in mempool");

  let addresses: string[] = [];
  let allPotentialPushPayloadsArray: components["schemas"]["PushNotificationOnchainAddressGotUnconfirmedTransaction"][] = [];

  let rpcBatch = [];
  const batchSize = 100;
  let countTxidsProcessed = 0;
  for (const txid of responseGetrawmempool.result) {
    countTxidsProcessed++;
    if (!txid) continue;
    if (!processedTxids.has(txid)) rpcBatch.push(client.request("getrawtransaction", [txid, true], undefined, false));
    if (rpcBatch.length >= batchSize || countTxidsProcessed === responseGetrawmempool.result.length) {
      if (rpcBatch.length === 0) continue;
      const startBatch = +new Date();
      // got enough txids lets batch fetch them from bitcoind rpc
      const responses = await client.request(rpcBatch);
      if (!Array.isArray(responses)) {
        console.warn("getrawtransaction batch returned no results");
        allPotentialPushPayloadsArray = [];
        addresses = [];
        rpcBatch = [];
        continue;
      }
      for (const response of responses) {
        if (response?.result && Array.isArray(response.result.vout)) {
          for (const output of response.result.vout) {
            for (const address of scriptPubKeyAddresses(output?.scriptPubKey)) {
              addresses.push(address);
              processedTxids.add(response.result.txid);
              const payload: components["schemas"]["PushNotificationOnchainAddressGotUnconfirmedTransaction"] = {
                address,
                txid: response.result.txid,
                sat: Math.floor(output.value * 100000000),
                type: 3,
                level: "transactions",
                token: "",
                os: "ios",
              };
              allPotentialPushPayloadsArray.push(payload);
            }
          }
        }
      }

      if (addresses.length === 0) {
        allPotentialPushPayloadsArray = [];
        addresses = [];
        rpcBatch = [];
        continue;
      }

      // fetching found addresses from db:
      const query = dataSource.getRepository(TokenToAddress).createQueryBuilder().where("address IN (:...address)", { address: addresses });
      for (const t2a of await query.getMany()) {
        // found all addresses that we are tracking on behalf of our users. now,
        // iterating all addresses in a block to see if there is a match.
        // we could only iterate tracked addresses, but that would imply deduplication which is not good (for example,
        // in a single block user could get several incoming payments to different owned addresses)
        // cycle in cycle is less than optimal, but we can live with that for now
        for (let payload of allPotentialPushPayloadsArray) {
          if (t2a.address === payload.address) {
            process.env.VERBOSE && console.log("enqueueing", payload);
            payload.os = normalizeOs(t2a.os);
            payload.token = t2a.token;
            payload.type = 3;
            payload.level = "transactions";
            payload.badge = 1;
            await sendQueueRepository.save({
              data: JSON.stringify(payload),
            });
          }
        }
      }

      allPotentialPushPayloadsArray = [];
      addresses = [];
      rpcBatch = [];

      const endBatch = +new Date();
      // process.stdout.write('.');
      process.env.VERBOSE && console.log("batch took", (endBatch - startBatch) / 1000, "sec");
    }
  }
}

dataSource
  .initialize()
  .then(async (connection) => {
    // start worker
    console.log("db connected");
    console.log("running groundcontrol worker-processmempool");
    console.log(require("fs").readFileSync("./bowie.txt").toString("ascii"));

    sendQueueRepository = dataSource.getRepository(SendQueue);

    while (1) {
      const start = +new Date();
      try {
        await processMempool();
      } catch (error) {
        console.warn("Exception in processMempool():", error);
      }
      const end = +new Date();
      console.log("processing mempool took", (end - start) / 1000, "sec");
      console.log("-----------------------");
      await new Promise((resolve) => setTimeout(resolve, 9000, false));
    }
  })
  .catch((error) => {
    console.error("exception in mempool processor:", error, "comitting suicide");
    process.exit(1);
  });
