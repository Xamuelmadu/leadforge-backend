import type { DiscoveryRequest } from "./discovery.schemas.js";

export interface DiscoveredBusiness {
  name: string;
  website?: string;
  websiteDomain?: string;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  sourceName: string;
  sourceUrl: string;
}

export interface DiscoveryProvider {
  name: string;

  search(
    request: DiscoveryRequest
  ): Promise<DiscoveredBusiness[]>;
}