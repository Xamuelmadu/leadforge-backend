
import { prisma } from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { getOpenAIClient } from "./ai.client.js";
import {
  aiAnalysisOutputSchema,
  type AIAnalysisOutput,
} from "./ai.schemas.js";


const SYSTEM_PROMPT = `
You are LeadForge's B2B lead intelligence analyst.

Analyze the supplied business information and identify its
commercial characteristics and potential value as a prospect.

Use only the supplied information.

Do not invent company size, revenue, services, customers,
technology usage, or confirmed buying intent.

Distinguish observed information from reasonable inferences.

Return ONLY valid JSON with exactly these fields:

{
  "category": "string",
  "subcategory": "string",
  "businessModel": "string",
  "targetAudience": "string",
  "services": ["string"],
  "potentialNeeds": ["string"],
  "confidence": 0.85,
  "leadScore": 60,
  "reasoning": "string"
}

FIELD REQUIREMENTS:

category:
The broad business industry or category.

subcategory:
The specific service or business specialization.

businessModel:
How the business generates revenue.

targetAudience:
The likely customers of the business.

services:
An array of identifiable services.
Use an empty array if none can be established.

potentialNeeds:
An array of possible operational, marketing,
technology, or commercial needs.
Clearly treat these as potential opportunities,
not confirmed requirements.

confidence:
A number between 0 and 1 representing confidence
in the overall analysis based on available evidence.

leadScore:
An integer from 0 to 100.

Score using:
- Business clarity and legitimacy: 20 points.
- Commercial relevance and identifiable services: 25 points.
- Potential need for external services: 25 points.
- Availability and quality of business information: 15 points.
- Contactability: 15 points.

reasoning:
A concise explanation that separates:
1. Observed information.
2. Reasonable inferences.
3. Unknown information.

Use a JSON array for services and potentialNeeds.
Do not use alternative field names.
Do not nest the analysis inside another object.
Do not omit any required field.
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
      max_completion_tokens: 1500,
    });

   const content = completion.choices[0]?.message?.content;

if (!content) {
  throw new Error("OpenAI returned an empty response.");
}

console.log(
  `[AI RAW RESPONSE: ${business.name}]`,
  content
);

const parsed = JSON.parse(content);

    const result: AIAnalysisOutput =
      aiAnalysisOutputSchema.parse(parsed);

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
        status: "COMPLETED",
        errorMessage: null,
        model: env.OPENAI_MODEL,
        analyzedAt: new Date(),
      },
    });

    await prisma.business.update({
      where: { id: business.id },
      data: {
        leadScore: result.leadScore,
      },
    });

    return {
      businessId: business.id,
      businessName: business.name,
      success: true,
      leadScore: result.leadScore,
      category: result.category,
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

export async function analyzeBusinesses(limit = 10) {
  const businesses = await prisma.business.findMany({
    where: {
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
    take: limit,
  });

  const results = [];

  // Sequential processing keeps the initial implementation simple
  // and limits simultaneous OpenAI requests.
  for (const business of businesses) {
    const result = await analyzeSingleBusiness(business);
    results.push(result);
  }

  return {
    success: true,
    requested: limit,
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
