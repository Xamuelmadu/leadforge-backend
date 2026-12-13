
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

  if (!EMAIL_REGEX.test(email)) {
    EMAIL_REGEX.lastIndex = 0;
    return null;
  }

  EMAIL_REGEX.lastIndex = 0;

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
    localPart.includes("..")
  ) {
    return null;
  }

  if (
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

function extractFromText(text: string): string[] {
  const matches = text.match(EMAIL_REGEX) ?? [];

  return matches
    .map((value) => normalizeEmail(value))
    .filter((value): value is string => value !== null);
}

function extractMailtoLinks(
  html: string
): string[] {
  const matches = html.match(
    /mailto:([^"'?#\s>]+)/gi
  ) ?? [];

  return matches
    .map((value) => normalizeEmail(value))
    .filter((value): value is string => value !== null);
}

export function extractBusinessEmails(
  pages: CrawledPage[]
): ExtractedEmail[] {
  const emailMap = new Map<string, ExtractedEmail>();

  for (const page of pages) {
    const textEmails = extractFromText(page.text);

    const mailtoEmails = extractMailtoLinks(
      page.text
    );

    const pageEmails = new Set([
      ...textEmails,
      ...mailtoEmails,
    ]);

    for (const email of pageEmails) {
      if (emailMap.has(email)) {
        continue;
      }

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
