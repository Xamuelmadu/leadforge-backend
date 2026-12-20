
import { createHash } from "node:crypto";
import { prisma } from "../../config/prisma.js";

export function hashUnsubscribeToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function unsubscribeCampaignRecipient(token: string) {
  if (!token || token.length < 32 || token.length > 200) {
    throw new Error("Invalid unsubscribe token.");
  }

  const tokenHash = hashUnsubscribeToken(token);

  return prisma.$transaction(async (tx) => {
    const recipient = await tx.campaignRecipient.findFirst({
      where: {
        unsubscribeTokenHash: tokenHash,
      },
    });

    if (!recipient) {
      throw new Error("Unsubscribe link is invalid or has expired.");
    }

    const email = recipient.emailAddress.trim().toLowerCase();

    await tx.emailSuppression.upsert({
      where: { email },
      create: {
        email,
        reason: "UNSUBSCRIBED",
        source: "LeadForge campaign unsubscribe",
        notes: `Unsubscribed from campaign ${recipient.campaignId}`,
      },
      update: {
        reason: "UNSUBSCRIBED",
        source: "LeadForge campaign unsubscribe",
        notes: `Unsubscribed from campaign ${recipient.campaignId}`,
        suppressedAt: new Date(),
      },
    });

    await tx.campaignRecipient.update({
      where: { id: recipient.id },
      data: {
        status: "UNSUBSCRIBED",
        unsubscribedAt: new Date(),
      },
    });

    return {
      success: true,
      message: "You have been unsubscribed successfully.",
    };
  });
}
