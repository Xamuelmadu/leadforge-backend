
import dns from "node:dns";
import { neonConfig } from "@neondatabase/serverless";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "../generated/prisma/client.js";
import ws from "ws";
import { env } from "./env.js";

// Prefer IPv4 to avoid the Node.js DNS resolution issue.
dns.setDefaultResultOrder("ipv4first");

// Configure WebSocket support for Node.js.
neonConfig.webSocketConstructor = ws;

const adapter = new PrismaNeon({
  connectionString: env.DATABASE_URL,
});

export const prisma = new PrismaClient({
  adapter,
});

