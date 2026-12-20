import type { Request, Response, NextFunction } from "express";
import { analyzeBusinessesSchema } from "./ai.schemas.js";
import {
  analyzeBusinesses,
  analyzeDiscoveryJob,
  getBusinessAnalyses,
} from "./ai.service.js";

export async function runBusinessAnalysis(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const validation = analyzeBusinessesSchema.safeParse(
      req.body ?? {}
    );

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid AI analysis request.",
        errors: validation.error.flatten(),
      });
      return;
    }

    const result = await analyzeBusinesses(
      validation.data.limit,
      validation.data.forceRefresh,
      validation.data.offset
    );

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

export async function runDiscoveryJobAnalysis(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const jobId = req.params.jobId;

    if (typeof jobId !== "string" || !jobId.trim()) {
      res.status(400).json({
        success: false,
        message: "A valid discovery job ID is required.",
      });
      return;
    }

    const validation = analyzeBusinessesSchema.safeParse(
      req.body ?? {}
    );

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid discovery analysis request.",
        errors: validation.error.flatten(),
      });
      return;
    }

    const result = await analyzeDiscoveryJob(
      jobId,
      validation.data.limit,
      validation.data.forceRefresh,
      validation.data.offset
    );

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

export async function listBusinessAnalyses(
  _req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const results = await getBusinessAnalyses();

    res.status(200).json({
      success: true,
      total: results.length,
      results,
    });
  } catch (error) {
    next(error);
  }
}