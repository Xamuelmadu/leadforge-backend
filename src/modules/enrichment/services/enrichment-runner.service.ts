
import { prisma } from "../../../config/prisma.js";
import { addEnrichmentJob } from "../queue/enrichment.queue.js";

interface RunEnrichmentOptions {
  businessIds?: string[];
  limit?: number;
  offset?: number;
  forceRefresh?: boolean;
}

export async function runBusinessEnrichment(
  options: RunEnrichmentOptions
) {
  const limit = Math.min(Math.max(options.limit ?? 10, 1), 50);
  const offset = Math.max(options.offset ?? 0, 0);
  const forceRefresh = options.forceRefresh ?? false;

  const activeTasks = await prisma.scrapeTask.findMany({
    where: {
      status: {
        in: ["PENDING", "PROCESSING"],
      },
      businessId: {
        not: null,
      },
    },
    select: {
      businessId: true,
    },
  });

  const activeBusinessIds = new Set(
    activeTasks
      .map((task) => task.businessId)
      .filter((id): id is string => Boolean(id))
  );

  const where = {
    website: { not: null },
    ...(options.businessIds?.length
      ? { id: { in: options.businessIds } }
      : {}),
    ...(!forceRefresh && !options.businessIds?.length
      ? {
          emails: {
            none: {
              isPublicContact: true,
            },
          },
        }
      : {}),
  };

  const candidates = await prisma.business.findMany({
    where,
    orderBy: [
      { leadScore: "desc" },
      { createdAt: "desc" },
    ],
    ...(options.businessIds?.length
      ? {}
      : {
          skip: offset,
          take: limit,
        }),
    select: {
      id: true,
      name: true,
      website: true,
      industry: true,
      country: true,
    },
  });

  const businesses = candidates
    .filter((business) => !activeBusinessIds.has(business.id))
    .slice(0, limit);

  if (businesses.length === 0) {
    return {
      success: true,
      message: "No eligible businesses were found for enrichment.",
      queued: 0,
      skipped: candidates.length,
      businesses: [],
    };
  }

  const job = await prisma.scrapeJob.create({
    data: {
      name: "Standalone Email Enrichment",
      industry: "EMAIL_ENRICHMENT",
      discoveryType: "ENRICHMENT",
      country: "Multiple",
      targetLeads: businesses.length,
      status: "RUNNING",
      startedAt: new Date(),
      totalDiscovered: businesses.length,
    },
  });

  const queuedBusinesses = [];

  try {
    for (const business of businesses) {
      if (!business.website) continue;

      const task = await prisma.scrapeTask.create({
        data: {
          jobId: job.id,
          businessId: business.id,
          targetUrl: business.website,
          status: "PENDING",
        },
      });

      await addEnrichmentJob({
        taskId: task.id,
        businessId: business.id,
        jobId: job.id,
      });

      queuedBusinesses.push({
        id: business.id,
        name: business.name,
        website: business.website,
        taskId: task.id,
      });
    }

    await prisma.scrapeActivity.create({
      data: {
        jobId: job.id,
        level: "INFO",
        message: `${queuedBusinesses.length} businesses queued for standalone email enrichment.`,
        metadata: {
          forceRefresh,
          requestedLimit: limit,
          offset,
          businessIds: options.businessIds ?? [],
        },
      },
    });

    return {
      success: true,
      message: `${queuedBusinesses.length} businesses queued for email enrichment.`,
      jobId: job.id,
      queued: queuedBusinesses.length,
      skipped: candidates.length - queuedBusinesses.length,
      businesses: queuedBusinesses,
    };
  } catch (error) {
    await prisma.scrapeJob.update({
      where: { id: job.id },
      data: {
        status: "FAILED",
        completedAt: new Date(),
      },
    });

    throw error;
  }
}

export async function getEnrichmentJob(jobId: string) {
  const job = await prisma.scrapeJob.findUnique({
    where: { id: jobId },
    include: {
      tasks: {
        orderBy: {
          createdAt: "asc",
        },
        include: {
          business: {
            select: {
              id: true,
              name: true,
              website: true,
              leadScore: true,
              enrichmentStatus: true,
              emails: {
                where: {
                  isPublicContact: true,
                },
                select: {
                  email: true,
                  type: true,
                  verification: true,
                  sourceUrl: true,
                },
              },
              leadAnalysis: {
                select: {
                  campaignEligible: true,
                  campaignEligibilityReason: true,
                  commercialRelevanceScore: true,
                  recommendedServices: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!job) return null;

  const counts = {
    total: job.tasks.length,
    pending: 0,
    processing: 0,
    completed: 0,
    failed: 0,
    skipped: 0,
  };

  for (const task of job.tasks) {
    const status = task.status.toLowerCase() as keyof typeof counts;
    if (status in counts && status !== "total") {
      counts[status]++;
    }
  }

  return {
    success: true,
    job: {
      id: job.id,
      name: job.name,
      status: job.status,
      totalDiscovered: job.totalDiscovered,
      totalProcessed: job.totalProcessed,
      totalEmailsFound: job.totalEmailsFound,
      totalFailed: job.totalFailed,
      startedAt: job.startedAt,
      completedAt: job.completedAt,
      createdAt: job.createdAt,
    },
    progress: counts,
    businesses: job.tasks.map((task) => ({
      taskId: task.id,
      status: task.status,
      attempts: task.attempts,
      emailsFound: task.emailsFound,
      error: task.errorMessage,
      processedAt: task.processedAt,
      business: task.business,
    })),
  };
}
