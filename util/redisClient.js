// 20261120: one place for the Redis connection of every Node service (index.js, AuthorCache.js,
// globalStore_NoLDAP.js) - ioredis instead of node-redis v3 (unmaintained since 2021).
// Same callback API for everything the services use (get/set/publish/subscribe/del/keys/expire/sadd/smembers/
// exists), plus: never crashes the process on a dropped connection, reconnects and re-subscribes by itself.
// DG_REDIS_HOST / DG_REDIS_PORT let a staging copy use its own Redis (production defaults: 127.0.0.1:6379).
"use strict";
let Redis = null;
try {
  Redis = require("ioredis");
} catch (e) {
  Redis = null; // node_modules without ioredis (older checkout): fall back to node-redis v3 below
}

const HOST = process.env.DG_REDIS_HOST || "127.0.0.1";
const PORT = parseInt(process.env.DG_REDIS_PORT || "6379", 10);
let seq = 0;

function createLegacyClient(name) {
  const client = require("redis").createClient({ host: HOST, port: PORT });
  client.on("error", function (err) {
    console.error(new Date().toISOString() + " [" + name + "] redis error: " + (err && err.message));
  });
  return client;
}

function createClient(options) {
  if (!Redis) return createLegacyClient((options && options.name) || "redis" + ++seq);
  const opts = Object.assign({}, options || {});
  // "name" is ioredis' Sentinel master name: never pass it through; show ours in CLIENT LIST instead
  const name = opts.name || "redis" + ++seq;
  delete opts.name;
  const client = new Redis(
    Object.assign(
      {
        host: HOST,
        port: PORT,
        connectionName: name,
        // like node-redis v3: queue commands while Redis restarts instead of failing them after 20 retries
        maxRetriesPerRequest: null,
        retryStrategy: function (times) {
          return Math.min(times * 200, 3000);
        },
      },
      opts
    )
  );
  let lastError = "";
  client.on("error", function (err) {
    const msg = (err && err.message) || String(err);
    if (msg !== lastError) {
      // log each distinct error once per outage, not every retry
      console.error(new Date().toISOString() + " [" + name + "] redis error: " + msg);
      lastError = msg;
    }
  });
  client.on("ready", function () {
    if (lastError) console.error(new Date().toISOString() + " [" + name + "] redis reconnected");
    lastError = "";
  });
  return client;
}

module.exports = { createClient: createClient, host: HOST, port: PORT, driver: Redis ? "ioredis" : "redis-v3" };
