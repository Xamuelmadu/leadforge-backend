
import { prisma } from "../../../config/prisma.js";
import { extractBusinessEmails } from "./email-extractor.service.js";
import type { CrawledPage } from "./website-crawler.service.js";

interface EmailEnrichmentResult {
  businessId: string;
  emailsFound: number;
  emailsSaved: number;
  emails: Array<{
    email: string;
    type: string;
    sourceUrl: string;
  }>;
}

export async function saveBusinessEmails(
  businessId: string,
  pages: CrawledPage[]
): Promise<EmailEnrichmentResult> {
  const extractedEmails = extractBusinessEmails(pages);

  let emailsSaved = 0;

  for (const extracted of extractedEmails) {
    const existing = await prisma.businessEmail.findUnique({
      where: {
        businessId_email: {
          businessId,
          email: extracted.email,
        },
      },
    });

    if (existing) {
      continue;
    }

    await prisma.businessEmail.create({
      data: {
        businessId,
        email: extracted.email,
        type: extracted.type,
        verification: "UNVERIFIED",
        sourceUrl: extracted.sourceUrl,
        isPublicContact: extracted.isPublicContact,
        isPrimary: emailsSaved === 0,
      },
    });

    emailsSaved++;
  }

  return {
    businessId,
    emailsFound: extractedEmails.length,
    emailsSaved,
    emails: extractedEmails.map((email) => ({
      email: email.email,
      type: email.type,
      sourceUrl: email.sourceUrl,
    })),
  };
}
