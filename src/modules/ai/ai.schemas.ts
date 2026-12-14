
import { z } from "zod";

export const analyzeBusinessesSchema = z.object({
  limit: z.coerce.number().int().min(1).max(10).default(10),
});

export const aiAnalysisOutputSchema = z.object({
  category: z.string().min(1),
  subcategory: z.string().min(1),
  businessModel: z.string().min(1),
  targetAudience: z.string().min(1),

  services: z.array(z.string()).max(15),

  potentialNeeds: z.array(z.string()).max(15),

  confidence: z.number().min(0).max(1),

  leadScore: z.number().int().min(0).max(100),

  reasoning: z.string().min(1),
});

export type AIAnalysisOutput = z.infer<
  typeof aiAnalysisOutputSchema
>;
