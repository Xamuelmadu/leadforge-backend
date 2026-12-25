
import { Router } from "express";

import {
  createCampaignController,
  addCampaignRecipientsController,
  listCampaignsController,
  getCampaignController,
  generateCampaignDraftsController,
  unsubscribeCampaignRecipientController,
  unsubscribeConfirmationController,
  updateCampaignDraftController,
  approveCampaignRecipientController,
  sendCampaignRecipientController,
  addManualCampaignEmailsController,
} from "./campaign.controller.js";

import {
  listCampaignRepliesController,
  getCampaignReplyController,
  reclassifyCampaignReplyController,
  manuallyClassifyCampaignReplyController,
} from "./campaign.reply.controller.js";

const router = Router();

// Campaign management
router.post("/", createCampaignController);
router.get("/", listCampaignsController);

// Reply management — register before /:id
router.get("/replies", listCampaignRepliesController);
router.get("/replies/:replyId", getCampaignReplyController);

router.post(
  "/replies/:replyId/reclassify",
  reclassifyCampaignReplyController
);

router.patch(
  "/replies/:replyId/classification",
  manuallyClassifyCampaignReplyController
);

// Campaign unsubscribe
router.post(
  "/unsubscribe/:token",
  unsubscribeCampaignRecipientController
);

router.get(
  "/unsubscribe/:token",
  unsubscribeConfirmationController
);

// Individual campaign management
router.get("/:id", getCampaignController);

// Add selected prospects to an existing campaign
router.post(
  "/:id/recipients",
  addCampaignRecipientsController
);

router.post(
  "/:id/generate-drafts",
  generateCampaignDraftsController
);

router.patch(
  "/:id/recipients/:recipientId/draft",
  updateCampaignDraftController
);

router.post(
  "/:id/recipients/:recipientId/approve",
  approveCampaignRecipientController
);

router.post(
  "/:id/recipients/:recipientId/send",
  sendCampaignRecipientController
);

router.post(
  "/:id/manual-emails",
  addManualCampaignEmailsController
);

export default router;
