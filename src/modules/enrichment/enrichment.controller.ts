
import type {
  Request,
  Response,
  NextFunction,
} from "express";

import {
  runBusinessEnrichment,
  getEnrichmentJob,
} from "./services/enrichment-runner.service.js";

export async function startEnrichment(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const {
      businessIds,
      limit,
      offset,
      forceRefresh,
    } = req.body ?? {};

    if (
      businessIds !== undefined &&
      (!Array.isArray(businessIds) ||
        businessIds.length === 0 ||
        businessIds.length > 100 ||
        businessIds.some(
          (id: unknown) =>
            typeof id !== "string" || !id.trim()
        ))
    ) {
      res.status(400).json({
        success: false,
        message: "businessIds must be a non-empty array of up to 100 business IDs.",
      });
      return;
    }

    if (
      limit !== undefined &&
      (!Number.isInteger(limit) || limit < 1 || limit > 50)
    ) {
      res.status(400).json({
        success: false,
        message: "limit must be an integer between 1 and 50.",
      });
      return;
    }

    if (
      offset !== undefined &&
      (!Number.isInteger(offset) || offset < 0)
    ) {
      res.status(400).json({
        success: false,
        message: "offset must be a non-negative integer.",
      });
      return;
    }

    if (
      forceRefresh !== undefined &&
      typeof forceRefresh !== "boolean"
    ) {
      res.status(400).json({
        success: false,
        message: "forceRefresh must be a boolean.",
      });
      return;
    }

    const result = await runBusinessEnrichment({
      businessIds,
      limit,
      offset,
      forceRefresh,
    });

    res.status(202).json(result);
  } catch (error) {
    next(error);
  }
}

export async function getEnrichmentStatus(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const jobIdParam = req.params.jobId;
    const jobId = Array.isArray(jobIdParam)
      ? jobIdParam[0]
      : jobIdParam;

    if (!jobId) {
      res.status(400).json({
        success: false,
        message: "A valid enrichment job ID is required.",
      });
      return;
    }

    const result = await getEnrichmentJob(jobId);

    if (!result) {
      res.status(404).json({
        success: false,
        message: "Enrichment job not found.",
      });
      return;
    }

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}
