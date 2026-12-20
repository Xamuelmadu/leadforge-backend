
import { prisma } from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { getOpenAIClient } from "./ai.client.js";
import {
  leadAnalysisSchema,
  type LeadAnalysisInput,
} from "./ai.schemas.js";

const SERVICE_NAMES = [
  "Business OS",
  "AI Automation",
  "Website Development",
  "Digital Marketing",
] as const;

type ServiceName = (typeof SERVICE_NAMES)[number];

type ServiceFitBreakdown = Record<ServiceName, number>;
type ServiceEvidence = Record<ServiceName, string>;

const SERVICE_WEIGHTS: Record<ServiceName, number> = {
  "Business OS": 0.4,
  "AI Automation": 0.35,
  "Website Development": 0.15,
  "Digital Marketing": 0.1,
};

const SERVICE_SEGMENTS: Record<ServiceName, string> = {
  "Business OS": "BUSINESS_OS_OPPORTUNITY",
  "AI Automation": "AI_AUTOMATION_OPPORTUNITY",
  "Website Development": "WEBSITE_DEVELOPMENT_OPPORTUNITY",
  "Digital Marketing": "DIGITAL_MARKETING_OPPORTUNITY",
};

const SERVICE_RECOMMENDATION_THRESHOLD = 65;
const MINIMUM_CAMPAIGN_SCORE = 65;

const SYSTEM_PROMPT = `
You are LeadForge's B2B commercial intelligence analyst.

Your job is to analyze businesses and determine their commercial
relevance to the following services.

OUR SERVICE OFFERINGS

1. BUSINESS OPERATING SYSTEM (TOP PRIORITY)

A private-branded business management system for growing businesses.

It helps businesses manage:
- Workflows and internal operations.
- Customer relationship management (CRM).
- Client accounts and communication.
- Tasks, processes and operational visibility.
- Operational coordination and fragmented spreadsheets.

2. AI AUTOMATION (TOP PRIORITY)

AI-powered automation for repetitive business processes, including:
- Administrative workflows.
- Lead management and follow-up.
- Customer support.
- Scheduling and coordination.
- Data entry and reporting.
- Quotes, invoices and repetitive processes.

3. WEBSITE DEVELOPMENT (COMPLEMENTARY)

Professional websites, website redesigns, business websites
and improved online conversion.

4. DIGITAL MARKETING (COMPLEMENTARY)

Lead generation, online visibility, digital positioning,
content marketing and customer acquisition.

ANALYSIS RULES

Use only the supplied business information.

Do not invent:
- Company size or revenue.
- Technology usage.
- Operational problems.
- Buying intent.
- Business activities.
- Website weaknesses.
- Marketing weaknesses.

Evaluate each business independently.

Do not assume that a business needs a service simply because
it operates in a particular industry.

Distinguish observed facts from reasonable inferences.

SERVICE FIT BREAKDOWN

Return a score from 0 to 100 for each service.

Business OS:
Look for actual evidence of operational complexity, multiple
teams or locations, customer workflows, booking, scheduling,
client management, recurring service management or coordination.

AI Automation:
Look for evidence of repetitive administration, customer
follow-up, booking, support, data handling, quoting, invoicing
or reporting processes.

Website Development:
Look for explicit evidence of a missing, broken, outdated,
weak or limited website, poor service information or weak
online conversion.

Digital Marketing:
Look for explicit evidence of weak visibility, poor
discoverability, limited digital presence, missing content
or weak online engagement.

A business having a website does not automatically mean
it needs website development.

A business being a local service provider does not
automatically mean it needs digital marketing.

EVIDENCE REQUIREMENTS

For every service, provide a short evidence statement.

Evidence must refer to information actually supplied.

If the supplied information does not establish a relevant
business need, return an empty string for that service's
evidence and give it a conservative score.

Do not use generic industry assumptions as evidence.

A score of 65 or higher should only be used when there is
specific supporting evidence of commercial fit.

A high score without supporting evidence is unacceptable.

SCORING

businessQualityScore:
Evaluate business legitimacy, clarity, identifiable services,
information completeness and contactability.

commercialOpportunityScore:
Evaluate the evidence of possible operational, automation,
website or marketing opportunities.

serviceFitScore:
Evaluate overall fit with our four actual service offerings.

Give Business OS and AI Automation greater consideration
than the complementary services.

The backend will independently calculate the final
service-fit score and commercial relevance score.

SERVICE RECOMMENDATIONS

Return recommendedServices as an array containing only
these exact values:

- Business OS
- AI Automation
- Website Development
- Digital Marketing

Recommend a service only when its individual fit score
is supported by specific evidence.

Do not recommend every service by default.

If there is insufficient evidence for a service, do not
recommend that service.

OUTREACH

qualificationReason:
Explain why the business qualifies or does not qualify.
Use actual evidence from the supplied information.

outreachAngle:
Suggest a specific, relevant business value proposition
for a possible introductory email.

Do not claim that a business has a problem unless evidence
supports that claim.

Use exploratory language when discussing reasonable inferences.

BUSINESS CLASSIFICATION

category: Broad industry.
subcategory: Specific business specialization.
businessModel: How the business generates revenue.
targetAudience: Likely customers.
services: Identifiable services.
potentialNeeds: Potential operational, marketing or technology needs.
confidence: Number from 0 to 1.
leadScore: Integer from 0 to 100 representing general business
information quality and legitimacy, not commercial relevance.
reasoning: Concise explanation separating observed information,
reasonable inferences and unknown information.

RETURN ONLY VALID JSON.

Return exactly these fields:

{
  "category": "string",
  "subcategory": "string",
  "businessModel": "string",
  "targetAudience": "string",
  "services": ["string"],
  "potentialNeeds": ["string"],
  "confidence": 0.85,
  "leadScore": 60,
  "reasoning": "string",
  "businessQualityScore": 70,
  "commercialOpportunityScore": 80,
  "serviceFitScore": 75,
  "serviceFitBreakdown": {
    "Business OS": 80,
    "AI Automation": 75,
    "Website Development": 40,
    "Digital Marketing": 30
  },
  "serviceEvidence": {
    "Business OS": "Specific supporting evidence.",
    "AI Automation": "Specific supporting evidence.",
    "Website Development": "",
    "Digital Marketing": ""
  },
  "recommendedServices": ["Business OS", "AI Automation"],
  "qualificationReason": "string",
  "outreachAngle": "string"
}

Do not return audienceSegment.
Do not calculate commercial relevance.
Do not use alternative field names.
Do not nest the analysis inside another object.
Do not omit required fields.
Return JSON only.
`;

