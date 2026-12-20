
import { z } from "zod";
import { prisma } from "../../config/prisma.js";
import { getOpenAIClient } from "../ai/ai.client.js";
import { env } from "../../config/env.js";

const replyClassificationSchema = z.object({
  classification: z.enum([
    "INTERESTED",
    "NOT_INTERESTED",
    "REQUEST_INFORMATION",
    "MEETING_REQUEST",
    "REFERRAL",
    "OUT_OF_OFFICE",
    "UNSUBSCRIBE",
    "OTHER",
  ]),
  confidence: z.number().min(0).max(1),
  reason: z.string().min(1).max(500),
  summary: z.string().min(1).max(1000),
});

export async function classifyCampaignReply(replyId: string) {
  const reply = await prisma.campaignReply.findUnique({
    where: { id: replyId },
    include: {
      campaignRecipient: {
        include: {
          campaign: true,
        },
      },
    },
  });

  if (!reply) {
    throw new Error("Campaign reply not found.");
  }

  const openai = getOpenAIClient();

  const response = await openai.chat.completions.create({
    model: env.OPENAI_MODEL,
    temperature: 0.1,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content: `
You classify incoming business outreach email replies.

Classify only what the sender actually communicates.
Do not infer interest from politeness alone.
Do not treat an automatic out-of-office message as genuine interest.
Do not invent facts or intentions.

Allowed classifications:
INTERESTED: Clearly expresses interest in the offer or continuing the conversation.
NOT_INTERESTED: Clearly declines or says they do not need the service.
REQUEST_INFORMATION: Asks for more information, pricing, details or an explanation.
MEETING_REQUEST: Explicitly proposes or requests a meeting or call.
REFERRAL: Directs the sender to another person or department.
OUT_OF_OFFICE: Automatic absence or vacation response.
UNSUBSCRIBE: Explicitly asks not to receive further emails.
OTHER: Anything that does not clearly fit another category.

Return valid JSON only with:
classification, confidence, reason, summary.

Confidence must be between 0 and 1.
Keep the reason and summary concise.
`,
      },
      {
        role: "user",
        content: `
BUSINESS: ${reply.campaignRecipient?.businessName ?? "Unknown"}
CAMPAIGN SERVICE: ${reply.campaignRecipient?.campaign.service ?? "Unknown"}
SENDER: ${reply.senderEmail}
SUBJECT: ${reply.subject ?? "No subject"}

REPLY:
${reply.textBody.slice(0, 12000)}
`,
      },
    ],
  });

  const content = response.choices[0]?.message?.content;

  if (!content) {
    throw new Error("AI returned an empty reply classification.");
  }

  const parsed = replyClassificationSchema.safeParse(
    JSON.parse(content)
  );

  if (!parsed.success) {
    throw new Error("AI returned an invalid reply classification.");
  }

  return prisma.campaignReply.update({
    where: { id: replyId },
    data: {
      classification: parsed.data.classification,
      classificationConfidence: parsed.data.confidence,
      classificationReason: parsed.data.reason,
      aiSummary: parsed.data.summary,
    },
  });
}
