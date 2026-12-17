import { z } from "zod";

export const createCampaignSchema = z.object({
  name: z.string().min(3).max(120),
  description: z.string().max(1000).optional(),
  service: z.enum([
    "BUSINESS_OS",
    "AI_AUTOMATION",
    "WEBSITE_DEVELOPMENT",
    "DIGITAL_MARKETING",
  ]),
  targetSegment: z.string().optional(),
  minLeadScore: z.number().int().min(0).max(100).default(65),
});

export type CreateCampaignInput = z.infer<
  typeof createCampaignSchema
>;

export const updateCampaignDraftSchema = z.object({
  subject: z.string().min(3).max(200),
  bodyText: z.string().min(20).max(10000),
});

export type UpdateCampaignDraftInput = z.infer<
  typeof updateCampaignDraftSchema
>;