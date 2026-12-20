
import { randomBytes } from "node:crypto";
import { prisma } from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { getResendClient } from "./resend.client.js";
import { hashUnsubscribeToken } from "./campaign.unsubscribe.service.js";

export async function sendApprovedCampaignEmail(
  campaignId: string,
  recipientId: string
) {
  if (!env.RESEND_FROM_EMAIL) {
    throw new Error("RESEND_FROM_EMAIL is not configured.");
  }

  if (!env.BACKEND_PUBLIC_URL) {
    throw new Error("BACKEND_PUBLIC_URL is not configured.");
  }

  const unsubscribeToken = randomBytes(32).toString("hex");
  const unsubscribeTokenHash = hashUnsubscribeToken(unsubscribeToken);

  const replyToken = env.RESEND_REPLY_DOMAIN
    ? randomBytes(32).toString("hex")
    : null;

  const replyTokenHash = replyToken
    ? hashUnsubscribeToken(replyToken)
    : null;

  const baseUrl = env.BACKEND_PUBLIC_URL.replace(/\/+$/, "");
  const unsubscribeUrl =
    `${baseUrl}/api/campaigns/unsubscribe/${unsubscribeToken}`;

  const replyTo = replyToken && env.RESEND_REPLY_DOMAIN
    ? `reply+${replyToken}@${env.RESEND_REPLY_DOMAIN.trim().toLowerCase()}`
    : undefined;

  const claimedRecipient = await prisma.$transaction(async (tx) => {
    const recipient = await tx.campaignRecipient.findFirst({
      where: { id: recipientId, campaignId },
      include: { email: true },
    });

    if (!recipient) {
      throw new Error("Campaign recipient not found.");
    }

    if (recipient.status !== "APPROVED") {
      throw new Error("Only manually approved emails can be sent.");
    }

    if (!recipient.subject?.trim() || !recipient.bodyText?.trim()) {
      throw new Error("Email subject and body are required.");
    }

    if (!recipient.email || !recipient.email.isPublicContact) {
      throw new Error("Recipient does not have a valid public contact record.");
    }

    const normalizedEmail = recipient.emailAddress.trim().toLowerCase();

    const suppressed = await tx.emailSuppression.findUnique({
      where: { email: normalizedEmail },
    });

    if (suppressed) {
      throw new Error("This email address is on the suppression list.");
    }

    const claimed = await tx.campaignRecipient.updateMany({
      where: {
        id: recipientId,
        campaignId,
        status: "APPROVED",
      },
      data: {
        status: "SENDING",
        unsubscribeTokenHash,
        replyTokenHash,
        errorMessage: null,
      },
    });

    if (claimed.count !== 1) {
      throw new Error("This recipient is no longer available for sending.");
    }

    return {
      id: recipient.id,
      emailAddress: normalizedEmail,
      businessName: recipient.businessName,
      subject: recipient.subject,
      bodyText: recipient.bodyText,
    };
  });

  try {
    const resend = getResendClient();

    const { data, error } = await resend.emails.send({
      from: env.RESEND_FROM_EMAIL,
      to: [claimedRecipient.emailAddress],
      subject: claimedRecipient.subject,
      text:
        `${claimedRecipient.bodyText}\n\n` +
        `If you no longer wish to receive emails from us, unsubscribe here:\n` +
        `${unsubscribeUrl}`,
      ...(replyTo ? { replyTo } : {}),
      headers: {
        "List-Unsubscribe": `<${unsubscribeUrl}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    });

    if (error) {
      throw new Error(error.message);
    }

    if (!data?.id) {
      throw new Error("Resend did not return an email ID.");
    }

    const updatedRecipient = await prisma.campaignRecipient.update({
      where: { id: claimedRecipient.id },
      data: {
        status: "SENT",
        providerMessageId: data.id,
        sentAt: new Date(),
        errorMessage: null,
      },
    });

    await prisma.campaign.update({
      where: { id: campaignId },
      data: {
        totalSent: { increment: 1 },
      },
    });

    return {
      success: true,
      message: "Email accepted by Resend.",
      recipientId: updatedRecipient.id,
      businessName: updatedRecipient.businessName,
      emailAddress: updatedRecipient.emailAddress,
      providerMessageId: data.id,
      status: updatedRecipient.status,
    };
  } catch (error) {
    const errorMessage =
      error instanceof Error
        ? error.message
        : "Unknown email sending error.";

    await prisma.campaignRecipient.update({
      where: { id: claimedRecipient.id },
      data: {
        status: "FAILED",
        errorMessage,
      },
    });

    throw new Error(errorMessage);
  }
}
