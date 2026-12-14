
import { Router } from "express";

import {
  runBusinessAnalysis,
  listBusinessAnalyses,
} from "./ai.controller.js";

const router = Router();

router.post("/analyze", runBusinessAnalysis);

router.get("/analyses", listBusinessAnalyses);

export default router;
