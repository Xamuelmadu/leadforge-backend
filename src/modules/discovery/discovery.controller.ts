
import type {
  Request,
  Response,
  NextFunction,
} from "express";

import {
  discoveryRequestSchema,
} from "./discovery.schemas.js";

import {
  discoverBusinesses,
  getDiscoveryJobResults,
} from "./discovery.service.js";

export async function createDiscovery(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const validation =
      discoveryRequestSchema.safeParse(req.body);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid discovery request.",
        errors: validation.error.flatten(),
      });

      return;
    }

    const result = await discoverBusinesses(
      validation.data
    );

    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
}

export async function getDiscoveryResults(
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
        message: "A valid discovery job ID is required.",
      });

      return;
    }

    const result = await getDiscoveryJobResults(jobId);

    if (!result) {
      res.status(404).json({
        success: false,
        message: "Discovery job not found.",
      });

      return;
    }

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}
