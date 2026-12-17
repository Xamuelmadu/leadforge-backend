import { Router } from "express";

import {
  createCampaignController,
  listCampaignsController,
  getCampaignController,
  generateCampaignDraftsController,
} from "./campaign.controller.js";

import {
  updateCampaignDraftController,
  approveCampaignRecipientController,
} from "./campaign.controller.js";

const router = Router();

router.post("/", createCampaignController);
router.get("/", listCampaignsController);
router.get("/:id", getCampaignController);
router.post("/:id/generate-drafts", generateCampaignDraftsController);
router.patch(
  "/:id/recipients/:recipientId/draft",
  updateCampaignDraftController
);

router.post(
  "/:id/recipients/:recipientId/approve",
  approveCampaignRecipientController
);

export default router;