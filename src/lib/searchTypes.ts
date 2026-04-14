export type SearchItemDTO = {
  europeanaId: string;
  title: string;
  thumbnailUrl: string | null;
  type: string | null;
  europeanaUrl: string;
  providerLabel: string;
};

export type VenuePinDTO = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  items: SearchItemDTO[];
};

export type SearchResponseDTO = {
  query: string;
  /** Primary / first Europeana query (several may be merged). */
  europeanaQuery: string;
  /** All query strings that contributed to the merged result set. */
  europeanaQueriesUsed: string[];
  totalEuropeanaItems: number;
  matchedItemCount: number;
  matchedVenueCount: number;
  /** Items returned by Europeana that did not match any curated venue. */
  unmatchedItemCount: number;
  /** Most frequent `providerLabel` values among unmatched items (for alias tuning). */
  unmatchedProviderSample: string[];
  pins: VenuePinDTO[];
};
