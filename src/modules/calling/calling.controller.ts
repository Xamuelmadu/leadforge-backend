import type { Request, Response } from "express";

import {
  addBusinessesToCalling,
  listCallingLeads,
  updateCallingLead,
  deleteCallingLead,
  isValidCallingStatus,
} from "./calling.service.js";

export async function addCallingLeadsController(
  req: Request,
  res: Response
) {
  const { businessIds } = req.body;

  if (
    !Array.isArray(businessIds) ||
    businessIds.length === 0 ||
    !businessIds.every((id) => typeof id === "string")
  ) {
    return res.status(400).json({
      success: false,
      message: "Provide an array of business IDs.",
    });
  }

  try {
    const result = await addBusinessesToCalling(businessIds);

    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error("Adding calling leads failed:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to add businesses to calling list.",
    });
  }
}

export async function listCallingLeadsController(
  req: Request,
  res: Response
) {
  const status = req.query.status as string | undefined;

  if (status && !isValidCallingStatus(status)) {
    return res.status(400).json({
      success: false,
      message: "Invalid calling status.",
    });
  }

  try {
    const leads = await listCallingLeads(
      status as
        | "UNCALLED"
        | "CALLED"
        | "FOLLOW_UP"
        | "SIGNED"
        | "APPROVED"
        | undefined
    );

    return res.json({
      success: true,
      count: leads.length,
      leads,
    });
  } catch (error) {
    console.error("Calling list retrieval failed:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve calling list.",
    });
  }
}

export async function updateCallingLeadController(
  req: Request,
  res: Response
) {
  const { status, notes, followUpAt } = req.body;

  if (
    status !== undefined &&
    !isValidCallingStatus(status)
  ) {
    return res.status(400).json({
      success: false,
      message: "Invalid calling status.",
    });
  }

  if (
    notes !== undefined &&
    notes !== null &&
    typeof notes !== "string"
  ) {
    return res.status(400).json({
      success: false,
      message: "Notes must be text.",
    });
  }

  let parsedFollowUp: Date | null | undefined;

  if (followUpAt !== undefined) {
    if (followUpAt === null || followUpAt === "") {
      parsedFollowUp = null;
    } else {
      parsedFollowUp = new Date(followUpAt);

      if (Number.isNaN(parsedFollowUp.getTime())) {
        return res.status(400).json({
          success: false,
          message: "Invalid follow-up date.",
        });
      }
    }
  }

  try {
    const lead = await updateCallingLead(req.params.id as string, {
      status,
      notes,
      followUpAt: parsedFollowUp,
    });

    return res.json({
      success: true,
      message: "Calling record updated.",
      lead,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unable to update calling record.";

    return res.status(message === "Calling record not found." ? 404 : 400).json({
      success: false,
      message,
    });
  }
}

export async function deleteCallingLeadController(
  req: Request,
  res: Response
) {
  try {
    await deleteCallingLead(req.params.id as string);

    return res.json({
      success: true,
      message: "Calling record removed.",
    });
  } catch (error) {
    return res.status(404).json({
      success: false,
      message: "Calling record not found.",
    });
  }
}