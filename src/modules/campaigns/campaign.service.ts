import { prisma } from "../../config/prisma.js";
import type { CreateCampaignInput } from "./campaign.schemas.js";

const SERVICE_FIT_KEYS = {
  BUSINESS_OS: "Business OS",
  AI_AUTOMATION: "AI Automation",
  WEBSITE_DEVELOPMENT: "Website Development",
  DIGITAL_MARKETING: "Digital Marketing",
} as const;

export async function createCampaign(
  input: CreateCampaignInput
) {
  return prisma.$transaction(async (tx) => {
    const analyses = await tx.leadAnalysis.findMany({
      where: {
        campaignEligible: true,
        status: "COMPLETED",
        commercialRelevanceScore: {
          gte: input.minLeadScore,
        },
        ...(input.targetSegment
          ? { audienceSegment: input.targetSegment }
          : {}),
      },
      include: {
        business: {
          include: {
            emails: {
              where: {
                isPublicContact: true,
              },
              orderBy: [
                { isPrimary: "desc" },
                { createdAt: "asc" },
              ],
            },
          },
        },
      },
      orderBy: {
        commercialRelevanceScore: "desc",
      },
    });

    const suppressedEmails = await tx.emailSuppression.findMany({
      select: {
        email: true,
      },
    });

    const suppressedSet = new Set(
      suppressedEmails.map((item) => item.email.toLowerCase())
    );

    const fitKey = SERVICE_FIT_KEYS[input.service];

    const recipients = analyses.flatMap((analysis) => {
      const breakdown = analysis.serviceFitBreakdown as
        | Record<string, unknown>
        | null;

      const serviceFit = Number(breakdown?.[fitKey] ?? 0);

      if (serviceFit < 65) {
        return [];
      }

      const business = analysis.business;

      // One contact per business per campaign.
      const email = business.emails.find(
        (item) =>
          !suppressedSet.has(item.email.toLowerCase())
      );

      if (!email) {
        return [];
      }

      return [
        {
          businessId: business.id,
          emailId: email.id,
          emailAddress: email.email,
          businessName: business.name,
          website: business.website,
          outreachAngle: analysis.outreachAngle,
          metadata: {
            commercialRelevanceScore:
              analysis.commercialRelevanceScore,
            serviceFitScore: serviceFit,
            audienceSegment: analysis.audienceSegment,
            confidence: analysis.confidence,
          },
        },
      ];
    });

    const campaign = await tx.campaign.create({
      data: {
        name: input.name,
        description: input.description,
        service: input.service,
        targetSegment: input.targetSegment,
        minLeadScore: input.minLeadScore,
        status: recipients.length > 0 ? "READY" : "DRAFT",
        totalRecipients: recipients.length,
      },
    });

    if (recipients.length > 0) {
      await tx.campaignRecipient.createMany({
        data: recipients.map((recipient) => ({
          campaignId: campaign.id,
          ...recipient,
        })),
      });
    }

    return {
      campaign,
      selectedRecipients: recipients.length,
      message:
        recipients.length > 0
          ? "Campaign created and qualified prospects selected."
          : "Campaign created, but no matching prospects were found.",
    };
  });
}

export async function listCampaigns() {
  return prisma.campaign.findMany({
    orderBy: {
      createdAt: "desc",
    },
    include: {
      _count: {
        select: {
          recipients: true,
        },
      },
    },
  });
}

export async function getCampaignById(id: string) {
  return prisma.campaign.findUnique({
    where: { id },
    include: {
      recipients: {
        orderBy: {
          createdAt: "desc",
        },
      },
    },
  });
}

export async function updateCampaignDraft(
  campaignId: string,
  recipientId: string,
  input: {
    subject: string;
    bodyText: string;
  }
) {
  const recipient = await prisma.campaignRecipient.findFirst({
    where: {
      id: recipientId,
      campaignId,
    },
  });

  if (!recipient) {
    throw new Error("Campaign recipient not found.");
  }

  if (recipient.status !== "DRAFTED") {
    throw new Error("Only drafted emails can be edited.");
  }

  return prisma.campaignRecipient.update({
    where: { id: recipientId },
    data: {
      subject: input.subject.trim(),
      bodyText: input.bodyText.trim(),
      bodyHtml: null,
    },
  });
}

export async function approveCampaignRecipient(
  campaignId: string,
  recipientId: string
) {
  return prisma.$transaction(async (tx) => {
    const recipient = await tx.campaignRecipient.findFirst({
      where: {
        id: recipientId,
        campaignId,
      },
      include: {
        email: true,
      },
    });

    if (!recipient) {
      throw new Error("Campaign recipient not found.");
    }

    if (recipient.status !== "DRAFTED") {
      throw new Error("Only drafted emails can be approved.");
    }

    if (!recipient.subject?.trim() || !recipient.bodyText?.trim()) {
      throw new Error("Email subject and body are required.");
    }

    if (!recipient.email || !recipient.email.isPublicContact) {
      throw new Error("Recipient does not have a valid public contact record.");
    }

    const suppressed = await tx.emailSuppression.findUnique({
      where: {
        email: recipient.emailAddress.toLowerCase(),
      },
    });

    if (suppressed) {
      throw new Error("This email address is on the suppression list.");
    }

    return tx.campaignRecipient.update({
      where: { id: recipientId },
      data: {
        status: "APPROVED",
        approvedAt: new Date(),
        approvedBy: "manual",
      },
    });
  });
}