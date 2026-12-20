
import { prisma } from "../../config/prisma.js";
import { classifyCampaignReply } from "./campaign.reply.ai.service.js";

const replyClassifications = [
  "INTERESTED",
  "NOT_INTERESTED",
  "REQUEST_INFORMATION",
  "MEETING_REQUEST",
  "REFERRAL",
  "OUT_OF_OFFICE",
  "UNSUBSCRIBE",
  "OTHER",
] as const;

export type CampaignReplyClassification =
  (typeof replyClassifications)[number];

interface ListRepliesOptions {
  page?: number;
  limit?: number;
  classification?: CampaignReplyClassification;
  campaignId?: string;
}

export async function listCampaignReplies(
  options: ListRepliesOptions = {}
) {
  const page = Math.max(1, options.page ?? 1);
  const limit = Math.min(100, Math.max(1, options.limit ?? 20));
  const skip = (page - 1) * limit;

  const where = {
    ...(options.classification
      ? { classification: options.classification }
      : {}),
    ...(options.campaignId
      ? {
          campaignRecipient: {
            campaignId: options.campaignId,
          },
        }
      : {}),
  };

  const [replies, total] = await prisma.$transaction([
    prisma.campaignReply.findMany({
      where,
      include: {
        campaignRecipient: {
          include: {
            campaign: {
              select: {
                id: true,
                name: true,
                service: true,
              },
            },
          },
        },
      },
      orderBy: {
        receivedAt: "desc",
      },
      skip,
      take: limit,
    }),
    prisma.campaignReply.count({ where }),
  ]);

  return {
    replies,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getCampaignReplyById(replyId: string) {
  return prisma.campaignReply.findUnique({
    where: { id: replyId },
    include: {
      campaignRecipient: {
        include: {
          campaign: true,
          business: true,
        },
      },
    },
  });
}

export async function reclassifyCampaignReply(replyId: string) {
  const reply = await prisma.campaignReply.findUnique({
    where: { id: replyId },
    select: { id: true },
  });

  if (!reply) {
    throw new Error("Campaign reply not found.");
  }

  return classifyCampaignReply(replyId);
}

export async function manuallyClassifyCampaignReply(
  replyId: string,
  classification: CampaignReplyClassification,
  reason: string
) {
  const reply = await prisma.campaignReply.findUnique({
    where: { id: replyId },
    select: { id: true },
  });

  if (!reply) {
    throw new Error("Campaign reply not found.");
  }

  return prisma.campaignReply.update({
    where: { id: replyId },
    data: {
      classification,
      classificationConfidence: 1,
      classificationReason: reason,
    },
  });
}
