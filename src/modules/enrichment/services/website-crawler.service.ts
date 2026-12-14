
import { load } from "cheerio";

export interface CrawledPage {
  url: string;
  title: string;
  text: string;
  html: string;
  links: string[];
}

const MAX_PAGES = 15;
const MAX_HTML_SIZE = 2_000_000;
const REQUEST_TIMEOUT = 12000;
const MAX_REDIRECTS = 3;

const PAGE_KEYWORDS = [
  "contact",
  "contact-us",
  "get-in-touch",
  "about",
  "about-us",
  "our-company",
  "team",
  "our-team",
  "staff",
  "leadership",
  "management",
  "company",
  "service",
  "services",
  "support",
  "customer-service",
  "enquiry",
  "inquiry",
  "location",
  "locations",
  "branch",
  "branches",
];

const PRIORITY_KEYWORDS = [
  "contact",
  "contact-us",
  "get-in-touch",
  "enquiry",
  "inquiry",
  "email",
  "about",
  "our-team",
  "team",
  "staff",
  "leadership",
  "management",
  "location",
  "locations",
];

function isSafeUrl(url: URL): boolean {
  if (!["http:", "https:"].includes(url.protocol)) {
    return false;
  }

  const hostname = url.hostname.toLowerCase();

  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname === "metadata.google.internal"
  ) {
    return false;
  }

  const ipv4 = hostname.match(
    /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/
  );

  if (ipv4) {
    const [a, b, c, d] = ipv4.slice(1).map(Number);

    if ([a, b, c, d].some(
      (part) => part < 0 || part > 255
    )) {
      return false;
    }

    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 192 && b === 0 && c === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    ) {
      return false;
    }
  }

  if (
    hostname === "::1" ||
    hostname === "[::1]" ||
    hostname.startsWith("fc") ||
    hostname.startsWith("fd") ||
    hostname.startsWith("fe80:")
  ) {
    return false;
  }

  return true;
}

function normalizeUrl(
  value: string,
  baseUrl: string
): string | null {
  try {
    const url = new URL(value, baseUrl);

    url.hash = "";

    if (!isSafeUrl(url)) {
      return null;
    }

    // Remove common tracking parameters.
    [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_term",
      "utm_content",
      "fbclid",
      "gclid",
    ].forEach((parameter) => {
      url.searchParams.delete(parameter);
    });

    return url.toString();
  } catch {
    return null;
  }
}

function isRelevantPage(
  url: string,
  anchorText = ""
): boolean {
  const value = `${url} ${anchorText}`.toLowerCase();

  return PAGE_KEYWORDS.some((keyword) =>
    value.includes(keyword)
  );
}

function getLinkPriority(
  url: string,
  anchorText = ""
): number {
  const value = `${url} ${anchorText}`.toLowerCase();

  let score = 0;

  for (const keyword of PRIORITY_KEYWORDS) {
    if (value.includes(keyword)) {
      score += 10;
    }
  }

  if (/contact|enquir|inquir/.test(value)) {
    score += 30;
  }

  if (/about|team|staff|leadership/.test(value)) {
    score += 15;
  }

  return score;
}

async function fetchPage(
  url: string
): Promise<CrawledPage | null> {
  try {
    const controller = new AbortController();

    const timeout = setTimeout(
      () => controller.abort(),
      REQUEST_TIMEOUT
    );

    try {
      let currentUrl = url;
      let response: Response | null = null;

      for (
        let redirect = 0;
        redirect <= MAX_REDIRECTS;
        redirect++
      ) {
        const parsedUrl = new URL(currentUrl);

        if (!isSafeUrl(parsedUrl)) {
          return null;
        }

        response = await fetch(currentUrl, {
          method: "GET",
          redirect: "manual",
          signal: controller.signal,
          headers: {
            "User-Agent":
              "LeadForgeBot/1.0 (+business research)",
            Accept:
              "text/html,application/xhtml+xml",
          },
        });

        if (
          [301, 302, 303, 307, 308].includes(
            response.status
          )
        ) {
          const location =
            response.headers.get("location");

          if (!location || redirect === MAX_REDIRECTS) {
            return null;
          }

          const nextUrl = normalizeUrl(
            location,
            currentUrl
          );

          if (!nextUrl) {
            return null;
          }

          if (
            new URL(nextUrl).hostname !==
            new URL(url).hostname
          ) {
            return null;
          }

          currentUrl = nextUrl;
          continue;
        }

        break;
      }

      if (!response?.ok) {
        return null;
      }

      const contentType =
        response.headers.get("content-type") ?? "";

      if (!contentType.includes("text/html")) {
        return null;
      }

      const contentLength = Number(
        response.headers.get("content-length") ?? 0
      );

      if (
        Number.isFinite(contentLength) &&
        contentLength > MAX_HTML_SIZE
      ) {
        return null;
      }

      const html = await response.text();

      if (
        Buffer.byteLength(html, "utf8") >
        MAX_HTML_SIZE
      ) {
        return null;
      }

      const $ = load(html);

      $("script, style, noscript, svg, iframe").remove();

      const title = $("title")
        .first()
        .text()
        .trim();

      const text = $("body")
        .text()
        .replace(/\s+/g, " ")
        .trim();

      const linkScores = new Map<string, number>();

      $("a[href]").each((_, element) => {
        const href = $(element).attr("href");

        if (!href) return;

        const normalized = normalizeUrl(
          href,
          currentUrl
        );

        if (!normalized) return;

        const base = new URL(url);
        const link = new URL(normalized);

        if (
          link.hostname !== base.hostname ||
          link.origin !== base.origin
        ) {
          return;
        }

        const anchorText = [
          $(element).text(),
          $(element).attr("aria-label") ?? "",
          $(element).attr("title") ?? "",
        ].join(" ");

        if (
          !isRelevantPage(normalized, anchorText)
        ) {
          return;
        }

        const priority = getLinkPriority(
          normalized,
          anchorText
        );

        const previous = linkScores.get(normalized) ?? 0;

        linkScores.set(
          normalized,
          Math.max(previous, priority)
        );
      });

      const links = Array.from(linkScores.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([link]) => link);

      return {
        url: currentUrl,
        title,
        text,
        html,
        links,
      };
    } finally {
      clearTimeout(timeout);
    }
  } catch {
    return null;
  }
}

export async function crawlBusinessWebsite(
  website: string
): Promise<CrawledPage[]> {
  const homepage = normalizeUrl(website, website);

  if (!homepage) {
    throw new Error(
      "Invalid or unsafe business website URL."
    );
  }

  const origin = new URL(homepage).origin;

  const visited = new Set<string>();
  const queued = new Set<string>();

  const pages: CrawledPage[] = [];

  const queue: string[] = [homepage];

  queued.add(homepage);

  while (
    queue.length > 0 &&
    pages.length < MAX_PAGES
  ) {
    const currentUrl = queue.shift()!;

    queued.delete(currentUrl);

    if (visited.has(currentUrl)) {
      continue;
    }

    visited.add(currentUrl);

    const page = await fetchPage(currentUrl);

    if (!page) {
      continue;
    }

    if (new URL(page.url).origin !== origin) {
      continue;
    }

    pages.push(page);

    const prioritizedLinks = page.links
      .map((link) => ({
        link,
        priority: getLinkPriority(link),
      }))
      .sort((a, b) => b.priority - a.priority);

    for (const { link } of prioritizedLinks) {
      if (
        visited.has(link) ||
        queued.has(link) ||
        pages.length + queue.length >= MAX_PAGES
      ) {
        continue;
      }

      queue.push(link);
      queued.add(link);
    }
  }

  return pages;
}
