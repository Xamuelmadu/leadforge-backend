import { Router } from "express";

import {
  addCallingLeadsController,
  listCallingLeadsController,
  updateCallingLeadController,
  deleteCallingLeadController,
} from "./calling.controller.js";

const router = Router();

router.post("/", addCallingLeadsController);
router.get("/", listCallingLeadsController);
router.patch("/:id", updateCallingLeadController);
router.delete("/:id", deleteCallingLeadController);

export default router;