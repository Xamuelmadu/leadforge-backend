
import type { Request, Response } from "express";
import { prisma } from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { getResendClient } from "./resend.client.js";
import { hashUnsubscribeToken } from "./campaign.unsubscribe.service.js";
import { classifyCampaignReply } from "./campaign.reply.ai.service.js";

type ResendEvent = {
  type: string;
  created_at?: string;
  data: {
    email_id?: string;
    from?: string;
    to?: string[];
    subject?: string;
    created_at?: string;
    message_id?: string;
  };
};

function getEmailAddress(value: string): string {
  const match = value.match(/<([^<>]+)>/);
  return (match?.[1] ?? value).trim().toLowerCase();
}

function getHeader(
  headers: unknown,
  headerName: string
): string | null {
  if (!headers || typeof headers !== "object") {
    return null;
  }

  const record = headers as Record<string, unknown>;

  const key = Object.keys(record).find(
    (item) => item.toLowerCase() === headerName.toLowerCase()
  );

  if (!key) return null;

  const value = record[key];

  return typeof value === "string" ? value : null;
}

export async function resendWebhookController(
  req: Request,
  res: Response
) {
  if (!env.RESEND_WEBHOOK_SECRET) {
    return res.status(503).send(
      "Webhook verification is not configured."
    );
  }

  if (!Buffer.isBuffer(req.body)) {
    return res.status(400).send("Raw webhook body is required.");
  }

  const payload = req.body.toString("utf8");
  const resend = getResendClient();

  let event: ResendEvent;

  try {
    event = resend.webhooks.verify({
      payload,
      headers: {
        id: req.header("svix-id") ?? "",
        timestamp: req.header("svix-timestamp") ?? "",
        signature: req.header("svix-signature") ?? "",
      },
      webhookSecret: env.RESEND_WEBHOOK_SECRET,
    }) as ResendEvent;
  } catch {
    console.error("Rejected Resend webhook: invalid signature.");
    return res.status(400).send("Invalid webhook signature.");
  }

  const eventId = req.header("svix-id");

  if (!eventId) {
    return res.status(400).send("Missing webhook event ID.");
  }

  const emailId = event.data?.email_id;

  const supportedEvents = [
    "email.delivered",
    "email.bounced",
    "email.complained",
    "email.received",
  ];

  if (!supportedEvents.includes(event.type)) {
    return res.status(200).json({
      success: true,
      received: true,
      ignored: true,
    });
  }

  if (!emailId) {
    return res.status(400).send("Missing email ID in webhook event.");
  }

  try {
    let inboundEmail:
      | {
          senderEmail: string;
          recipientAddresses: string[];
          subject: string | null;
          textBody: string;
          messageId: string | null;
          inReplyTo: string | null;
          references: string | null;
          receivedAt: Date;
        }
      | null = null;

    // Retrieve the actual body of an inbound email.
    if (event.type === "email.received") {
      const { data, error } =
        await resend.emails.receiving.get(emailId);

      if (error) {
        console.error("Unable to retrieve inbound email:", error);

        return res.status(500).json({
          success: false,
          message: "Unable to retrieve inbound email.",
        });
      }

      if (!data) {
        return res.status(500).json({
          success: false,
          message: "Resend returned no inbound email data.",
        });
      }

      const received = data as unknown as Record<string, unknown>;

      const sender = event.data.from ?? "";
      const senderEmail = getEmailAddress(sender);

      const recipientAddresses = Array.isArray(event.data.to)
        ? event.data.to.filter(
            (address): address is string =>
              typeof address === "string"
          )
        : [];

      const textBody =
        typeof received.text === "string"
          ? received.text
          : typeof received.html === "string"
            ? received.html.replace(/<[^>]*>/g, " ").trim()
            : "";

      const receivedDate =
        event.data.created_at ??
        event.created_at ??
        new Date().toISOString();

      const headers = received.headers;

      inboundEmail = {
        senderEmail,
        recipientAddresses,
        subject: event.data.subject ?? null,
        textBody: textBody || "[No message body available]",
        messageId:
          event.data.message_id ??
          getHeader(headers, "message-id"),
        inReplyTo: getHeader(headers, "in-reply-to"),
        references: getHeader(headers, "references"),
        receivedAt: new Date(receivedDate),
      };
    }

    // Classification is performed after the database transaction.
    // This prevents an OpenAI failure from rolling back a saved reply.
    let replyIdToClassify: string | null = null;

    await prisma.$transaction(async (tx) => {
      await tx.resendWebhookEvent.create({
        data: {
          eventId,
          eventType: event.type,
          processed: false,
        },
      });

      const now = new Date();

      // Handle incoming replies.
      if (event.type === "email.received" && inboundEmail) {
        const replyAddress =
          inboundEmail.recipientAddresses.find((address) =>
            /reply\+[a-f0-9]{64}@/i.test(address)
          );

        let campaignRecipientId: string | null = null;

        if (replyAddress) {
          const tokenMatch = replyAddress.match(
            /reply\+([a-f0-9]{64})@/i
          );

          if (tokenMatch) {
            const tokenHash = hashUnsubscribeToken(
              tokenMatch[1]
            );

            const recipient =
              await tx.campaignRecipient.findFirst({
                where: {
                  replyTokenHash: tokenHash,
                },
              });

            if (recipient) {
              const expectedSender =
                recipient.emailAddress.trim().toLowerCase();

              if (inboundEmail.senderEmail === expectedSender) {
                campaignRecipientId = recipient.id;
              }
            }
          }
        }

        const savedReply = await tx.campaignReply.create({
          data: {
            resendEmailId: emailId,
            campaignRecipientId,
            senderEmail: inboundEmail.senderEmail,
            recipientEmail:
              replyAddress?.trim().toLowerCase() ??
              inboundEmail.recipientAddresses[0]
                ?.trim()
                .toLowerCase() ??
              "",
            subject: inboundEmail.subject,
            textBody: inboundEmail.textBody,
            messageId: inboundEmail.messageId,
            inReplyTo: inboundEmail.inReplyTo,
            references: inboundEmail.references,
            receivedAt: inboundEmail.receivedAt,
          },
        });

        replyIdToClassify = savedReply.id;

        if (campaignRecipientId) {
          const recipient =
            await tx.campaignRecipient.findUnique({
              where: { id: campaignRecipientId },
            });

          if (recipient) {
            const updated = await tx.campaignRecipient.updateMany({
              where: {
                id: recipient.id,
                status: {
                  in: ["SENT", "DELIVERED"],
                },
              },
              data: {
                status: "REPLIED",
                repliedAt: now,
              },
            });

            if (updated.count === 1) {
              await tx.campaign.update({
                where: { id: recipient.campaignId },
                data: {
                  totalReplied: { increment: 1 },
                },
              });
            }
          }
        }

        console.log(
          `Inbound reply stored: ${savedReply.id}. Linked recipient: ${
            campaignRecipientId ?? "unmatched"
          }`
        );
      }

      // Handle outbound delivery events.
      if (
        [
          "email.delivered",
          "email.bounced",
          "email.complained",
        ].includes(event.type)
      ) {
        const recipient = await tx.campaignRecipient.findFirst({
          where: {
            providerMessageId: emailId,
          },
        });

        if (recipient) {
          if (event.type === "email.delivered") {
            const updated = await tx.campaignRecipient.updateMany({
              where: {
                id: recipient.id,
                status: "SENT",
              },
              data: {
                status: "DELIVERED",
                deliveredAt: now,
              },
            });

            if (updated.count === 1) {
              await tx.campaign.update({
                where: { id: recipient.campaignId },
                data: {
                  totalDelivered: { increment: 1 },
                },
              });
            }
          }

          if (event.type === "email.bounced") {
            const updated = await tx.campaignRecipient.updateMany({
              where: {
                id: recipient.id,
                status: {
                  in: ["SENT", "DELIVERED"],
                },
              },
              data: {
                status: "BOUNCED",
                bouncedAt: now,
              },
            });

            if (updated.count === 1) {
              await tx.campaign.update({
                where: { id: recipient.campaignId },
                data: {
                  totalBounced: { increment: 1 },
                },
              });
            }

            const email = recipient.emailAddress
              .trim()
              .toLowerCase();

            await tx.emailSuppression.upsert({
              where: { email },
              create: {
                email,
                reason: "BOUNCED",
                source: "Resend webhook",
                notes: "Email bounced.",
              },
              update: {
                reason: "BOUNCED",
                source: "Resend webhook",
                notes: "Email bounced.",
                suppressedAt: now,
              },
            });
          }

          if (event.type === "email.complained") {
            await tx.campaignRecipient.updateMany({
              where: {
                id: recipient.id,
                status: { not: "UNSUBSCRIBED" },
              },
              data: {
                status: "UNSUBSCRIBED",
                unsubscribedAt: now,
              },
            });

            const email = recipient.emailAddress
              .trim()
              .toLowerCase();

            await tx.emailSuppression.upsert({
              where: { email },
              create: {
                email,
                reason: "COMPLAINT",
                source: "Resend webhook",
                notes: "Recipient reported the email as spam.",
              },
              update: {
                reason: "COMPLAINT",
                source: "Resend webhook",
                notes: "Recipient reported the email as spam.",
                suppressedAt: now,
              },
            });
          }
        }
      }

      await tx.resendWebhookEvent.update({
        where: { eventId },
        data: {
          processed: true,
          processedAt: now,
        },
      });
    });

    // Classify the reply after it has been safely stored.
    if (replyIdToClassify) {
      try {
        const classification = await classifyCampaignReply(
          replyIdToClassify
        );

        console.log(
          `Reply classified: ${classification.classification} (${classification.id})`
        );
      } catch (error) {
        console.error(
          `Reply classification failed for ${replyIdToClassify}:`,
          error
        );
      }
    }

    return res.status(200).json({
      success: true,
      received: true,
      eventType: event.type,
      classified: Boolean(replyIdToClassify),
    });
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return res.status(200).json({
        success: true,
        received: true,
        duplicate: true,
      });
    }

    console.error("Resend webhook processing failed:", error);

    return res.status(500).json({
      success: false,
      message: "Webhook processing failed.",
    });
  }
}
