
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

const localDiscoveryProvider = {
  name: "Google Places with OpenStreetMap fallback",

  async search(request: DiscoveryRequest) {
    if (!env.GOOGLE_PLACES_API_KEY) {
      console.warn(
        "Google Places API key is missing. Using OpenStreetMap."
      );

      return openStreetMapProvider.search(request);
    }

    try {
      const results = await googlePlacesProvider.search(request);

      if (results.length > 0) {
        return results;
      }

      console.warn(
        "Google Places returned no results. Falling back to OpenStreetMap."
      );
    } catch (error) {
      console.error(
        "Google Places discovery failed. Falling back to OpenStreetMap.",
        error
      );
    }

    return openStreetMapProvider.search(request);
  },
};

function normalizeDomain(website?: string): string | undefined {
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

async function discoverFromAvailableSources(
  request: DiscoveryRequest
): Promise<DiscoveredBusiness[]> {
  const mapping = getDiscoveryMapping(request.industry);

  if (!mapping) {
    throw new Error(
      `Industry "${request.industry}" is not registered in the LeadForge industry taxonomy.`
    );
  }

  const tasks: Promise<DiscoveredBusiness[]>[] = [];

  if (mapping.osmTags.length > 0) {
    tasks.push(
      localDiscoveryProvider.search(request).catch((error) => {
        console.error("[Local Discovery]", error);
        return [];
      })
    );
  }

  if (mapping.webKeywords.length > 0 && env.TAVILY_API_KEY) {
    tasks.push(
      tavilyProvider.search(request).catch((error) => {
        console.error("[Tavily Discovery]", error);
        return [];
      })
    );
  }

  if (tasks.length === 0) {
    throw new Error(
      `No configured discovery provider supports "${request.industry}".`
    );
  }

  const results = await Promise.all(tasks);

  const businesses = results.flat();
  const unique = new Map<string, DiscoveredBusiness>();

  for (const business of businesses) {
    const domain =
      business.websiteDomain ??
      normalizeDomain(business.website);

    const identity = domain
      ? `domain:${domain}`
      : `name:${business.name.toLowerCase()}:${business.city ?? ""}:${business.country ?? ""}`;

    const existing = unique.get(identity);

    if (!existing) {
      unique.set(identity, {
        ...business,
        websiteDomain: domain,
      });
      continue;
    }

    // Preserve useful details when the same business
    // appears in multiple discovery sources.
    unique.set(identity, {
      ...existing,
      website: existing.website ?? business.website,
      websiteDomain: existing.websiteDomain ?? domain,
      phone: existing.phone ?? business.phone,
      address: existing.address ?? business.address,
      sourceName: existing.sourceName,
      sourceUrl: existing.sourceUrl,
    });
  }

  return [...unique.values()].slice(0, request.targetLeads);
}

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
      where: { websiteDomain },
    });

    if (existing) {
      return prisma.business.update({
        where: { id: existing.id },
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
      where: { id: existing.id },
      data: businessData,
    });
  }

  return prisma.business.create({
    data: businessData,
  });
}

export async function discoverBusinesses(
  request: DiscoveryRequest
) {
  const job = await prisma.scrapeJob.create({
    data: {
      name: `${request.industry} discovery`,
      industry: request.industry,
      country: request.country,
      state: request.state,
      city: request.city,
      targetLeads: request.targetLeads,
      status: "PENDING",
    },
  });

  try {
    await prisma.scrapeJob.update({
      where: { id: job.id },
      data: {
        status: "RUNNING",
        startedAt: new Date(),
      },
    });

    await prisma.scrapeActivity.create({
      data: {
        jobId: job.id,
        level: "INFO",
        message: `Started ${request.industry} discovery.`,
        metadata: {
          city: request.city,
          state: request.state,
          country: request.country,
          targetLeads: request.targetLeads,
        },
      },
    });

    const discoveredBusinesses =
      await discoverFromAvailableSources(request);

    let savedCount = 0;
    let queuedCount = 0;
    let skippedCount = 0;

    for (const business of discoveredBusinesses) {
      const savedBusiness = await saveBusiness(
        business,
        request.industry
      );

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

      if (!savedBusiness.website) {
        skippedCount++;
        continue;
      }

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

      await addEnrichmentJob({
        taskId: task.id,
        businessId: savedBusiness.id,
        jobId: job.id,
      });

      queuedCount++;
    }

    const completedJob = await prisma.scrapeJob.update({
      where: { id: job.id },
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
        message: `Discovery completed. ${savedCount} businesses saved; ${queuedCount} enrichment tasks queued; ${skippedCount} skipped without websites.`,
        metadata: {
          totalDiscovered: discoveredBusinesses.length,
          totalSaved: savedCount,
          enrichmentQueued: queuedCount,
          skippedWithoutWebsite: skippedCount,
        },
      },
    });

    return {
      success: true,
      message: "Business discovery completed. Enrichment tasks queued.",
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

    await prisma.scrapeJob.update({
      where: { id: job.id },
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
      },
    });

    throw error;
  }
}
