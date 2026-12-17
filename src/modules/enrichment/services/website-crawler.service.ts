
import { load } from "cheerio";
import dns from "node:dns/promises";
import net from "node:net";
import ipaddr from "ipaddr.js";
import { Agent, request } from "undici";

export interface CrawledPage {
  url: string;
  title: string;
  text: string;
  html: string;
  links: string[];
}

const MAX_PAGES = 15;
const MAX_HTML_SIZE = 2_000_000;
const REQUEST_TIMEOUT = 15_000;
const MAX_REDIRECTS = 5;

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

const USER_AGENT =
  "Mozilla/5.0 (compatible; LeadForgeBot/1.0; +https://leadforge.app)";

interface ValidatedAddress {
  address: string;
  family: number;
}

function isPublicIp(address: string): boolean {
  try {
    const parsed = ipaddr.process(address);

    // Only globally routable unicast addresses are accepted.
    return parsed.range() === "unicast";
  } catch {
    return false;
  }
}

async function resolvePublicAddresses(
  hostname: string
): Promise<ValidatedAddress[]> {
  const normalizedHostname = hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "");

  if (
    !normalizedHostname ||
    normalizedHostname === "localhost" ||
    normalizedHostname.endsWith(".localhost") ||
    normalizedHostname.endsWith(".local") ||
    normalizedHostname.endsWith(".internal") ||
    normalizedHostname === "metadata.google.internal"
  ) {
    throw new Error("Local or internal hostnames are not permitted.");
  }

  // IP literals do not need DNS resolution.
  const literalFamily = net.isIP(normalizedHostname);

  if (literalFamily) {
    if (!isPublicIp(normalizedHostname)) {
      throw new Error("Non-public IP address rejected.");
    }

    return [
      {
        address: normalizedHostname,
        family: literalFamily,
      },
    ];
  }

  const resolved = await dns.lookup(normalizedHostname, {
    all: true,
    verbatim: true,
  });

  if (resolved.length === 0) {
    throw new Error("Hostname did not resolve to an IP address.");
  }

  // Reject the entire hostname if even one result is non-public.
  if (
    resolved.some((entry) => !isPublicIp(entry.address))
  ) {
    throw new Error(
      "Hostname resolves to a private or reserved IP address."
    );
  }

  return resolved.map((entry) => ({
    address: entry.address,
    family: entry.family,
  }));
}

async function createPinnedAgent(
  url: URL
): Promise<Agent> {
  const expectedHostname = url.hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "");

  const validatedAddresses =
    await resolvePublicAddresses(expectedHostname);

  // This lookup callback never performs a new DNS query.
  // It returns only addresses validated above.
  return new Agent({
    connect: {
      lookup: (hostname, options, callback) => {
        const requestedHostname = hostname
          .toLowerCase()
          .replace(/^\[|\]$/g, "");

        if (requestedHostname !== expectedHostname) {
          callback(
            new Error("Unexpected hostname in connection request."),
            "",
            0
          );
          return;
        }

        if (options.all) {
          callback(null, validatedAddresses);
          return;
        }

        const selected = validatedAddresses[0];

        callback(
          null,
          selected.address,
          selected.family
        );
      },
    },
  });
}

