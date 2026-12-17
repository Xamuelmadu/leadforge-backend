
import { prisma } from "../../config/prisma.js";
import { getOpenAIClient } from "../ai/ai.client.js";
import { env } from "../../config/env.js";

const SERVICE_LABELS: Record<string, string> = {
  BUSINESS_OS: "Business Operating System",
  AI_AUTOMATION: "AI Automation",
  WEBSITE_DEVELOPMENT: "Website Development",
  DIGITAL_MARKETING: "Digital Marketing",
};

export async function generateCampaignDrafts(campaignId: string) {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    include: {
      recipients: {
        where: {
          status: "SELECTED",
        },
        include: {
          business: {
            include: {
              leadAnalysis: true,
            },
          },
        },
      },
    },
  });

  if (!campaign) {
    throw new Error("Campaign not found.");
  }

  if (campaign.recipients.length === 0) {
    throw new Error("No recipients are awaiting draft generation.");
  }

  const openai = getOpenAIClient();
  const service = SERVICE_LABELS[campaign.service];

  const results = [];

  for (const recipient of campaign.recipients) {
    try {
      const analysis = recipient.business.leadAnalysis;

      const prompt = `
You are writing a concise, thoughtful B2B cold outreach email.

CAMPAIGN SERVICE:
${service}

BUSINESS:
Name: ${recipient.businessName}
Website: ${recipient.website ?? "Not available"}
Industry: ${recipient.business.industry ?? "Not available"}
Description: ${recipient.business.description ?? "Not available"}

AI BUSINESS ANALYSIS:
Category: ${analysis?.category ?? "Unknown"}
Business model: ${analysis?.businessModel ?? "Unknown"}
Target audience: ${analysis?.targetAudience ?? "Unknown"}
Reasoning: ${analysis?.reasoning ?? "Not available"}
Potential needs: ${JSON.stringify(analysis?.potentialNeeds ?? [])}
Service fit: ${JSON.stringify(analysis?.serviceFitBreakdown ?? {})}

OUTREACH ANGLE:
${recipient.outreachAngle ?? "Introduce the service and its potential business value."}

INSTRUCTIONS:
1. Write specifically about the selected campaign service.
2. Make the email sound natural, professional and human.
3. Keep it between 90 and 150 words.
4. Do not invent facts about the business.
5. Do not claim you visited or audited its website.
6. Do not pretend to know the recipient personally.
7. Do not make guaranteed results or unsupported performance claims.
8. Explain the potential value of the service in practical terms.
9. Use a soft call to action that invites a conversation.
10. Avoid generic marketing language and exaggerated promises.
11. Do not include fabricated sender names, addresses or contact details.
12. Return valid JSON only, with exactly these properties:
    subject: string
    bodyText: string

The email should be ready for human review, not automatic sending.
`;

      const response = await openai.chat.completions.create({
        model: env.OPENAI_MODEL,
        messages: [
          {
            role: "system",
            content:
              "You are an expert B2B email copywriter. Return valid JSON only.",
          },
          {
            role: "user",
            content: prompt,
          },
        ],
        response_format: {
          type: "json_object",
        },
        temperature: 0.7,
      });

      const content = response.choices[0]?.message?.content;

      if (!content) {
        throw new Error("AI returned an empty response.");
      }

      const draft = JSON.parse(content);

      if (
        typeof draft.subject !== "string" ||
        typeof draft.bodyText !== "string" ||
        !draft.subject.trim() ||
        !draft.bodyText.trim()
      ) {
        throw new Error("AI returned an invalid email draft.");
      }

      const updated = await prisma.campaignRecipient.update({
        where: {
          id: recipient.id,
        },
        data: {
          subject: draft.subject.trim(),
          bodyText: draft.bodyText.trim(),
          status: "DRAFTED",
        },
      });

      results.push({
        recipientId: updated.id,
        businessName: updated.businessName,
        emailAddress: updated.emailAddress,
        status: updated.status,
        subject: updated.subject,
      });
    } catch (error) {
      console.error(
        `Draft generation failed for ${recipient.businessName}:`,
        error
      );

      results.push({
        recipientId: recipient.id,
        businessName: recipient.businessName,
        emailAddress: recipient.emailAddress,
        status: "FAILED",
        error:
          error instanceof Error
            ? error.message
            : "Unknown draft generation error.",
      });
    }
  }

  const draftedCount = results.filter(
    (item) => item.status === "DRAFTED"
  ).length;

  return {
    campaignId,
    totalRecipients: campaign.recipients.length,
    draftedCount,
    failedCount: campaign.recipients.length - draftedCount,
    results,
  };
}
