import { z } from "zod";

export const discoveryRequestSchema = z.object({
  industry: z.string().trim().min(2).max(100),

  country: z.string().trim().default("United States"),

  state: z.string().trim().optional(),

  city: z.string().trim().optional(),

  targetLeads: z.coerce.number().int().min(1).max(500).default(500),
});

export type DiscoveryRequest = z.infer<
  typeof discoveryRequestSchema
>;