
import { Worker, type Job } from "bullmq";
import { requireRedisConnection } from "../../../config/redis.js";
import { prisma } from "../../../config/prisma.js";
import { enrichBusiness } from "../services/enrichment.service.js";
import type { EnrichmentJobData } from "../queue/enrichment.queue.js";

export function startEnrichmentWorker(): Worker<EnrichmentJobData> {
  const worker = new Worker<EnrichmentJobData>(
    "leadforge-business-enrichment",
    async (job: Job<EnrichmentJobData>) => {
      const { taskId, businessId, jobId } = job.data;

      await prisma.scrapeTask.update({
        where: { id: taskId },
        data: {
          status: "PROCESSING",
          attempts: job.attemptsMade + 1,
          errorMessage: null,
        },
      });

      const result = await enrichBusiness(businessId);

      if (result.status === "FAILED") {
        throw new Error(result.error || "Business enrichment failed.");
      }

      await prisma.scrapeTask.update({
        where: { id: taskId },
        data: {
          status: "COMPLETED",
          emailsFound: result.emailsSaved,
          processedAt: new Date(),
          errorMessage: null,
        },
      });

      await prisma.scrapeJob.update({
        where: { id: jobId },
        data: {
          totalProcessed: { increment: 1 },
          totalEmailsFound: { increment: result.emailsSaved },
        },
      });

      return result;
    },
    {
      connection: requireRedisConnection(),
      concurrency: 3,
    }
  );

  worker.on("completed", (job) => {
    console.log(
      `[Enrichment] Completed business ${job.data.businessId}`
    );
  });

  worker.on("failed", async (job, error) => {
    if (!job) return;

    console.error(
      `[Enrichment] Attempt ${job.attemptsMade} failed for ${job.data.businessId}:`,
      error.message
    );

    const maxAttempts = Number(job.opts.attempts ?? 1);

    if (job.attemptsMade >= maxAttempts) {
      try {
        await prisma.scrapeTask.update({
          where: { id: job.data.taskId },
          data: {
            status: "FAILED",
            errorMessage: error.message,
            processedAt: new Date(),
          },
        });

        await prisma.scrapeJob.update({
          where: { id: job.data.jobId },
          data: {
            totalProcessed: { increment: 1 },
            totalFailed: { increment: 1 },
          },
        });
      } catch (updateError) {
        console.error(
          "[Enrichment] Failed to update task status:",
          updateError
        );
      }
    }
  });

  worker.on("error", (error) => {
    console.error("[Enrichment Worker Error]", error);
  });

  console.log("[Enrichment] Worker started with concurrency 3.");

  return worker;
}
