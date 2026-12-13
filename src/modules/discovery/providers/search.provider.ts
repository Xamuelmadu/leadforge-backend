import type {
  DiscoveryProvider,
  DiscoveredBusiness,
} from "../discovery.provider.js";

import type {
  DiscoveryRequest,
} from "../discovery.schemas.js";

import { env } from "../../../config/env.js";
import { getDiscoveryMapping } from "../taxonomy/discovery-mappings.js";

interface NominatimResult {
  display_name: string;
  boundingbox: [string, string, string, string];
}

interface OverpassElement {
  type: "node" | "way" | "relation";
  id: number;
  tags?: Record<string, string>;
}

interface OverpassResponse {
  elements: OverpassElement[];
}

const INDUSTRY_TAGS: Record<string, string[]> = {
  restaurant: ['["amenity"="restaurant"]'],
  restaurants: ['["amenity"="restaurant"]'],
  hotel: ['["tourism"="hotel"]'],
  hotels: ['["tourism"="hotel"]'],
  dentist: ['["healthcare"="dentist"]'],
  dentists: ['["healthcare"="dentist"]'],
  pharmacy: ['["amenity"="pharmacy"]'],
  pharmacies: ['["amenity"="pharmacy"]'],
  supermarket: ['["shop"="supermarket"]'],
  supermarkets: ['["shop"="supermarket"]'],
  bakery: ['["shop"="bakery"]'],
  bakeries: ['["shop"="bakery"]'],
  lawyer: ['["office"="lawyer"]'],
  lawyers: ['["office"="lawyer"]'],
  law: ['["office"="lawyer"]'],
  accountant: ['["office"="accountant"]'],
  accountants: ['["office"="accountant"]'],
  accounting: ['["office"="accountant"]'],
  cleaning: ['["office"="cleaning"]'],
};

const REGIONAL_OVERPASS_ENDPOINTS = {
  africa: "https://ovp.dresel.systems/api-af/interpreter",
  northAmerica: "https://ovp.dresel.systems/api-na/interpreter",
  europe: "https://ovp.dresel.systems/api/interpreter",
};

const AFRICAN_COUNTRIES = new Set([
  "algeria", "angola", "benin", "botswana", "burkina faso",
  "burundi", "cabo verde", "cape verde", "cameroon",
  "central african republic", "chad", "comoros", "congo",
  "democratic republic of the congo", "djibouti", "egypt",
  "equatorial guinea", "eritrea", "eswatini", "ethiopia",
  "gabon", "gambia", "ghana", "guinea", "guinea-bissau",
  "ivory coast", "cote d'ivoire", "kenya", "lesotho",
  "liberia", "libya", "madagascar", "malawi", "mali",
  "mauritania", "mauritius", "morocco", "mozambique",
  "namibia", "niger", "nigeria", "rwanda",
  "sao tome and principe", "senegal", "seychelles",
  "sierra leone", "somalia", "south africa", "south sudan",
  "sudan", "tanzania", "togo", "tunisia", "uganda",
  "zambia", "zimbabwe",
]);

const EUROPEAN_COUNTRIES = new Set([
  "albania", "andorra", "austria", "belarus", "belgium",
  "bosnia and herzegovina", "bulgaria", "croatia", "cyprus",
  "czechia", "czech republic", "denmark", "estonia",
  "finland", "france", "germany", "greece", "hungary",
  "iceland", "ireland", "italy", "kosovo", "latvia",
  "liechtenstein", "lithuania", "luxembourg", "malta",
  "moldova", "monaco", "montenegro", "netherlands",
  "north macedonia", "norway", "poland", "portugal",
  "romania", "russia", "san marino", "serbia", "slovakia",
  "slovenia", "spain", "sweden", "switzerland",
  "ukraine", "united kingdom", "uk", "vatican city",
]);

const NORTH_AMERICAN_COUNTRIES = new Set([
  "united states",
  "united states of america",
  "usa",
  "us",
]);

function getRegionalOverpassEndpoint(country: string): string {
  const normalized = country
    .trim()
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/\s+/g, " ");

  if (AFRICAN_COUNTRIES.has(normalized)) {
    return REGIONAL_OVERPASS_ENDPOINTS.africa;
  }

  if (EUROPEAN_COUNTRIES.has(normalized)) {
    return REGIONAL_OVERPASS_ENDPOINTS.europe;
  }

  if (NORTH_AMERICAN_COUNTRIES.has(normalized)) {
    return REGIONAL_OVERPASS_ENDPOINTS.northAmerica;
  }

  throw new Error(
    `Country "${country}" is not currently supported by regional OpenStreetMap discovery.`
  );
}

const locationCache = new Map<string, NominatimResult>();

let nextNominatimRequestAt = 0;

async function waitForNominatimSlot(): Promise<void> {
  const now = Date.now();

  const wait = Math.max(
    0,
    nextNominatimRequestAt - now
  );

  nextNominatimRequestAt =
    Math.max(now, nextNominatimRequestAt) + 1000;

  if (wait > 0) {
    await new Promise((resolve) =>
      setTimeout(resolve, wait)
    );
  }
}

