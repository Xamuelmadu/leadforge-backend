
import app from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";
import { redisConnection } from "./config/redis.js";
import { enrichmentQueue } from "./modules/enrichment/queue/enrichment.queue.js";
import { startEnrichmentWorker } from "./modules/enrichment/workers/enrichment.worker.js";

const server = app.listen(env.PORT, () => {
  console.log(`
=====================================
       LEADFORGE API SERVER
=====================================

Environment: ${env.NODE_ENV}
Port:        ${env.PORT}
URL:         http://localhost:${env.PORT}

=====================================
  `);
});

const enrichmentWorker = startEnrichmentWorker();

const shutdown = async (signal: string) => {
  console.log(`\n${signal} received. Shutting down...`);

  server.close(async () => {
    try {
      await enrichmentWorker.close();
      await enrichmentQueue.close();

      if (redisConnection) {
        await redisConnection.quit();
      }

      await prisma.$disconnect();

      console.log("Enrichment worker stopped.");
      console.log("Redis disconnected.");
      console.log("Database disconnected.");

      process.exit(0);
    } catch (error) {
      console.error("Shutdown error:", error);
      process.exit(1);
    }
  });
};

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