function normalizeUrl(
  value: string,
  baseUrl: string
): string | null {
  try {
    const url = new URL(value, baseUrl);

    url.hash = "";

    if (!["http:", "https:"].includes(url.protocol)) {
      return null;
    }

    // Do not crawl URLs containing embedded credentials.
    if (url.username || url.password) {
      return null;
    }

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

function extractPage(
  html: string,
  url: string
): CrawledPage | null {
  if (
    !html ||
    Buffer.byteLength(html, "utf8") > MAX_HTML_SIZE
  ) {
    return null;
  }

  const $ = load(html);

  $("script, style, noscript, svg, iframe").remove();

  const title = $("title").first().text().trim();

  const text = $("body")
    .text()
    .replace(/\s+/g, " ")
    .trim();

  const linkScores = new Map<string, number>();

  $("a[href]").each((_, element) => {
    const href = $(element).attr("href");

    if (!href) return;

    const normalized = normalizeUrl(href, url);

    if (!normalized) return;

    const link = new URL(normalized);
    const base = new URL(url);

    if (link.origin !== base.origin) return;

    const anchorText = [
      $(element).text(),
      $(element).attr("aria-label") ?? "",
      $(element).attr("title") ?? "",
    ].join(" ");

    if (!isRelevantPage(normalized, anchorText)) {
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
    url,
    title,
    text,
    html,
    links,
  };
}

function getHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string
): string {
  const value = headers[name.toLowerCase()];

  return Array.isArray(value)
    ? value[0] ?? ""
    : value ?? "";
}

async function readLimitedBody(
  body: AsyncIterable<Uint8Array>,
  maxBytes: number
): Promise<string> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of body) {
    const buffer = Buffer.from(chunk);

    totalBytes += buffer.length;

    if (totalBytes > maxBytes) {
      throw new Error("Response exceeded the maximum allowed size.");
    }

    chunks.push(buffer);
  }

  return Buffer.concat(chunks).toString("utf8");
}

async function fetchHttpPage(
  url: string
): Promise<CrawledPage | null> {
  let currentUrl = url;

  for (
    let redirect = 0;
    redirect <= MAX_REDIRECTS;
    redirect++
  ) {
    let agent: Agent | null = null;
    const controller = new AbortController();

    const timeout = setTimeout(
      () => controller.abort(),
      REQUEST_TIMEOUT
    );

    try {
      const parsedUrl = new URL(currentUrl);

      if (
        !["http:", "https:"].includes(parsedUrl.protocol) ||
        parsedUrl.username ||
        parsedUrl.password
      ) {
        throw new Error("Unsafe URL rejected.");
      }

      agent = await createPinnedAgent(parsedUrl);

      const response = await request(currentUrl, {
        method: "GET",
        dispatcher: agent,
        signal: controller.signal,
        headers: {
          "user-agent": USER_AGENT,
          accept:
            "text/html,application/xhtml+xml,application/xml;q=0.9",
          "accept-language": "en-US,en;q=0.9",
          "cache-control": "no-cache",
        },
      });

      const status = response.statusCode;

      if ([301, 302, 303, 307, 308].includes(status)) {
        const location = getHeader(
          response.headers,
          "location"
        );

        await response.body.dump();

        if (!location || redirect === MAX_REDIRECTS) {
          throw new Error("Redirect limit reached or location missing.");
        }

        const nextUrl = normalizeUrl(
          location,
          currentUrl
        );

        if (!nextUrl) {
          throw new Error("Invalid redirect URL.");
        }

        const originalHostname = new URL(url).hostname
          .toLowerCase();

        const nextHostname = new URL(nextUrl).hostname
          .toLowerCase();

        if (nextHostname !== originalHostname) {
          throw new Error("External hostname redirect rejected.");
        }

        // The next loop iteration resolves and validates DNS again.
        currentUrl = nextUrl;
        continue;
      }

      if (status < 200 || status >= 300) {
        await response.body.dump();

        throw new Error(`HTTP ${status} returned by website.`);
      }

      const contentType = getHeader(
        response.headers,
        "content-type"
      ).toLowerCase();

      if (
        !contentType.includes("text/html") &&
        !contentType.includes("application/xhtml+xml")
      ) {
        await response.body.dump();

        throw new Error(
          `Unsupported content type: ${contentType}`
        );
      }

      const contentLength = Number(
        getHeader(response.headers, "content-length") || 0
      );

      if (
        Number.isFinite(contentLength) &&
        contentLength > MAX_HTML_SIZE
      ) {
        await response.body.dump();

        throw new Error("Website page exceeds maximum size.");
      }

      const html = await readLimitedBody(
        response.body,
        MAX_HTML_SIZE
      );

      const page = extractPage(html, currentUrl);

      if (!page || (!page.title && !page.text)) {
        throw new Error("Empty HTML content.");
      }

      return page;
    } catch (error) {
      console.warn(
        `[Crawler] HTTP request failed for ${currentUrl}:`,
        error instanceof Error ? error.message : error
      );

      return null;
    } finally {
      clearTimeout(timeout);

      if (agent) {
        try {
          await agent.close();
        } catch {
          // Do not let cleanup errors interrupt the crawler.
        }
      }
    }
  }

  return null;
}

export async function crawlBusinessWebsite(
  website: string
): Promise<CrawledPage[]> {
  const homepage = normalizeUrl(website, website);

  if (!homepage) {
    throw new Error("Invalid business website URL.");
  }

  const homepageUrl = new URL(homepage);

  if (
    !["http:", "https:"].includes(homepageUrl.protocol) ||
    homepageUrl.username ||
    homepageUrl.password
  ) {
    throw new Error("Invalid or unsafe business website URL.");
  }

  // Validate the homepage before beginning the crawl.
  try {
    await resolvePublicAddresses(homepageUrl.hostname);
  } catch {
    throw new Error("Invalid or unsafe business website URL.");
  }

  const origin = homepageUrl.origin;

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

    if (visited.has(currentUrl)) continue;

    visited.add(currentUrl);

    // HTTP-only transport: no unrestricted browser fallback.
    const page = await fetchHttpPage(currentUrl);

    if (!page) continue;

    if (new URL(page.url).origin !== origin) {
      continue;
    }

    pages.push(page);

    console.log(
      `[Crawler] Crawled ${pages.length}/${MAX_PAGES}: ${page.url}`
    );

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

      if (new URL(link).origin !== origin) {
        continue;
      }

      queue.push(link);
      queued.add(link);
    }
  }

  if (pages.length === 0) {
    throw new Error(
      "Website crawl failed: no accessible HTML pages were retrieved through the secure HTTP crawler."
    );
  }

  return pages;
}
