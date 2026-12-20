
import { env } from "../../config/env.js";
import { prisma } from "../../config/prisma.js";

import { GooglePlacesProvider } from "./providers/google-places.provider.js";
import { OpenStreetMapProvider } from "./providers/search.provider.js";
import { TavilyProvider } from "./providers/tavily.provider.js";

import type { DiscoveryRequest } from "./discovery.schemas.js";
import type { DiscoveredBusiness } from "./discovery.provider.js";

import { getDiscoveryMapping } from "./taxonomy/discovery-mappings.js";
import { addEnrichmentJob } from "../enrichment/queue/enrichment.queue.js";

const googlePlacesProvider = new GooglePlacesProvider();
const openStreetMapProvider = new OpenStreetMapProvider();
const tavilyProvider = new TavilyProvider();

/**
 * PHYSICAL BUSINESS DISCOVERY
 *
 * Google Places is the primary provider.
 * OpenStreetMap is the fallback.
 * Tavily is deliberately excluded from this pipeline.
 */
const physicalDiscoveryProvider = {
  name: "Google Places with OpenStreetMap fallback",

  async search(
    request: DiscoveryRequest
  ): Promise<DiscoveredBusiness[]> {
    if (!env.GOOGLE_PLACES_API_KEY) {
      console.warn(
        "[Physical Discovery] Google Places API key is missing. Using OpenStreetMap."
      );

      return openStreetMapProvider.search(request);
    }

    try {
      const results = await googlePlacesProvider.search(request);

      if (results.length > 0) {
        return results;
      }

      console.warn(
        "[Physical Discovery] Google Places returned no results. Falling back to OpenStreetMap."
      );
    } catch (error) {
      console.error(
        "[Physical Discovery] Google Places failed. Falling back to OpenStreetMap.",
        error
      );
    }

    return openStreetMapProvider.search(request);
  },
};

/**
 * Normalize a website into its root domain.
 */
function normalizeDomain(
  website?: string
): string | undefined {
  if (!website) return undefined;

  try {
    const normalized = website.startsWith("http")
      ? website
      : `https://${website}`;

    return new URL(normalized).hostname
      .replace(/^www\./, "")
      .toLowerCase();
  } catch {
    return undefined;
  }
}

/**
 * Deduplicate discovery results.
 *
 * Website domain is the preferred identity.
 * Businesses without websites are matched by name and location.
 */
function deduplicateBusinesses(
  businesses: DiscoveredBusiness[]
): DiscoveredBusiness[] {
  const unique = new Map<string, DiscoveredBusiness>();

  for (const business of businesses) {
    const domain =
      business.websiteDomain ??
      normalizeDomain(business.website);

    const normalizedName = business.name
      .trim()
      .toLowerCase();

    const identity = domain
      ? `domain:${domain}`
      : `name:${normalizedName}:${business.city ?? ""}:${business.state ?? ""}:${business.country ?? ""}`;

    const existing = unique.get(identity);

    if (!existing) {
      unique.set(identity, {
        ...business,
        websiteDomain: domain,
      });

      continue;
    }

    unique.set(identity, {
      ...existing,
      website: existing.website ?? business.website,
      websiteDomain: existing.websiteDomain ?? domain,
      phone: existing.phone ?? business.phone,
      address: existing.address ?? business.address,
      city: existing.city ?? business.city,
      state: existing.state ?? business.state,
      country: existing.country ?? business.country,
    });
  }

  return [...unique.values()];
}

/**
 * Select exactly one discovery pipeline.
 *
 * PHYSICAL:
 * Google Places -> OpenStreetMap fallback
 *
 * ONLINE:
 * Tavily web discovery
 *
 * These pipelines never run together.
 */
async function discoverFromAvailableSources(
  request: DiscoveryRequest
): Promise<DiscoveredBusiness[]> {
  const mapping = getDiscoveryMapping(request.industry);

  if (!mapping) {
    throw new Error(
      `Industry "${request.industry}" is not registered in the LeadForge industry taxonomy.`
    );
  }

  let results: DiscoveredBusiness[];

  if (request.discoveryType === "PHYSICAL") {
    if (mapping.osmTags.length === 0) {
      throw new Error(
        `"${request.industry}" does not currently support physical business discovery.`
      );
    }

    console.log(
      `[Physical Discovery] Starting ${request.industry} search.`
    );

    results = await physicalDiscoveryProvider.search(request);
  } else if (request.discoveryType === "ONLINE") {
    if (mapping.webKeywords.length === 0) {
      throw new Error(
        `"${request.industry}" does not currently support online business discovery.`
      );
    }

    if (!env.TAVILY_API_KEY) {
      throw new Error(
        "TAVILY_API_KEY is not configured. Online discovery is unavailable."
      );
    }

    console.log(
      `[Online Discovery] Starting ${request.industry} search using Tavily.`
    );

    results = await tavilyProvider.search(request);
  } else {
    throw new Error(
      `Unsupported discovery type: ${request.discoveryType}`
    );
  }

  const uniqueBusinesses = deduplicateBusinesses(results);

  return uniqueBusinesses.slice(0, request.targetLeads);
}

