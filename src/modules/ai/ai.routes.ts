import { Router } from "express";

import {
  runBusinessAnalysis,
  runDiscoveryJobAnalysis,
  listBusinessAnalyses,
} from "./ai.controller.js";

const router = Router();

router.post("/analyze", runBusinessAnalysis);

router.post(
  "/discovery/:jobId/analyze",
  runDiscoveryJobAnalysis
);

router.get("/analyses", listBusinessAnalyses);

export default router;