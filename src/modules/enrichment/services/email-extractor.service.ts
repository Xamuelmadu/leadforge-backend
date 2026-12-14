
import { load } from "cheerio";
import type { CrawledPage } from "./website-crawler.service.js";

export interface ExtractedEmail {
  email: string;
  type:
    | "GENERAL"
    | "SALES"
    | "SUPPORT"
    | "INFO"
    | "CONTACT"
    | "MARKETING"
    | "OTHER";
  sourceUrl: string;
  isPublicContact: boolean;
}

const EMAIL_REGEX =
  /[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?)+/g;

const EMAIL_VALIDATION_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?)+$/;

const EXCLUDED_EMAIL_PATTERNS = [
  /^example@/i,
  /^test@/i,
  /^yourname@/i,
  /^name@/i,
  /^email@domain\./i,
  /^user@/i,
  /^no-reply@/i,
  /^noreply@/i,
  /^donotreply@/i,
  /^webmaster@example\./i,
];

const ROLE_CLASSIFICATION: Record<
  string,
  ExtractedEmail["type"]
> = {
  sales: "SALES",
  info: "INFO",
  support: "SUPPORT",
  help: "SUPPORT",
  contact: "CONTACT",
  marketing: "MARKETING",
  hello: "GENERAL",
  office: "GENERAL",
  admin: "GENERAL",
  enquiries: "GENERAL",
  inquiries: "GENERAL",
  bookings: "GENERAL",
  reservations: "GENERAL",
  service: "SUPPORT",
  services: "SUPPORT",
  billing: "OTHER",
  accounts: "OTHER",
};

function normalizeEmail(value: string): string | null {
  const email = value
    .trim()
    .toLowerCase()
    .replace(/^mailto:/i, "")
    .split("?")[0]
    .replace(/[.,;:!?]+$/, "");

  if (!email || email.length > 254) {
    return null;
  }

  if (!EMAIL_VALIDATION_REGEX.test(email)) {
    return null;
  }

  const [localPart, domain] = email.split("@");

  if (
    !localPart ||
    !domain ||
    localPart.length > 64 ||
    domain.length > 253
  ) {
    return null;
  }

  if (
    localPart.startsWith(".") ||
    localPart.endsWith(".") ||
    localPart.includes("..") ||
    domain.startsWith(".") ||
    domain.endsWith(".") ||
    domain.includes("..")
  ) {
    return null;
  }

  if (
    EXCLUDED_EMAIL_PATTERNS.some((pattern) =>
      pattern.test(email)
    )
  ) {
    return null;
  }

  return email;
}

function classifyEmail(
  email: string
): ExtractedEmail["type"] {
  const localPart = email.split("@")[0].toLowerCase();
  const role = localPart.split(/[._+-]/)[0];

  return ROLE_CLASSIFICATION[role] ?? "OTHER";
}

/**
 * Converts common publicly displayed email obfuscations:
 * name [at] company [dot] com
 * name (at) company (dot) com
 */
function decodeObfuscatedEmails(value: string): string {
  return value
    .replace(
      /\s*(?:\[at\]|\(at\)|\{at\})\s*/gi,
      "@"
    )
    .replace(
      /\s*(?:\[dot\]|\(dot\)|\{dot\})\s*/gi,
      "."
    );
}

function extractFromText(value: string): string[] {
  const decoded = decodeObfuscatedEmails(value);
  const matches = decoded.match(EMAIL_REGEX) ?? [];

  return matches
    .map((email) => normalizeEmail(email))
    .filter((email): email is string => email !== null);
}

/**
 * Extracts addresses from actual mailto links and
 * publicly exposed email-related HTML attributes.
 */
function extractFromHtml(html: string): string[] {
  const $ = load(html);
  const emails = new Set<string>();

  $("a[href^='mailto:']").each((_, element) => {
    const href = $(element).attr("href");

    if (!href) return;

    try {
      const decoded = decodeURIComponent(href);

      const address = decoded
        .replace(/^mailto:/i, "")
        .split("?")[0];

      const normalized = normalizeEmail(address);

      if (normalized) {
        emails.add(normalized);
      }
    } catch {
      const normalized = normalizeEmail(
        href.replace(/^mailto:/i, "").split("?")[0]
      );

      if (normalized) {
        emails.add(normalized);
      }
    }
  });

  $("[data-email], [aria-label], [title]").each(
    (_, element) => {
      const attributes = [
        $(element).attr("data-email"),
        $(element).attr("aria-label"),
        $(element).attr("title"),
      ];

      for (const attribute of attributes) {
        if (!attribute) continue;

        for (const email of extractFromText(attribute)) {
          emails.add(email);
        }
      }
    }
  );

  return Array.from(emails);
}

export function extractBusinessEmails(
  pages: CrawledPage[]
): ExtractedEmail[] {
  const emailMap = new Map<string, ExtractedEmail>();

  for (const page of pages) {
    // Extract emails from visible website text.
    const textEmails = extractFromText(page.text);

    // Extract mailto links and email-bearing HTML attributes.
    const htmlEmails = extractFromHtml(page.html);

    const pageEmails = new Set([
      ...textEmails,
      ...htmlEmails,
    ]);

    for (const email of pageEmails) {
      if (emailMap.has(email)) continue;

      emailMap.set(email, {
        email,
        type: classifyEmail(email),
        sourceUrl: page.url,
        isPublicContact: true,
      });
    }
  }

  return Array.from(emailMap.values());
}
