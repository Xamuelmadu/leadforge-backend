
import express from "express";
import cors from "cors";
import helmet from "helmet";

import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";

import discoveryRoutes from "./modules/discovery/discovery.routes.js";
import aiRoutes from "./modules/ai/ai.routes.js";
import enrichmentRoutes from "./modules/enrichment/enrichment.routes.js";
import campaignRoutes from "./modules/campaigns/campaign.routes.js";
import { resendWebhookController } from "./modules/campaigns/campaign.webhook.controller.js";
import callingRoutes from "./modules/calling/calling.routes.js";

const app = express();

app.use(helmet());

app.use(
  cors({
    origin: env.FRONTEND_URL,
    credentials: true,
  })
);

// Resend webhook must receive the original raw request body.
app.post(
  "/api/webhooks/resend",
  express.raw({ type: "application/json", limit: "1mb" }),
  resendWebhookController
);

// Parse JSON for all other API routes.
app.use(express.json({ limit: "1mb" }));

app.use("/api/discovery", discoveryRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/enrichment", enrichmentRoutes);
app.use("/api/campaigns", campaignRoutes);
app.use("/api/calling", callingRoutes);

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

    res.status(503).json({
      success: false,
      message: "Database connection failed.",
      database: "disconnected",
    });
  }
});

export default app;