/**
 * Save or update a discovered business.
 *
 * Website domain is used as the preferred unique identifier.
 * Businesses without websites are matched by name and location.
 */
async function saveBusiness(
  business: DiscoveredBusiness,
  industry: string
) {
  const websiteDomain =
    business.websiteDomain ??
    normalizeDomain(business.website);

  const businessData = {
    name: business.name,
    industry,
    website: business.website,
    websiteDomain,
    phone: business.phone,
    address: business.address,
    city: business.city,
    state: business.state,
    country: business.country,
  };

  if (websiteDomain) {
    const existing = await prisma.business.findUnique({
      where: {
        websiteDomain,
      },
    });

    if (existing) {
      return prisma.business.update({
        where: {
          id: existing.id,
        },
        data: businessData,
      });
    }

    return prisma.business.create({
      data: businessData,
    });
  }

  const existing = await prisma.business.findFirst({
    where: {
      name: business.name,
      city: business.city ?? null,
      state: business.state ?? null,
      country: business.country ?? null,
    },
  });

  if (existing) {
    return prisma.business.update({
      where: {
        id: existing.id,
      },
      data: businessData,
    });
  }

  return prisma.business.create({
    data: businessData,
  });
}

/**
 * MAIN DISCOVERY SERVICE
 *
 * Creates a discovery job, executes the selected provider,
 * saves businesses, records sources and queues website enrichment.
 */
export async function discoverBusinesses(
  request: DiscoveryRequest
) {
  const discoveryType = request.discoveryType;

  const job = await prisma.scrapeJob.create({
    data: {
      name: `${discoveryType} - ${request.industry} discovery`,
      industry: request.industry,
      discoveryType,
      country: request.country,
      state: request.state,
      city: request.city,
      targetLeads: request.targetLeads,
      status: "PENDING",
    },
  });

  try {
    await prisma.scrapeJob.update({
      where: {
        id: job.id,
      },
      data: {
        status: "RUNNING",
        startedAt: new Date(),
      },
    });

    await prisma.scrapeActivity.create({
      data: {
        jobId: job.id,
        level: "INFO",
        message: `Started ${discoveryType.toLowerCase()} ${request.industry} discovery.`,
        metadata: {
          discoveryType,
          industry: request.industry,
          city: request.city,
          state: request.state,
          country: request.country,
          targetLeads: request.targetLeads,
        },
      },
    });

    // Execute only the selected discovery pipeline.
    const discoveredBusinesses =
      await discoverFromAvailableSources(request);

    let savedCount = 0;
    let queuedCount = 0;
    let skippedCount = 0;

    // Save businesses and create their enrichment tasks.
    for (const business of discoveredBusinesses) {
      const savedBusiness = await saveBusiness(
        business,
        request.industry
      );

      // Record the original discovery source.
      await prisma.leadSource.upsert({
        where: {
          jobId_businessId_sourceType_sourceUrl: {
            jobId: job.id,
            businessId: savedBusiness.id,
            sourceType: "BUSINESS_DIRECTORY",
            sourceUrl: business.sourceUrl,
          },
        },

        create: {
          jobId: job.id,
          businessId: savedBusiness.id,
          sourceType: "BUSINESS_DIRECTORY",
          sourceName: business.sourceName,
          sourceUrl: business.sourceUrl,
        },

        update: {
          sourceName: business.sourceName,
          discoveredAt: new Date(),
        },
      });

      savedCount++;

      // Businesses without websites cannot be crawled.
      if (!savedBusiness.website) {
        skippedCount++;
        continue;
      }

      // Create or reuse the enrichment task.
      const task = await prisma.scrapeTask.upsert({
        where: {
          jobId_targetUrl: {
            jobId: job.id,
            targetUrl: savedBusiness.website,
          },
        },

        create: {
          jobId: job.id,
          businessId: savedBusiness.id,
          targetUrl: savedBusiness.website,
          status: "PENDING",
        },

        update: {
          businessId: savedBusiness.id,
          status: "PENDING",
          attempts: 0,
          emailsFound: 0,
          errorMessage: null,
          processedAt: null,
        },
      });

      // Queue background website and email enrichment.
      await addEnrichmentJob({
        taskId: task.id,
        businessId: savedBusiness.id,
        jobId: job.id,
      });

      queuedCount++;
    }

    // Discovery is complete independently of enrichment.
    const completedJob = await prisma.scrapeJob.update({
      where: {
        id: job.id,
      },
      data: {
        status: "COMPLETED",
        totalDiscovered: savedCount,
        totalProcessed: 0,
        completedAt: new Date(),
      },
    });

    await prisma.scrapeActivity.create({
      data: {
        jobId: job.id,
        level: "INFO",
        message:
          `${discoveryType} discovery completed. ` +
          `${savedCount} businesses saved; ` +
          `${queuedCount} enrichment tasks queued; ` +
          `${skippedCount} skipped without websites.`,

        metadata: {
          discoveryType,
          industry: request.industry,
          totalDiscovered: discoveredBusinesses.length,
          totalSaved: savedCount,
          enrichmentQueued: queuedCount,
          skippedWithoutWebsite: skippedCount,
        },
      },
    });

    return {
      success: true,

      message:
        `${discoveryType === "PHYSICAL" ? "Physical" : "Online"} business discovery completed. ` +
        `${queuedCount} enrichment tasks queued.`,

      job: completedJob,

      businesses: discoveredBusinesses,

      enrichment: {
        queued: queuedCount,
        skippedWithoutWebsite: skippedCount,
      },
    };
  } catch (error) {
    const errorMessage =
      error instanceof Error
        ? error.message
        : "An unexpected discovery error occurred.";

    console.error(
      `[${discoveryType} Discovery] Job ${job.id} failed:`,
      error
    );

    await prisma.scrapeJob.update({
      where: {
        id: job.id,
      },
      data: {
        status: "FAILED",
        completedAt: new Date(),
      },
    });

    await prisma.scrapeActivity.create({
      data: {
        jobId: job.id,
        level: "ERROR",
        message: errorMessage,
        metadata: {
          discoveryType,
          industry: request.industry,
        },
      },
    });

    throw error;
  }
}

