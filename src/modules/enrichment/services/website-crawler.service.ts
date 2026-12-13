
import { load } from "cheerio";

export interface CrawledPage {
  url: string;
  title: string;
  text: string;
  html: string;
  links: string[];
}

const MAX_PAGES = 6;
const MAX_HTML_SIZE = 2_000_000;
const REQUEST_TIMEOUT = 12000;

const PAGE_KEYWORDS = [
  "contact",
  "about",
  "team",
  "staff",
  "company",
  "service",
  "support",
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

    if ([a, b, c, d].some((part) => part < 0 || part > 255)) {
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

    if (!isSafeUrl(url)) return null;

    return url.toString();
  } catch {
    return null;
  }
}

function isRelevantPage(url: string): boolean {
  const value = url.toLowerCase();

  return PAGE_KEYWORDS.some((keyword) =>
    value.includes(keyword)
  );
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

      for (let redirect = 0; redirect <= 3; redirect++) {
        const parsedUrl = new URL(currentUrl);

        if (!isSafeUrl(parsedUrl)) return null;

        response = await fetch(currentUrl, {
          method: "GET",
          redirect: "manual",
          signal: controller.signal,
          headers: {
            "User-Agent": "LeadForgeBot/1.0 (+business research)",
            Accept: "text/html,application/xhtml+xml",
          },
        });

        if ([301, 302, 303, 307, 308].includes(response.status)) {
          const location = response.headers.get("location");

          if (!location) return null;

          const nextUrl = normalizeUrl(location, currentUrl);

          if (!nextUrl) return null;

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

      if (!response?.ok) return null;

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

      if (Buffer.byteLength(html, "utf8") > MAX_HTML_SIZE) {
        return null;
      }

      const $ = load(html);

      $("script, style, noscript, svg, iframe").remove();

      const title = $("title").first().text().trim();

      const text = $("body")
        .text()
        .replace(/\s+/g, " ")
        .trim();

      const links: string[] = [];

      $("a[href]").each((_, element) => {
        const href = $(element).attr("href");

        if (!href) return;

        const normalized = normalizeUrl(href, currentUrl);

        if (!normalized) return;

        const base = new URL(url);
        const link = new URL(normalized);

        if (link.hostname !== base.hostname) return;

        if (!isRelevantPage(normalized)) return;

        if (!links.includes(normalized)) {
          links.push(normalized);
        }
      });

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
    throw new Error("Invalid or unsafe business website URL.");
  }

  const origin = new URL(homepage).origin;

  const visited = new Set<string>();
  const pages: CrawledPage[] = [];
  const queue = [homepage];

  while (queue.length > 0 && pages.length < MAX_PAGES) {
    const currentUrl = queue.shift()!;

    if (visited.has(currentUrl)) continue;

    visited.add(currentUrl);

    const page = await fetchPage(currentUrl);

    if (!page) continue;

    if (new URL(page.url).origin !== origin) continue;

    pages.push(page);

    for (const link of page.links) {
      if (
        !visited.has(link) &&
        !queue.includes(link) &&
        pages.length + queue.length < MAX_PAGES
      ) {
        queue.push(link);
      }
    }
  }

  return pages;
}
