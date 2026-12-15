
import { Router } from "express";

import {
  startEnrichment,
  getEnrichmentStatus,
} from "./enrichment.controller.js";

const router = Router();

router.post("/run", startEnrichment);
router.get("/jobs/:jobId", getEnrichmentStatus);

export default router;