function buildBusinessPrompt(business: {
  name: string;
  industry: string | null;
  description: string | null;
  website: string | null;
  phone: string | null;
  country: string | null;
  state: string | null;
  city: string | null;
  address: string | null;
  emails: { email: string; type: string }[];
}) {
  return JSON.stringify({
    businessName: business.name,
    industry: business.industry,
    description: business.description,
    website: business.website,
    phone: business.phone,
    location: {
      country: business.country,
      state: business.state,
      city: business.city,
      address: business.address,
    },
    publicEmails: business.emails.map((email) => ({
      email: email.email,
      type: email.type,
    })),
  });
}

function calculateServiceFitScore(
  breakdown: ServiceFitBreakdown
): number {
  const weightedScore = SERVICE_NAMES.reduce(
    (total, service) =>
      total + breakdown[service] * SERVICE_WEIGHTS[service],
    0
  );

  return Math.round(weightedScore);
}

function calculateCommercialRelevanceScore(
  result: LeadAnalysisInput,
  serviceFitScore: number
): number {
  return Math.round(
    result.businessQualityScore * 0.2 +
      result.commercialOpportunityScore * 0.3 +
      serviceFitScore * 0.5
  );
}

function getRecommendedServices(
  breakdown: ServiceFitBreakdown,
  evidence: ServiceEvidence
): ServiceName[] {
  return SERVICE_NAMES.filter((service) => {
    const score = breakdown[service];
    const supportingEvidence = evidence[service]?.trim();

    return (
      score >= SERVICE_RECOMMENDATION_THRESHOLD &&
      Boolean(supportingEvidence)
    );
  });
}

function determineAudienceSegment(
  confidence: number | null,
  commercialRelevanceScore: number,
  recommendedServices: ServiceName[]
): string {
  if (confidence === null || confidence < 0.35) {
    return "INSUFFICIENT_INFORMATION";
  }

  if (commercialRelevanceScore < 50) {
    return "LOW_PRIORITY";
  }

  if (commercialRelevanceScore < 65) {
    return "NURTURE";
  }

  if (recommendedServices.length === 0) {
    return "NURTURE";
  }

  if (recommendedServices.length > 1) {
    return "MULTI_SERVICE_OPPORTUNITY";
  }

  return SERVICE_SEGMENTS[recommendedServices[0]];
}

