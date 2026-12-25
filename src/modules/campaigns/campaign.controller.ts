
import type { Request, Response } from "express";

import {
  createCampaignSchema,
  addCampaignRecipientsSchema,
  updateCampaignDraftSchema,
  addManualCampaignEmailsSchema,
} from "./campaign.schemas.js";

import {
  createCampaign,
  addSelectedCampaignRecipients,
  listCampaigns,
  getCampaignById,
  updateCampaignDraft,
  approveCampaignRecipient,
  addManualCampaignEmails,
} from "./campaign.service.js";

import { sendApprovedCampaignEmail } from "./campaign.email.service.js";
import { generateCampaignDrafts } from "./campaign.ai.service.js";
import { unsubscribeCampaignRecipient } from "./campaign.unsubscribe.service.js";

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

export async function addCampaignRecipientsController(
  req: Request,
  res: Response
) {
  const parsed = addCampaignRecipientsSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid selected businesses.",
      errors: parsed.error.flatten(),
    });
  }

  try {
    const result = await addSelectedCampaignRecipients(
      req.params.id as string,
      parsed.data
    );

    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error("Adding campaign recipients failed:", error);

    const message =
      error instanceof Error
        ? error.message
        : "Unable to add selected prospects to campaign.";

    const status = message === "Campaign not found." ? 404 : 400;

    return res.status(status).json({
      success: false,
      message,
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

export async function sendCampaignRecipientController(
  req: Request,
  res: Response
) {
  try {
    const result = await sendApprovedCampaignEmail(
      req.params.id as string,
      req.params.recipientId as string
    );

    return res.json({
      success: true,
      message: "Campaign email sent successfully.",
      result,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to send campaign email.",
    });
  }
}

export async function unsubscribeCampaignRecipientController(
  req: Request,
  res: Response
) {
  try {
    const result = await unsubscribeCampaignRecipient(
      req.params.token as string
    );

    return res.status(200).json(result);
  } catch (error) {
    return res.status(400).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to process unsubscribe request.",
    });
  }
}

export function unsubscribeConfirmationController(
  req: Request,
  res: Response
) {
  const token = req.params.token as string;

  if (!/^[a-f0-9]{64}$/.test(token)) {
    return res.status(400).send("Invalid unsubscribe link.");
  }

  const action = `/api/campaigns/unsubscribe/${token}`;

  return res.status(200).type("html").send(`
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Unsubscribe</title>
      </head>
      <body style="font-family:Arial,sans-serif;max-width:520px;margin:80px auto;padding:20px;line-height:1.6">
        <h2>Unsubscribe from emails</h2>
        <p>Confirm that you no longer wish to receive campaign emails from us.</p>
        <form method="POST" action="${action}">
          <button type="submit" style="padding:12px 20px;cursor:pointer">
            Confirm unsubscribe
          </button>
        </form>
      </body>
    </html>
  `);
}

export async function addManualCampaignEmailsController(
  req: Request,
  res: Response
) {
  const parsed = addManualCampaignEmailsSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid email selection.",
      errors: parsed.error.flatten(),
    });
  }

  try {
    const result = await addManualCampaignEmails(
      req.params.id as string,
      parsed.data.emailIds
    );

    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unable to add manual emails.";

    return res.status(message === "Campaign not found." ? 404 : 400).json({
      success: false,
      message,
    });
  }
}