import type { DiscoveryRequest } from "../discovery.schemas.js";
import type {
  DiscoveredBusiness,
  DiscoveryProvider,
} from "../discovery.provider.js";
import { env } from "../../../config/env.js";

const GOOGLE_PLACES_URL =
  "https://places.googleapis.com/v1/places:searchText";

const FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.websiteUri",
  "places.nationalPhoneNumber",
  "places.googleMapsUri",
  "nextPageToken",
].join(",");

interface GooglePlace {
  id?: string;
  displayName?: {
    text?: string;
  };
  formattedAddress?: string;
  websiteUri?: string;
  nationalPhoneNumber?: string;
  googleMapsUri?: string;
}

interface GooglePlacesResponse {
  places?: GooglePlace[];
  nextPageToken?: string;
  error?: {
    message?: string;
    status?: string;
  };
}

export class GooglePlacesProvider implements DiscoveryProvider {
  name = "Google Places";

  async search(
    request: DiscoveryRequest
  ): Promise<DiscoveredBusiness[]> {
    const apiKey = env.GOOGLE_PLACES_API_KEY;

    if (!apiKey) {
      throw new Error(
        "GOOGLE_PLACES_API_KEY is not configured."
      );
    }

    const location = [
      request.city,
      request.state,
      request.country,
    ]
      .filter(Boolean)
      .join(", ");

    const textQuery = `${request.industry} businesses in ${location}`;

    const results: DiscoveredBusiness[] = [];
    const seen = new Set<string>();

    let pageToken: string | undefined;

    // Google Text Search supports up to 60 results across pages.
    const maximumResults = Math.min(request.targetLeads, 60);
    const maximumPages = 3;

    for (let page = 0; page < maximumPages; page++) {
      const body: {
        textQuery: string;
        pageSize: number;
        pageToken?: string;
      } = {
        textQuery,
        pageSize: 20,
      };

      if (pageToken) {
        body.pageToken = pageToken;
      }

      const response = await fetch(GOOGLE_PLACES_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": apiKey,
          "X-Goog-FieldMask": FIELD_MASK,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20000),
      });

      const data =
        (await response.json()) as GooglePlacesResponse;

      if (!response.ok) {
        throw new Error(
          `Google Places API failed (${response.status}): ${
            data.error?.message ?? response.statusText
          }`
        );
      }

      for (const place of data.places ?? []) {
        const name = place.displayName?.text?.trim();

        if (!name) {
          continue;
        }

        const identity =
          place.id ??
          `${name.toLowerCase()}|${place.formattedAddress ?? ""}`;

        if (seen.has(identity)) {
          continue;
        }

        seen.add(identity);

        let website: string | undefined;
        let websiteDomain: string | undefined;

        if (place.websiteUri) {
          website = place.websiteUri;

          try {
            websiteDomain = new URL(website).hostname
              .replace(/^www\./, "")
              .toLowerCase();
          } catch {
            websiteDomain = undefined;
          }
        }

        const sourceUrl =
          place.googleMapsUri ??
          (place.id
            ? `https://www.google.com/maps/search/?api=1&query_place_id=${encodeURIComponent(place.id)}`
            : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}`);

        results.push({
          name,
          website,
          websiteDomain,
          phone: place.nationalPhoneNumber,
          address: place.formattedAddress,
          city: request.city,
          state: request.state,
          country: request.country,
          sourceName: this.name,
          sourceUrl,
        });

        if (results.length >= maximumResults) {
          break;
        }
      }

      if (
        results.length >= maximumResults ||
        !data.nextPageToken
      ) {
        break;
      }

      pageToken = data.nextPageToken;
    }

    return results;
  }
}