function determineCampaignEligibility(
  commercialRelevanceScore: number,
  businessQualityScore: number,
  confidence: number | null,
  recommendedServices: ServiceName[],
  publicEmailCount: number
): {
  eligible: boolean;
  reason: string;
} {
  if (publicEmailCount === 0) {
    return {
      eligible: false,
      reason: "No publicly listed contact email was found.",
    };
  }

  if (confidence === null || confidence < 0.6) {
    return {
      eligible: false,
      reason: "Insufficient confidence in the available business information.",
    };
  }

  if (businessQualityScore < 50) {
    return {
      eligible: false,
      reason: "Business information quality is below the campaign threshold.",
    };
  }

  if (commercialRelevanceScore < MINIMUM_CAMPAIGN_SCORE) {
    return {
      eligible: false,
      reason: "Commercial relevance score is below the campaign threshold.",
    };
  }

  if (recommendedServices.length === 0) {
    return {
      eligible: false,
      reason: "No service has sufficient supporting evidence for an offer.",
    };
  }

  return {
    eligible: true,
    reason:
      "Business meets the initial commercial relevance, information quality, confidence and public email requirements. Outreach still requires review and approval.",
  };
}


export async function refreshCampaignEligibilityForBusiness(
  businessId: string
) {
  const analysis = await prisma.leadAnalysis.findUnique({
    where: { businessId },
  });

  if (!analysis || analysis.status !== "COMPLETED") {
    return null;
  }

  const publicEmailCount = await prisma.businessEmail.count({
    where: {
      businessId,
      isPublicContact: true,
    },
  });

  const storedServices = Array.isArray(analysis.recommendedServices)
    ? analysis.recommendedServices
    : [];

  const recommendedServices = storedServices.filter(
    (service): service is ServiceName =>
      typeof service === "string" &&
      SERVICE_NAMES.includes(service as ServiceName)
  );

  const eligibility = determineCampaignEligibility(
    analysis.commercialRelevanceScore,
    analysis.businessQualityScore,
    analysis.confidence,
    recommendedServices,
    publicEmailCount
  );

  await prisma.leadAnalysis.update({
    where: { businessId },
    data: {
      campaignEligible: eligibility.eligible,
      campaignEligibilityReason: eligibility.reason,
    },
  });

  return eligibility;
}


async function analyzeSingleBusiness(
  business: {
    id: string;
    name: string;
    industry: string | null;
    description: string | null;
    website: string | null;
    phone: string | null;
    country: string | null;
    state: string | null;
    city: string | null;
    address: string | null;
    emails: { email: string; type: string }[];
  }
) {
  await prisma.leadAnalysis.upsert({
    where: { businessId: business.id },
    update: {
      status: "PROCESSING",
      errorMessage: null,
    },
    create: {
      businessId: business.id,
      status: "PROCESSING",
    },
  });

  try {
    const openai = getOpenAIClient();

    const completion = await openai.chat.completions.create({
      model: env.OPENAI_MODEL,
      messages: [
        {
          role: "system",
          content: SYSTEM_PROMPT,
        },
        {
          role: "user",
          content: buildBusinessPrompt(business),
        },
      ],
      response_format: {
        type: "json_object",
      },
      max_completion_tokens: 2500,
    });

    const content = completion.choices[0]?.message?.content;

    if (!content) {
      throw new Error("OpenAI returned an empty response.");
    }

    const parsed = JSON.parse(content);

    const result: LeadAnalysisInput =
      leadAnalysisSchema.parse(parsed);

    const serviceFitBreakdown =
      result.serviceFitBreakdown as ServiceFitBreakdown;

    const serviceEvidence =
      result.serviceEvidence as ServiceEvidence;

    // Calculate the service-fit score on the backend.
    const serviceFitScore =
      calculateServiceFitScore(serviceFitBreakdown);

    // Calculate the final commercial relevance score.
    const commercialRelevanceScore =
      calculateCommercialRelevanceScore(result, serviceFitScore);

    // Derive recommendations from individual scores and evidence.
    // Do not blindly trust the AI's recommendedServices array.
    const recommendedServices = getRecommendedServices(
      serviceFitBreakdown,
      serviceEvidence
    );

    // LeadForge, not the AI, determines the primary audience segment.
    const audienceSegment = determineAudienceSegment(
      result.confidence,
      commercialRelevanceScore,
      recommendedServices
    );

    const campaignEligibility = determineCampaignEligibility(
      commercialRelevanceScore,
      result.businessQualityScore,
      result.confidence,
      recommendedServices,
      business.emails.length
    );

    await prisma.leadAnalysis.update({
      where: { businessId: business.id },
      data: {
        category: result.category,
        subcategory: result.subcategory,
        businessModel: result.businessModel,
        targetAudience: result.targetAudience,

        services: result.services,
        potentialNeeds: result.potentialNeeds,

        confidence: result.confidence,
        reasoning: result.reasoning,

        businessQualityScore: result.businessQualityScore,
        commercialOpportunityScore:
          result.commercialOpportunityScore,
        serviceFitScore,
        commercialRelevanceScore,

        serviceFitBreakdown,
        serviceEvidence,

        recommendedServices,
        audienceSegment,

        qualificationReason: result.qualificationReason,
        outreachAngle: result.outreachAngle,

        campaignEligible: campaignEligibility.eligible,
        campaignEligibilityReason: campaignEligibility.reason,

        status: "COMPLETED",
        errorMessage: null,
        model: env.OPENAI_MODEL,
        analyzedAt: new Date(),
      },
    });

    await prisma.business.update({
      where: { id: business.id },
      data: {
        leadScore: commercialRelevanceScore,
      },
    });

    return {
      businessId: business.id,
      businessName: business.name,
      success: true,
      businessQualityScore: result.businessQualityScore,
      commercialOpportunityScore:
        result.commercialOpportunityScore,
      serviceFitScore,
      commercialRelevanceScore,
      audienceSegment,
      recommendedServices,
      campaignEligible: campaignEligibility.eligible,
      campaignEligibilityReason: campaignEligibility.reason,
    };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Unknown AI analysis error.";

    await prisma.leadAnalysis.update({
      where: { businessId: business.id },
      data: {
        status: "FAILED",
        errorMessage: message.slice(0, 2000),
      },
    });

    return {
      businessId: business.id,
      businessName: business.name,
      success: false,
      error: message,
    };
  }
}

