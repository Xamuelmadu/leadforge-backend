
import { INDUSTRIES, normalizeIndustry } from "./industries.js";

export const INDUSTRY_ALIASES = new Map<string, string>();

for (const industry of INDUSTRIES) {
  INDUSTRY_ALIASES.set(normalizeIndustry(industry.id), industry.id);
  INDUSTRY_ALIASES.set(normalizeIndustry(industry.name), industry.id);

  for (const alias of industry.aliases) {
    INDUSTRY_ALIASES.set(normalizeIndustry(alias), industry.id);
  }
}

export function resolveIndustryId(value: string): string | undefined {
  return INDUSTRY_ALIASES.get(normalizeIndustry(value));
}
