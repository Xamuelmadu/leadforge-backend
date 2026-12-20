
import type { Request, Response } from "express";

import {
  listCampaignReplies,
  getCampaignReplyById,
  reclassifyCampaignReply,
  manuallyClassifyCampaignReply,
} from "./campaign.reply.service.js";

const allowedClassifications = [
  "INTERESTED",
  "NOT_INTERESTED",
  "REQUEST_INFORMATION",
  "MEETING_REQUEST",
  "REFERRAL",
  "OUT_OF_OFFICE",
  "UNSUBSCRIBE",
  "OTHER",
] as const;

type ReplyClassification =
  (typeof allowedClassifications)[number];

export async function listCampaignRepliesController(
  req: Request,
  res: Response
) {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const classification = req.query.classification;
  const campaignId = req.query.campaignId;

  if (
    !Number.isInteger(page) ||
    page < 1 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    return res.status(400).json({
      success: false,
      message: "Invalid pagination parameters.",
    });
  }

  if (
    classification !== undefined &&
    (
      typeof classification !== "string" ||
      !allowedClassifications.includes(
        classification as ReplyClassification
      )
    )
  ) {
    return res.status(400).json({
      success: false,
      message: "Invalid reply classification.",
      allowedClassifications,
    });
  }

  if (
    campaignId !== undefined &&
    (
      typeof campaignId !== "string" ||
      !campaignId.trim()
    )
  ) {
    return res.status(400).json({
      success: false,
      message: "Invalid campaign ID.",
    });
  }

  try {
    const result = await listCampaignReplies({
      page,
      limit,
      classification: classification as
        | ReplyClassification
        | undefined,
      campaignId: campaignId as string | undefined,
    });

    return res.json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error("Campaign replies listing failed:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve campaign replies.",
    });
  }
}

export async function getCampaignReplyController(
  req: Request,
  res: Response
) {
  try {
    const reply = await getCampaignReplyById(
      req.params.replyId as string
    );

    if (!reply) {
      return res.status(404).json({
        success: false,
        message: "Campaign reply not found.",
      });
    }

    return res.json({
      success: true,
      reply,
    });
  } catch (error) {
    console.error("Campaign reply retrieval failed:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve campaign reply.",
    });
  }
}

export async function reclassifyCampaignReplyController(
  req: Request,
  res: Response
) {
  try {
    const reply = await reclassifyCampaignReply(
      req.params.replyId as string
    );

    return res.json({
      success: true,
      message: "Reply reclassified successfully.",
      reply,
    });
  } catch (error) {
    console.error("Campaign reply reclassification failed:", error);

    return res.status(400).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to reclassify campaign reply.",
    });
  }
}

export async function manuallyClassifyCampaignReplyController(
  req: Request,
  res: Response
) {
  const { classification, reason } = req.body ?? {};

  if (
    typeof classification !== "string" ||
    !allowedClassifications.includes(
      classification as ReplyClassification
    )
  ) {
    return res.status(400).json({
      success: false,
      message: "Invalid reply classification.",
      allowedClassifications,
    });
  }

  if (
    typeof reason !== "string" ||
    !reason.trim() ||
    reason.trim().length > 500
  ) {
    return res.status(400).json({
      success: false,
      message: "A classification reason is required (maximum 500 characters).",
    });
  }

  try {
    const reply = await manuallyClassifyCampaignReply(
      req.params.replyId as string,
      classification as ReplyClassification,
      reason.trim()
    );

    return res.json({
      success: true,
      message: "Reply classification updated successfully.",
      reply,
    });
  } catch (error) {
    console.error("Manual reply classification failed:", error);

    return res.status(400).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to update reply classification.",
    });
  }
}
