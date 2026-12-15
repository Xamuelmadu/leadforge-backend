
import { prisma } from "../../../config/prisma.js";
import { crawlBusinessWebsite } from "./website-crawler.service.js";
import { saveBusinessEmails } from "./email-enrichment.service.js";

export interface EnrichmentResult {
  success: boolean;
  businessId: string;
  businessName: string;
  status: "COMPLETED" | "FAILED" | "SKIPPED";
  pagesCrawled: number;
  emailsFound: number;
  emailsSaved: number;
  leadScore: number;
  error?: string;
}

export async function enrichBusiness(
  businessId: string
): Promise<EnrichmentResult> {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    include: { emails: true },
  });

  if (!business) {
    throw new Error(`Business not found: ${businessId}`);
  }

  // Preserve the AI-generated commercial relevance score.
  const leadScore = business.leadScore;

  if (!business.website) {
    await prisma.business.update({
      where: { id: businessId },
      data: {
        enrichmentStatus: "SKIPPED",
        lastEnrichedAt: new Date(),
      },
    });

    return {
      success: true,
      businessId,
      businessName: business.name,
      status: "SKIPPED",
      pagesCrawled: 0,
      emailsFound: 0,
      emailsSaved: 0,
      leadScore,
    };
  }

  await prisma.business.update({
    where: { id: businessId },
    data: {
      enrichmentStatus: "PROCESSING",
    },
  });

  let pagesCrawled = 0;
  let emailsFound = 0;
  let emailsSaved = 0;

  try {
    const pages = await crawlBusinessWebsite(
      business.website
    );

    pagesCrawled = pages.length;

    if (pages.length === 0) {
      throw new Error(
        "Website crawl returned no accessible HTML pages."
      );
    }

    const emailResult = await saveBusinessEmails(
      businessId,
      pages
    );

    emailsFound = emailResult.emailsFound;
    emailsSaved = emailResult.emailsSaved;

    const contactPage = pages.find((page) =>
      /contact|enquir|inquir|get-in-touch/i.test(page.url)
    );

    await prisma.business.update({
      where: { id: businessId },
      data: {
        enrichmentStatus: "COMPLETED",
        ...(contactPage
          ? { contactPage: contactPage.url }
          : {}),
        lastEnrichedAt: new Date(),
      },
    });

    return {
      success: true,
      businessId,
      businessName: business.name,
      status: "COMPLETED",
      pagesCrawled,
      emailsFound,
      emailsSaved,
      leadScore,
    };
  } catch (error) {
    const errorMessage =
      error instanceof Error
        ? error.message
        : "Business enrichment failed.";

    await prisma.business.update({
      where: { id: businessId },
      data: {
        enrichmentStatus: "FAILED",
        lastEnrichedAt: new Date(),
      },
    });

    return {
      success: false,
      businessId,
      businessName: business.name,
      status: "FAILED",
      pagesCrawled,
      emailsFound,
      emailsSaved,
      leadScore,
      error: errorMessage,
    };
  }
}
