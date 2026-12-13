
import { Queue } from "bullmq";
import { requireRedisConnection } from "../../../config/redis.js";

export interface EnrichmentJobData {
  taskId: string;
  businessId: string;
  jobId: string;
}

export const enrichmentQueue = new Queue<EnrichmentJobData>(
  "leadforge-business-enrichment",
  {
    connection: requireRedisConnection(),
    defaultJobOptions: {
      attempts: 3,
      backoff: {
        type: "exponential",
        delay: 5000,
      },
      removeOnComplete: {
        count: 1000,
      },
      removeOnFail: {
        count: 5000,
      },
    },
  }
);

export async function addEnrichmentJob(
  data: EnrichmentJobData
): Promise<void> {
  await enrichmentQueue.add("enrich-business", data, {
    jobId: data.taskId,
  });
}
