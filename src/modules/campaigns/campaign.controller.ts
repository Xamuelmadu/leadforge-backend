import type { Request, Response } from "express";

import { createCampaignSchema } from "./campaign.schemas.js";
import {
  createCampaign,
  listCampaigns,
  getCampaignById,
} from "./campaign.service.js";

import {
  updateCampaignDraftSchema,
} from "./campaign.schemas.js";

import {
  updateCampaignDraft,
  approveCampaignRecipient,
} from "./campaign.service.js";

import { generateCampaignDrafts } from "./campaign.ai.service.js";

export async function createCampaignController(
  req: Request,
  res: Response
) {
  const parsed = createCampaignSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid campaign information.",
      errors: parsed.error.flatten(),
    });
  }

  try {
    const result = await createCampaign(parsed.data);

    return res.status(201).json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error("Campaign creation failed:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to create campaign.",
    });
  }
}

export async function listCampaignsController(
  _req: Request,
  res: Response
) {
  try {
    const campaigns = await listCampaigns();

    return res.json({
      success: true,
      count: campaigns.length,
      campaigns,
    });
  } catch (error) {
    console.error("Campaign listing failed:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve campaigns.",
    });
  }
}

export async function getCampaignController(
  req: Request,
  res: Response
) {
  try {
    const campaign = await getCampaignById(req.params.id as string);

    if (!campaign) {
      return res.status(404).json({
        success: false,
        message: "Campaign not found.",
      });
    }

    return res.json({
      success: true,
      campaign,
    });
  } catch (error) {
    console.error("Campaign retrieval failed:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve campaign.",
    });
  }
}

export async function generateCampaignDraftsController(
  req: Request,
  res: Response
) {
  try {
    const result = await generateCampaignDrafts(
      req.params.id as string
    );

    return res.json({
      success: true,
      message: "Campaign email draft generation completed.",
      ...result,
    });
  } catch (error) {
    console.error("Campaign draft generation failed:", error);

    return res.status(400).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to generate campaign drafts.",
    });
  }
}

export async function updateCampaignDraftController(
  req: Request,
  res: Response
) {
  const parsed = updateCampaignDraftSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid email draft.",
      errors: parsed.error.flatten(),
    });
  }

  try {
    const recipient = await updateCampaignDraft(
      req.params.id as string,
      req.params.recipientId as string,
      parsed.data
    );

    return res.json({
      success: true,
      message: "Email draft updated successfully.",
      recipient,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to update email draft.",
    });
  }
}

export async function approveCampaignRecipientController(
  req: Request,
  res: Response
) {
  try {
    const recipient = await approveCampaignRecipient(
      req.params.id as string,
      req.params.recipientId as string
    );

    return res.json({
      success: true,
      message: "Email approved successfully.",
      recipient,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to approve email.",
    });
  }
}