import { env } from "../../config/env.js";
import { GooglePlacesProvider } from "./providers/google-places.provider.js";

import { prisma } from "../../config/prisma.js";

import type {
  DiscoveryRequest,
} from "./discovery.schemas.js";

import {
  OpenStreetMapProvider,
} from "./providers/search.provider.js";

import type {
  DiscoveredBusiness,
} from "./discovery.provider.js";

const googlePlacesProvider = new GooglePlacesProvider();
const openStreetMapProvider = new OpenStreetMapProvider();

const discoveryProvider = {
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

async function saveBusiness(
  business: DiscoveredBusiness,
  industry: string
) {
  const businessData = {
    name: business.name,
    industry,
    website: business.website,
    websiteDomain: business.websiteDomain,
    phone: business.phone,
    address: business.address,
    city: business.city,
    state: business.state,
    country: business.country,
  };

  let savedBusiness;

  if (business.websiteDomain) {
    const existing = await prisma.business.findUnique({
      where: {
        websiteDomain: business.websiteDomain,
      },
    });

    if (existing) {
      savedBusiness = await prisma.business.update({
        where: {
          id: existing.id,
        },
        data: businessData,
      });
    } else {
      savedBusiness = await prisma.business.create({
        data: businessData,
      });
    }
  } else {
    const existing = await prisma.business.findFirst({
      where: {
        name: business.name,
        city: business.city ?? null,
        state: business.state ?? null,
        country: business.country ?? null,
      },
    });

    if (existing) {
      savedBusiness = await prisma.business.update({
        where: {
          id: existing.id,
        },
        data: businessData,
      });
    } else {
      savedBusiness = await prisma.business.create({
        data: businessData,
      });
    }
  }

  return savedBusiness;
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
        message: `Started ${request.industry} discovery.`,
        metadata: {
          city: request.city,
          state: request.state,
          country: request.country,
          targetLeads: request.targetLeads,
          provider: discoveryProvider.name,
        },
      },
    });

    // Discover businesses from the selected provider.
    const discoveredBusinesses =
      await discoveryProvider.search(request);

    let savedCount = 0;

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
    }

    // Mark the discovery job as completed.
    const completedJob = await prisma.scrapeJob.update({
      where: {
        id: job.id,
      },
      data: {
        status: "COMPLETED",
        totalDiscovered: savedCount,
        totalProcessed: savedCount,
        completedAt: new Date(),
      },
    });

    await prisma.scrapeActivity.create({
      data: {
        jobId: job.id,
        level: "INFO",
        message: `Discovery completed. ${savedCount} businesses saved.`,
        metadata: {
          provider: discoveryProvider.name,
          totalDiscovered: discoveredBusinesses.length,
          totalSaved: savedCount,
        },
      },
    });

    return {
      success: true,
      message: "Business discovery completed.",
      job: completedJob,
      businesses: discoveredBusinesses,
    };
  } catch (error) {
    const errorMessage =
      error instanceof Error
        ? error.message
        : "An unexpected discovery error occurred.";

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
      },
    });

    throw error;
  }
}
