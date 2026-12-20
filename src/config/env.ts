
import "dotenv/config";
import process from "node:process";
import { z } from "zod";

const optionalNonEmptyString = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().min(1).optional(),
);

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),

  PORT: z.coerce.number().int().positive().default(5000),

  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),

  DIRECT_URL: z.string().optional(),

  FRONTEND_URL: z.string().default("http://localhost:3000"),

  GOOGLE_PLACES_API_KEY: z.string().optional(),

  TAVILY_API_KEY: z.string().optional(),

  RESEND_API_KEY: optionalNonEmptyString,

  RESEND_FROM_EMAIL: optionalNonEmptyString,

  RESEND_WEBHOOK_SECRET: optionalNonEmptyString,

  RESEND_REPLY_DOMAIN: z.string().optional(),

  OPENAI_API_KEY: z.string().min(1).optional(),

  OPENAI_MODEL: z.string().default("gpt-4.1-mini"),

  BACKEND_PUBLIC_URL: z.string().url().optional(),

  OSM_USER_AGENT: z
    .string()
    .default("LeadForge/1.0 (business discovery)"),

  OVERPASS_API_URL: z
    .string()
    .url()
    .default("https://overpass-api.de/api/interpreter"),

  REDIS_URL: z.string().url().optional(),
});

export const env = envSchema.parse(process.env);
