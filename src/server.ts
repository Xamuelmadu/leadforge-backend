import app from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";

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

const shutdown = async (signal: string) => {
  console.log(`\n${signal} received. Shutting down...`);

  server.close(async () => {
    await prisma.$disconnect();
    console.log("Database disconnected.");
    process.exit(0);
  });
};

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));