/**
 * RETRIEVE DISCOVERY JOB RESULTS
 *
 * Returns:
 * - Discovery job information
 * - Businesses associated with the job
 * - Saved email addresses for each business
 * - Enrichment task progress
 */
export async function getDiscoveryJobResults(jobId: string) {
  const job = await prisma.scrapeJob.findUnique({
    where: {
      id: jobId,
    },
    include: {
      sources: {
        include: {
          business: {
            include: {
              emails: {
                orderBy: [
                  { isPrimary: "desc" },
                  { createdAt: "asc" },
                ],
              },
              leadAnalysis: true,
            },
          },
        },
      },

      tasks: {
        select: {
          id: true,
          businessId: true,
          targetUrl: true,
          status: true,
          attempts: true,
          emailsFound: true,
          errorMessage: true,
          processedAt: true,
        },
      },
    },
  });

  if (!job) {
    return null;
  }

  // Avoid returning duplicate businesses if a business
  // has multiple source records in the same job.
  const businessMap = new Map<
    string,
    (typeof job.sources)[number]["business"] & {
      sources: Array<{
        sourceType: string;
        sourceName: string | null;
        sourceUrl: string | null;
        discoveredAt: Date;
      }>;
    }
  >();

  for (const source of job.sources) {
    const business = source.business;

    if (!businessMap.has(business.id)) {
      businessMap.set(business.id, {
        ...business,
        sources: [],
      });
    }

    businessMap.get(business.id)!.sources.push({
      sourceType: source.sourceType,
      sourceName: source.sourceName,
      sourceUrl: source.sourceUrl,
      discoveredAt: source.discoveredAt,
    });
  }

  const businesses = Array.from(businessMap.values());

  const taskCounts = {
    total: job.tasks.length,
    pending: 0,
    processing: 0,
    completed: 0,
    failed: 0,
  };

  for (const task of job.tasks) {
    const status = String(task.status).toUpperCase();

    if (status === "PENDING") taskCounts.pending++;
    if (status === "PROCESSING") taskCounts.processing++;
    if (status === "COMPLETED") taskCounts.completed++;
    if (status === "FAILED") taskCounts.failed++;
  }

  const totalEmails = businesses.reduce(
    (total, business) => total + business.emails.length,
    0
  );

  return {
    success: true,

    job: {
      id: job.id,
      name: job.name,
      industry: job.industry,
      discoveryType: job.discoveryType,
      country: job.country,
      state: job.state,
      city: job.city,
      targetLeads: job.targetLeads,
      status: job.status,
      totalDiscovered: job.totalDiscovered,
      totalProcessed: job.totalProcessed,
      totalEmailsFound: job.totalEmailsFound,
      totalFailed: job.totalFailed,
      startedAt: job.startedAt,
      completedAt: job.completedAt,
      createdAt: job.createdAt,
    },

    progress: {
      ...taskCounts,

      // Enrichment is finished when no tasks remain queued or running.
      // COMPLETED and FAILED tasks are both terminal states.
      // Businesses without websites do not create enrichment tasks and
      // therefore must not prevent AI analysis from becoming available.
      finished:
        taskCounts.pending === 0 &&
        taskCounts.processing === 0,

      businessesWithoutWebsites: businesses.filter(
        (business) => !business.website
      ).length,
    },

    summary: {
      businesses: businesses.length,
      businessesWithEmails: businesses.filter(
        (business) => business.emails.length > 0
      ).length,
      totalSavedEmails: totalEmails,
    },

    businesses,
    tasks: job.tasks,
  };
}

