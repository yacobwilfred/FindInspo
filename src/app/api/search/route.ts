import { LONDON_VENUES } from "@/data/venues";
import { searchEuropeanaMerged } from "@/lib/europeana";
import { matchVenue } from "@/lib/matchVenue";
import type { SearchItemDTO, SearchResponseDTO, VenuePinDTO } from "@/lib/searchTypes";
import { NextRequest, NextResponse } from "next/server";

const MAX_ITEMS_PER_VENUE = 16;
const UNMATCHED_SAMPLE_SIZE = 15;

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (q.length < 2) {
    return NextResponse.json(
      { error: "Query must be at least 2 characters." },
      { status: 400 },
    );
  }
  if (q.length > 200) {
    return NextResponse.json(
      { error: "Query is too long." },
      { status: 400 },
    );
  }

  const apiKey = process.env.EUROPEANA_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "Missing EUROPEANA_API_KEY. Add it to .env.local (see .env.example).",
      },
      { status: 503 },
    );
  }

  try {
    const { europeanaQuery, europeanaQueriesUsed, items } =
      await searchEuropeanaMerged(apiKey, q, {
        rowsPerPage: 100,
        pagesPerStrategy: 2,
      });

    const byVenue = new Map<
      string,
      { venue: (typeof LONDON_VENUES)[number]; items: SearchItemDTO[] }
    >();

    const unmatchedCounts = new Map<string, number>();
    let unmatchedItemCount = 0;

    for (const row of items) {
      const venue = matchVenue(row.matchText, LONDON_VENUES);
      if (!venue) {
        unmatchedItemCount += 1;
        unmatchedCounts.set(
          row.providerLabel,
          (unmatchedCounts.get(row.providerLabel) ?? 0) + 1,
        );
        continue;
      }

      const dto: SearchItemDTO = {
        europeanaId: row.europeanaId,
        title: row.title,
        thumbnailUrl: row.thumbnailUrl,
        type: row.type,
        europeanaUrl: row.europeanaUrl,
        providerLabel: row.providerLabel,
      };

      let bucket = byVenue.get(venue.id);
      if (!bucket) {
        bucket = { venue, items: [] };
        byVenue.set(venue.id, bucket);
      }
      if (bucket.items.length >= MAX_ITEMS_PER_VENUE) continue;
      if (bucket.items.some((x) => x.europeanaId === dto.europeanaId)) continue;
      bucket.items.push(dto);
    }

    const pins: VenuePinDTO[] = [...byVenue.values()]
      .map(({ venue, items: pinItems }) => ({
        id: venue.id,
        name: venue.name,
        lat: venue.lat,
        lng: venue.lng,
        items: pinItems,
      }))
      .filter((p) => p.items.length > 0)
      .sort((a, b) => b.items.length - a.items.length);

    const matchedItemCount = pins.reduce((n, p) => n + p.items.length, 0);

    const unmatchedProviderSample = [...unmatchedCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, UNMATCHED_SAMPLE_SIZE)
      .map(([label]) => label);

    const body: SearchResponseDTO = {
      query: q,
      europeanaQuery,
      europeanaQueriesUsed,
      totalEuropeanaItems: items.length,
      matchedItemCount,
      matchedVenueCount: pins.length,
      unmatchedItemCount,
      unmatchedProviderSample,
      pins,
    };

    return NextResponse.json(body);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Search failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
