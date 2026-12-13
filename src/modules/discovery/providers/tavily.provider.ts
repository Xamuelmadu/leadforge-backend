
import { env } from "../../../config/env.js";
import type {
  DiscoveryProvider,
  DiscoveredBusiness,
} from "../discovery.provider.js";
import type { DiscoveryRequest } from "../discovery.schemas.js";
import { getDiscoveryMapping } from "../taxonomy/discovery-mappings.js";

interface TavilyResult {
  title: string;
  url: string;
  content: string;
  score: number;
}

interface TavilyResponse {
  results: TavilyResult[];
}

function normalizeDomain(website: string): string | undefined {
  try {
    return new URL(website).hostname
      .replace(/^www\./, "")
      .toLowerCase();
  } catch {
    return undefined;
  }
}

function extractBusinessName(title: string, website: string): string {
  const cleaned = title
    .replace(/\s*[|–—-]\s*.+$/, "")
    .replace(/\s*:\s*.+$/, "")
    .trim();

  if (cleaned.length >= 2) {
    return cleaned.slice(0, 180);
  }

  return normalizeDomain(website) ?? title;
}

export class TavilyProvider implements DiscoveryProvider {
  name = "Tavily Web Search";

  async search(
    request: DiscoveryRequest
  ): Promise<DiscoveredBusiness[]> {
    if (!env.TAVILY_API_KEY) {
      throw new Error(
        "TAVILY_API_KEY is not configured. Add your Tavily API key to enable web discovery."
      );
    }

    const mapping = getDiscoveryMapping(request.industry);

    if (!mapping || !mapping.webKeywords.length) {
      throw new Error(
        `Industry "${request.industry}" does not have a web discovery mapping yet.`
      );
    }

    const location = [
      request.city,
      request.state,
      request.country,
    ]
      .filter(Boolean)
      .join(", ");

    const businessTypes = mapping.webKeywords.join(" OR ");

    const query =
      `Find real ${businessTypes} businesses in ${location}. ` +
      "Return individual company websites, not general informational articles. " +
      "Prioritize official business websites.";

    const response = await fetch(
      "https://api.tavily.com/search",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          api_key: env.TAVILY_API_KEY,
          query,
          search_depth: "basic",
          topic: "general",
          max_results: Math.min(
            Math.max(request.targetLeads, 1),
            20
          ),
          include_answer: false,
          include_raw_content: false,
        }),
        signal: AbortSignal.timeout(30000),
      }
    );

    if (!response.ok) {
      const errorText = await response.text();

      console.error(
        `Tavily API error: HTTP ${response.status}`,
        errorText.slice(0, 500)
      );

      throw new Error(
        `Tavily search failed with HTTP ${response.status}.`
      );
    }

    const data = await response.json() as TavilyResponse;

    if (!Array.isArray(data.results)) {
      throw new Error("Tavily returned an invalid response.");
    }

    const seenDomains = new Set<string>();

    const businesses: DiscoveredBusiness[] = [];

    for (const result of data.results) {
      if (!result.url || !result.title) continue;

      let website: string;

      try {
        const parsed = new URL(result.url);

        if (!["http:", "https:"].includes(parsed.protocol)) {
          continue;
        }

        website = parsed.origin;
      } catch {
        continue;
      }

      const websiteDomain = normalizeDomain(website);

      if (!websiteDomain || seenDomains.has(websiteDomain)) {
        continue;
      }

      seenDomains.add(websiteDomain);

      businesses.push({
        name: extractBusinessName(
          result.title,
          website
        ),
        website,
        websiteDomain,
        city: request.city,
        state: request.state,
        country: request.country,
        sourceName: "Tavily",
        sourceUrl: result.url,
      });
    }

    return businesses.slice(0, request.targetLeads);
  }
}
