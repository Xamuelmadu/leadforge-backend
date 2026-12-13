
import { findIndustry } from "./industries.js";

export function getDiscoveryMapping(industry: string) {
  const definition = findIndustry(industry);

  if (!definition) {
    return null;
  }

  return {
    id: definition.id,
    name: definition.name,
    category: definition.category,
    osmTags: definition.discovery.osm,
    webKeywords: definition.discovery.web,
    providers: [
      ...(definition.discovery.osm.length ? ["OPENSTREETMAP"] : []),
      ...(definition.discovery.web.length ? ["WEB_SEARCH"] : []),
    ],
  };
}
