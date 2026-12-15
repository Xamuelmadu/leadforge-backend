
import { z } from "zod";

export const SERVICE_NAMES = [
  "Business OS",
  "AI Automation",
  "Website Development",
  "Digital Marketing",
] as const;

export const AUDIENCE_SEGMENTS = [
  "BUSINESS_OS_OPPORTUNITY",
  "AI_AUTOMATION_OPPORTUNITY",
  "WEBSITE_DEVELOPMENT_OPPORTUNITY",
  "DIGITAL_MARKETING_OPPORTUNITY",
  "MULTI_SERVICE_OPPORTUNITY",
  "NURTURE",
  "LOW_PRIORITY",
  "INSUFFICIENT_INFORMATION",
] as const;


export const analyzeBusinessesSchema = z.object({
  limit: z.number().int().min(1).max(10).default(10),
  offset: z.number().int().min(0).default(0),
  forceRefresh: z.boolean().default(false),
});


const serviceFitSchema = z.object({
  "Business OS": z.number().int().min(0).max(100),
  "AI Automation": z.number().int().min(0).max(100),
  "Website Development": z.number().int().min(0).max(100),
  "Digital Marketing": z.number().int().min(0).max(100),
});

const serviceEvidenceSchema = z.object({
  "Business OS": z.string(),
  "AI Automation": z.string(),
  "Website Development": z.string(),
  "Digital Marketing": z.string(),
});

export const leadAnalysisSchema = z.object({
  category: z.string(),
  subcategory: z.string(),
  businessModel: z.string(),
  targetAudience: z.string(),

  services: z.array(z.string()),
  potentialNeeds: z.array(z.string()),

  confidence: z.number().min(0).max(1),
  leadScore: z.number().int().min(0).max(100),
  reasoning: z.string(),

  businessQualityScore: z.number().int().min(0).max(100),
  commercialOpportunityScore: z.number().int().min(0).max(100),
  serviceFitScore: z.number().int().min(0).max(100),

  serviceFitBreakdown: serviceFitSchema,
  serviceEvidence: serviceEvidenceSchema,

  recommendedServices: z.array(
    z.enum(SERVICE_NAMES)
  ),

  qualificationReason: z.string(),
  outreachAngle: z.string(),
});

export type LeadAnalysisInput = z.infer<
  typeof leadAnalysisSchema
>;
