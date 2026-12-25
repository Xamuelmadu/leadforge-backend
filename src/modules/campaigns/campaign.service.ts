
import { prisma } from "../../config/prisma.js";
import type {
  AddCampaignRecipientsInput,
  CreateCampaignInput,
} from "./campaign.schemas.js";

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

/**
 * Adds explicitly selected, AI-qualified businesses
 * to an existing campaign.
 *
 * Adding recipients does not generate drafts or send emails.
 */
export async function addSelectedCampaignRecipients(
  campaignId: string,
  input: AddCampaignRecipientsInput
) {
  return prisma.$transaction(async (tx) => {
    const campaign = await tx.campaign.findUnique({
      where: {
        id: campaignId,
      },
    });

    if (!campaign) {
      throw new Error("Campaign not found.");
    }

    if (
      campaign.status === "COMPLETED" ||
      campaign.status === "CANCELLED"
    ) {
      throw new Error(
        "Recipients cannot be added to a completed or cancelled campaign."
      );
    }

    const businessIds = [...new Set(input.businessIds)];

    const skipped = {
      notEligible: 0,
      serviceFitTooLow: 0,
      missingPublicEmail: 0,
      suppressedEmail: 0,
      alreadyAdded: 0,
    };

    const analyses = await tx.leadAnalysis.findMany({
      where: {
        businessId: {
          in: businessIds,
        },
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
    });

    const analysisByBusinessId = new Map(
      analyses.map((analysis) => [
        analysis.businessId,
        analysis,
      ])
    );

    const existingRecipients =
      await tx.campaignRecipient.findMany({
        where: {
          campaignId,
        },
        select: {
          businessId: true,
          emailAddress: true,
        },
      });

    const existingBusinessIds = new Set(
      existingRecipients.map((recipient) => recipient.businessId)
    );

    const existingEmails = new Set(
      existingRecipients.map((recipient) =>
        recipient.emailAddress.toLowerCase()
      )
    );

    const suppressedEmails = await tx.emailSuppression.findMany({
      select: {
        email: true,
      },
    });

    const suppressedSet = new Set(
      suppressedEmails.map((item) => item.email.toLowerCase())
    );

    const fitKey = SERVICE_FIT_KEYS[campaign.service];

    const recipients: Array<{
      campaignId: string;
      businessId: string;
      emailId: string;
      emailAddress: string;
      businessName: string;
      website: string | null;
      outreachAngle: string | null;
     metadata: {
  commercialRelevanceScore: number;
  serviceFitScore: number;
  audienceSegment: string | null;
  confidence: number | null;
};
    }> = [];

    for (const businessId of businessIds) {
      const analysis = analysisByBusinessId.get(businessId);

      if (
        !analysis ||
        !analysis.campaignEligible ||
        analysis.status !== "COMPLETED" ||
        analysis.commercialRelevanceScore < campaign.minLeadScore ||
        (campaign.targetSegment &&
          analysis.audienceSegment !== campaign.targetSegment)
      ) {
        skipped.notEligible++;
        continue;
      }

      if (existingBusinessIds.has(businessId)) {
        skipped.alreadyAdded++;
        continue;
      }

      const breakdown = analysis.serviceFitBreakdown as
        | Record<string, unknown>
        | null;

      const serviceFit = Number(breakdown?.[fitKey] ?? 0);

      if (!Number.isFinite(serviceFit) || serviceFit < 65) {
        skipped.serviceFitTooLow++;
        continue;
      }

      const publicEmails = analysis.business.emails;

      if (publicEmails.length === 0) {
        skipped.missingPublicEmail++;
        continue;
      }

      const email = publicEmails.find((item) => {
        const normalizedEmail = item.email.toLowerCase();

        return (
          !suppressedSet.has(normalizedEmail) &&
          !existingEmails.has(normalizedEmail)
        );
      });

      if (!email) {
        const hasUnsuppressedEmail = publicEmails.some(
          (item) =>
            !suppressedSet.has(item.email.toLowerCase())
        );

        if (!hasUnsuppressedEmail) {
          skipped.suppressedEmail++;
        } else {
          skipped.alreadyAdded++;
        }

        continue;
      }

      recipients.push({
        campaignId,
        businessId: analysis.business.id,
        emailId: email.id,
        emailAddress: email.email,
        businessName: analysis.business.name,
        website: analysis.business.website,
        outreachAngle: analysis.outreachAngle,
        metadata: {
          commercialRelevanceScore:
            analysis.commercialRelevanceScore,
          serviceFitScore: serviceFit,
          audienceSegment: analysis.audienceSegment,
          confidence: analysis.confidence,
        },
      });

      // Prevent duplicate selection within this same request.
      existingBusinessIds.add(businessId);
      existingEmails.add(email.email.toLowerCase());
    }

    const result =
      recipients.length > 0
        ? await tx.campaignRecipient.createMany({
            data: recipients,
            skipDuplicates: true,
          })
        : { count: 0 };

    if (result.count > 0) {
      await tx.campaign.update({
        where: {
          id: campaignId,
        },
        data: {
          totalRecipients: {
            increment: result.count,
          },
          ...(campaign.status === "DRAFT"
            ? { status: "READY" }
            : {}),
        },
      });
    }

    const totalSkipped = Object.values(skipped).reduce(
      (total, count) => total + count,
      0
    );

    return {
      campaignId,
      requestedBusinesses: businessIds.length,
      addedRecipients: result.count,
      skippedRecipients: totalSkipped,
      skipped,
      message:
        result.count > 0
          ? `${result.count} prospect(s) added to the campaign. No emails were sent.`
          : "No new prospects were added. Check the skipped counts for details.",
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
      throw new Error(
        "Recipient does not have a valid public contact record."
      );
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

export async function addManualCampaignEmails(
  campaignId: string,
  emailIds: string[]
) {
  return prisma.$transaction(async (tx) => {
    const campaign = await tx.campaign.findUnique({
      where: { id: campaignId },
    });

    if (!campaign) {
      throw new Error("Campaign not found.");
    }

    if (campaign.tier !== "LOW") {
      throw new Error("Manual email assignment is only allowed for LOW-tier campaigns.");
    }

    if (
      campaign.status === "COMPLETED" ||
      campaign.status === "CANCELLED"
    ) {
      throw new Error("Cannot add recipients to a completed or cancelled campaign.");
    }

    const uniqueIds = [...new Set(emailIds)];

    const emails = await tx.businessEmail.findMany({
      where: {
        id: { in: uniqueIds },
        isPublicContact: true,
      },
      include: {
        business: true,
      },
    });

    const suppressed = await tx.emailSuppression.findMany({
      select: { email: true },
    });

    const suppressedSet = new Set(
      suppressed.map((item) => item.email.trim().toLowerCase())
    );

    const existing = await tx.campaignRecipient.findMany({
      where: { campaignId },
      select: { emailAddress: true },
    });

    const existingSet = new Set(
      existing.map((item) => item.emailAddress.trim().toLowerCase())
    );

    const skipped = {
      notFoundOrNotPublic: 0,
      invalidEmail: 0,
      suppressed: 0,
      alreadyAdded: 0,
    };

    const recipients = [];

    for (const email of emails) {
      const normalizedEmail = email.email.trim().toLowerCase();

      if (
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
      ) {
        skipped.invalidEmail++;
        continue;
      }

      if (suppressedSet.has(normalizedEmail)) {
        skipped.suppressed++;
        continue;
      }

      if (existingSet.has(normalizedEmail)) {
        skipped.alreadyAdded++;
        continue;
      }

      recipients.push({
        campaignId,
        businessId: email.businessId,
        emailId: email.id,
        emailAddress: normalizedEmail,
        businessName: email.business.name,
        website: email.business.website,
        assignmentSource: "MANUAL" as const,
        metadata: {
          assignmentMethod: "MANUAL",
          tier: "LOW",
        },
      });

      existingSet.add(normalizedEmail);
    }

    const result = recipients.length
      ? await tx.campaignRecipient.createMany({
          data: recipients,
          skipDuplicates: true,
        })
      : { count: 0 };

    if (result.count > 0) {
      await tx.campaign.update({
        where: { id: campaignId },
        data: {
          totalRecipients: { increment: result.count },
          ...(campaign.status === "DRAFT" ? { status: "READY" } : {}),
        },
      });
    }

    skipped.notFoundOrNotPublic =
      uniqueIds.length - emails.length;

    return {
      campaignId,
      requestedEmails: uniqueIds.length,
      addedRecipients: result.count,
      skipped,
      message: `${result.count} existing public business email(s) added. No emails were sent.`,
    };
  });
}