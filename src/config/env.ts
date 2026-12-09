
import "dotenv/config";
import process from "node:process";
import { z } from "zod";

const envSchema = z.object({
  // Application environment
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),

  // API server
  PORT: z.coerce
    .number()
    .int()
    .positive()
    .default(5000),

  // Database
  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required"),

  DIRECT_URL: z
    .string()
    .optional(),

  // Frontend
  FRONTEND_URL: z
    .string()
    .default("http://localhost:3000"),

  // Google Places API (optional)
  GOOGLE_PLACES_API_KEY: z
    .string()
    .optional(),

  // OpenStreetMap / Nominatim
  OSM_USER_AGENT: z
    .string()
    .default("LeadForge/1.0 (business discovery)"),

  // OpenStreetMap / Overpass
  OVERPASS_API_URL: z
    .string()
    .url()
    .default("https://overpass-api.de/api/interpreter"),
});

export const env = envSchema.parse(process.env);