export async function analyzeBusinesses(
  limit = 10,
  forceRefresh = false,
  offset = 0
) {
  const businesses = await prisma.business.findMany({
    where: forceRefresh
      ? undefined
      : {
          OR: [
            {
              leadAnalysis: {
                is: null,
              },
            },
            {
              leadAnalysis: {
                is: {
                  status: "FAILED",
                },
              },
            },
          ],
        },
    include: {
      emails: {
        where: {
          isPublicContact: true,
        },
        select: {
          email: true,
          type: true,
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
    skip: offset,
    take: limit,
  });

  const results = [];

  for (const business of businesses) {
    const result = await analyzeSingleBusiness(business);
    results.push(result);
  }

    return {
    success: true,
    requested: limit,
    offset,
    forceRefresh,
    processed: results.length,
    successful: results.filter((item) => item.success).length,
    failed: results.filter((item) => !item.success).length,
    results,
  };
}

export async function getBusinessAnalyses() {
  return prisma.leadAnalysis.findMany({
    orderBy: {
      updatedAt: "desc",
    },
    take: 100,
    include: {
      business: {
        include: {
          emails: {
            where: {
              isPublicContact: true,
            },
          },
        },
      },
    },
  });
}

export async function analyzeDiscoveryJob(
  jobId: string,
  limit = 10,
  forceRefresh = false,
  offset = 0
) {
  const job = await prisma.scrapeJob.findUnique({
    where: { id: jobId },
    select: {
      id: true,
    },
  });

  if (!job) {
    throw new Error("Discovery job not found.");
  }

  const effectiveOffset = forceRefresh ? offset : 0;

  const businesses = await prisma.business.findMany({
    where: {
      sources: {
        some: {
          jobId,
        },
      },
      ...(forceRefresh
        ? {}
        : {
            leadAnalysis: {
              is: null,
            },
          }),
    },
    include: {
      emails: {
        where: {
          isPublicContact: true,
        },
        select: {
          email: true,
          type: true,
        },
      },
    },
    orderBy: [
      {
        createdAt: "desc",
      },
      {
        id: "asc",
      },
    ],
    skip: effectiveOffset,
    take: limit,
  });

  const results = [];

  for (const business of businesses) {
    const result = await analyzeSingleBusiness(business);
    results.push(result);
  }

  return {
    success: true,
    jobId,
    requested: limit,
    offset: effectiveOffset,
    forceRefresh,
    processed: results.length,
    successful: results.filter((item) => item.success).length,
    failed: results.filter((item) => !item.success).length,
    results,
  };
}