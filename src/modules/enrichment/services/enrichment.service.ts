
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

function calculateLeadScore(business: {
  name: string;
  website: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  description: string | null;
  emails: Array<{
    email: string;
    verification: string;
    type: string;
  }>;
}): number {
  let score = 0;

  // Business identity: 10 points
  if (business.name.trim()) score += 10;

  // Website: 15 points
  if (business.website) score += 15;

  // Phone: 15 points
  if (business.phone) score += 15;

  // Location completeness: 15 points
  if (business.country) score += 5;
  if (business.city || business.state) score += 5;
  if (business.address) score += 5;

  // Business description: 10 points
  if (business.description) score += 10;

  // Email quality: maximum 25 points
  const uniqueEmails = new Map(
    business.emails.map((email) => [email.email, email])
  );

  const emails = Array.from(uniqueEmails.values());

  if (emails.length > 0) {
    score += 10;

    if (
      emails.some((email) =>
        ["DELIVERABLE", "MX_VALID"].includes(
          email.verification
        )
      )
    ) {
      score += 10;
    }

    if (
      emails.some((email) =>
        ["SALES", "GENERAL", "INFO", "CONTACT"].includes(
          email.type
        )
      )
    ) {
      score += 5;
    }
  }

  // Maximum possible score: 90 points.
  return Math.min(100, Math.round((score / 90) * 100));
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

  // No website means this business cannot be crawled.
  if (!business.website) {
    const leadScore = calculateLeadScore(business);

    await prisma.business.update({
      where: { id: businessId },
      data: {
        enrichmentStatus: "SKIPPED",
        leadScore,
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
    // Crawl the business website.
    const pages = await crawlBusinessWebsite(
      business.website
    );

    pagesCrawled = pages.length;

    // An empty crawl must not be reported as completed.
    if (pages.length === 0) {
      throw new Error(
        "Website crawl returned no accessible HTML pages."
      );
    }

    // Extract and save discovered email addresses.
    const emailResult = await saveBusinessEmails(
      businessId,
      pages
    );

    emailsFound = emailResult.emailsFound;
    emailsSaved = emailResult.emailsSaved;

    // Reload the business with all existing and newly saved emails.
    const updatedBusiness =
      await prisma.business.findUniqueOrThrow({
        where: { id: businessId },
        include: { emails: true },
      });

    const leadScore = calculateLeadScore(updatedBusiness);

    // Identify the most relevant contact page.
    const contactPage = pages.find((page) =>
      /contact|enquir|inquir|get-in-touch/i.test(page.url)
    );

    await prisma.business.update({
      where: { id: businessId },
      data: {
        enrichmentStatus: "COMPLETED",
        leadScore,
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

    // Preserve existing emails and recalculate the score.
    const latestBusiness =
      await prisma.business.findUnique({
        where: { id: businessId },
        include: { emails: true },
      });

    const leadScore = latestBusiness
      ? calculateLeadScore(latestBusiness)
      : calculateLeadScore(business);

    await prisma.business.update({
      where: { id: businessId },
      data: {
        enrichmentStatus: "FAILED",
        leadScore,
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
