
import { Router } from "express";

import {
  createDiscovery,
} from "./discovery.controller.js";

const router = Router();

router.post("/search", createDiscovery);

export default router;
