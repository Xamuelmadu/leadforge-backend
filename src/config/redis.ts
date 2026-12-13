
import IORedis from "ioredis";
import { env } from "./env.js";

export const redisConnection = env.REDIS_URL
  ? new IORedis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
    })
  : null;

export function requireRedisConnection(): IORedis {
  if (!redisConnection) {
    throw new Error(
      "REDIS_URL is not configured. Add a Redis connection URL to enable background enrichment."
    );
  }

  return redisConnection;
}
