import express from "express";
import cors from "cors";
import helmet from "helmet";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";
import discoveryRoutes from "./modules/discovery/discovery.routes.js";

const app = express();

app.use(helmet());

app.use(
  cors({
    origin: env.FRONTEND_URL,
    credentials: true,
  })
);

app.use(express.json({ limit: "1mb" }));

app.use("/api/discovery", discoveryRoutes);

app.get("/", (_req, res) => {
  res.json({
    success: true,
    name: "LeadForge API",
    message: "LeadForge backend is running.",
  });
});

app.get("/api/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    res.status(200).json({
      success: true,
      message: "API and database are healthy.",
      database: "connected",
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Health check failed:", error);

if (error instanceof Error) {
  console.error("Error name:", error.name);
  console.error("Error message:", error.message);
  console.error("Error cause:", error.cause);
}

if (error && typeof error === "object") {
  console.error(
    "Error properties:",
    Object.getOwnPropertyNames(error)
  );
}

    res.status(503).json({
      success: false,
      message: "Database connection failed.",
      database: "disconnected",
    });
  }
});

export default app;