function normalizeDomain(
  website?: string
): string | undefined {
  if (!website) return undefined;

  try {
    const normalized = website.startsWith("http")
      ? website
      : `https://${website}`;

    return new URL(normalized).hostname
      .replace(/^www\./, "")
      .toLowerCase();
  } catch {
    return undefined;
  }
}

function getIndustryTags(industry: string): string[] {
  return getDiscoveryMapping(industry)?.osmTags ?? [];
}

async function resolveLocation(
  request: DiscoveryRequest
): Promise<NominatimResult> {
  if (!request.city && !request.state) {
    throw new Error(
      "Please provide a city or state for business discovery. Searching an entire country is not supported."
    );
  }

  const location = [
    request.city,
    request.state,
    request.country,
  ]
    .filter(Boolean)
    .join(", ");

  const cacheKey = location.toLowerCase();
  const cached = locationCache.get(cacheKey);

  if (cached) return cached;

  await waitForNominatimSlot();

  const url = new URL(
    "https://nominatim.openstreetmap.org/search"
  );

  url.searchParams.set("q", location);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");

  const response = await fetch(url, {
    headers: {
      "User-Agent": env.OSM_USER_AGENT,
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error(
      `Location lookup failed: HTTP ${response.status}`
    );
  }

  const results =
    await response.json() as NominatimResult[];

  if (!results.length) {
    throw new Error(`Location not found: ${location}`);
  }

  const result = results[0];
  locationCache.set(cacheKey, result);

  return result;
}

function buildOverpassQuery(
  tags: string[],
  boundingBox: string,
  limit: number
): string {
  const selectors = tags
    .map(
      (tag) => `
        nwr${tag}(${boundingBox});
      `
    )
    .join("\n");

  return `
    [out:json][timeout:30];
    (
      ${selectors}
    );
    out center tags ${limit};
  `;
}

async function fetchFromOverpass(
  endpoint: string,
  query: string
): Promise<OverpassResponse> {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": env.OSM_USER_AGENT,
    },
    body: new URLSearchParams({
      data: query,
    }),
    signal: AbortSignal.timeout(25000),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const responseText = await response.text();

  try {
    const data = JSON.parse(responseText) as OverpassResponse;

    if (!Array.isArray(data.elements)) {
      throw new Error("Invalid Overpass response format.");
    }

    return data;
  } catch {
    throw new Error("Overpass returned invalid JSON.");
  }
}

async function searchOverpass(
  query: string,
  endpoint: string
): Promise<OverpassResponse> {
  console.info(
    `Using regional OpenStreetMap Overpass endpoint: ${endpoint}`
  );

  try {
    const result = await fetchFromOverpass(endpoint, query);

    console.info(
      `Overpass discovery succeeded using ${endpoint}.`
    );

    return result;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown error";

    console.error(
      `Regional Overpass discovery failed: ${endpoint}. ${message}`
    );

    throw new Error(
      `OpenStreetMap discovery failed for this region: ${message}`
    );
  }
}

export class OpenStreetMapProvider
  implements DiscoveryProvider
{
  name = "OpenStreetMap";

  async search(
    request: DiscoveryRequest
  ): Promise<DiscoveredBusiness[]> {
    const tags = getIndustryTags(request.industry);

    if (!tags.length) {
      throw new Error(
        `Industry "${request.industry}" is not supported yet.`
      );
    }

    const location = await resolveLocation(request);

    const [south, north, west, east] =
      location.boundingbox;

    const boundingBox = [
      south,
      west,
      north,
      east,
    ].join(",");

    const target = Math.min(
      Math.max(request.targetLeads, 1),
      500
    );

    const query = buildOverpassQuery(
      tags,
      boundingBox,
      target
    );

    const endpoint = getRegionalOverpassEndpoint(request.country);
    const data = await searchOverpass(query, endpoint);

    const seen = new Set<string>();

    const businesses: DiscoveredBusiness[] =
      data.elements
        .filter((element) => element.tags?.name)
        .filter((element) => {
          const identity =
            `${element.type}/${element.id}`;

          if (seen.has(identity)) return false;

          seen.add(identity);
          return true;
        })
        .map((element) => {
          const tags = element.tags ?? {};

          const website =
            tags.website ??
            tags["contact:website"];

          const address = [
            tags["addr:housenumber"],
            tags["addr:street"],
          ]
            .filter(Boolean)
            .join(" ");

          return {
            name: tags.name!,
            website,
            websiteDomain: normalizeDomain(website),
            phone:
              tags.phone ??
              tags["contact:phone"],
            address: address || undefined,
            city: tags["addr:city"] ?? request.city,
            state: tags["addr:state"] ?? request.state,
            country:
              tags["addr:country"] ?? request.country,
            sourceName: "OpenStreetMap",
            sourceUrl:
              `https://www.openstreetmap.org/${element.type}/${element.id}`,
          };
        });

    return businesses.slice(0, target);
  }
}

