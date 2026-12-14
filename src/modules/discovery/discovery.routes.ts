
import { Router } from "express";

import {
  createDiscovery,
  getDiscoveryResults,
} from "./discovery.controller.js";

const router = Router();

// Start a new discovery.
router.post("/search", createDiscovery);

// Retrieve discovery results and saved email addresses.
router.get("/jobs/:jobId", getDiscoveryResults);

export default router;
