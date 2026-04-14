"use client";

import type {
  SearchItemDTO,
  SearchResponseDTO,
  VenuePinDTO,
} from "@/lib/searchTypes";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  MapContainer,
  Marker,
  Popup,
  TileLayer,
  useMap,
} from "react-leaflet";

const LONDON_CENTER: L.LatLngExpression = [51.5074, -0.1278];
const DEFAULT_ZOOM = 11;

/** Example topics — tuned for Europeana + London museum holdings. */
const SUGGESTED_SEARCHES = [
  "Ancient Egypt",
  "Japanese prints",
  "Victorian fashion",
  "World War II",
  "Pre-Raphaelite",
  "Medieval manuscript",
  "Ceramics",
  "Photography",
  "Renaissance portrait",
  "Islamic art",
] as const;

function fixLeafletDefaultIcons() {
  const proto = L.Icon.Default.prototype as unknown as { _getIconUrl?: string };
  delete proto._getIconUrl;
  L.Icon.Default.mergeOptions({
    iconRetinaUrl:
      "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
    iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
    shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
  });
}

function FitBounds({ pins }: { pins: VenuePinDTO[] }) {
  const map = useMap();
  useEffect(() => {
    if (pins.length === 0) {
      map.setView(LONDON_CENTER, DEFAULT_ZOOM);
      return;
    }
    const bounds = L.latLngBounds(pins.map((p) => [p.lat, p.lng] as L.LatLngTuple));
    map.fitBounds(bounds, { padding: [48, 48], maxZoom: 14 });
  }, [map, pins]);
  return null;
}

function PinIcon(count: number) {
  return L.divIcon({
    className: "findinspo-marker-wrap",
    html: `<div class="findinspo-marker"><span class="findinspo-marker-count">${count}</span></div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 34],
    popupAnchor: [0, -28],
  });
}

export default function ExploreMap() {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<SearchResponseDTO | null>(null);
  const [selectedItem, setSelectedItem] = useState<{
    venueName: string;
    item: SearchItemDTO;
  } | null>(null);

  useEffect(() => {
    fixLeafletDefaultIcons();
  }, []);

  const pins = useMemo(() => data?.pins ?? [], [data?.pins]);

  const icons = useMemo(() => {
    const m = new Map<string, L.DivIcon>();
    for (const p of pins) {
      m.set(p.id, PinIcon(p.items.length));
    }
    return m;
  }, [pins]);

  const runSearch = useCallback(async (qRaw: string) => {
    const q = qRaw.trim();
    if (q.length < 2) {
      setError("Enter at least 2 characters.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
      const json = (await res.json()) as
        | SearchResponseDTO
        | { error?: string };
      if (!res.ok) {
        setData(null);
        setError(
          "error" in json && json.error
            ? json.error
            : `Request failed (${res.status})`,
        );
        return;
      }
      setData(json as SearchResponseDTO);
      if ((json as SearchResponseDTO).matchedVenueCount === 0) {
        setError(
          "No results matched our London venue list. Try another topic or add aliases in src/data/venues.ts.",
        );
      } else {
        setError(null);
      }
    } catch {
      setData(null);
      setError("Network error. Try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  const onSearch = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      void runSearch(query);
    },
    [query, runSearch],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="shrink-0 border-b border-zinc-200 bg-white/95 px-4 py-3 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
              FindInspo
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              London — explore Europeana objects pinned to cultural venues
            </p>
          </div>
          <form
            onSubmit={onSearch}
            className="flex w-full gap-2 sm:w-auto sm:max-w-md sm:flex-1"
          >
            <input
              type="search"
              name="q"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Topic, artist, era…"
              className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none ring-zinc-400 placeholder:text-zinc-400 focus:ring-2 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              autoComplete="off"
              enterKeyHint="search"
            />
            <button
              type="submit"
              disabled={loading}
              className="shrink-0 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
            >
              {loading ? "…" : "Search"}
            </button>
          </form>
        </div>
        <div className="mx-auto mt-3 w-full max-w-3xl">
          <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-zinc-400 dark:text-zinc-500">
            Try searching
          </p>
          <div className="flex flex-wrap gap-1.5">
            {SUGGESTED_SEARCHES.map((term) => (
              <button
                key={term}
                type="button"
                disabled={loading}
                onClick={() => {
                  setQuery(term);
                  void runSearch(term);
                }}
                className="rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs text-zinc-700 transition hover:border-zinc-300 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-600 dark:hover:bg-zinc-800"
              >
                {term}
              </button>
            ))}
          </div>
        </div>
        {error ? (
          <p
            className="mx-auto mt-2 max-w-3xl text-xs text-amber-800 dark:text-amber-200"
            role="status"
          >
            {error}
          </p>
        ) : null}
        {data && !error ? (
          <div className="mx-auto mt-2 max-w-3xl space-y-2 text-xs text-zinc-500 dark:text-zinc-400">
            <p>
              <span className="font-medium text-zinc-600 dark:text-zinc-300">
                {data.matchedVenueCount}
              </span>{" "}
              venue
              {data.matchedVenueCount === 1 ? "" : "s"} ·{" "}
              <span className="font-medium text-zinc-600 dark:text-zinc-300">
                {data.matchedItemCount}
              </span>{" "}
              pinned object
              {data.matchedItemCount === 1 ? "" : "s"} · Europeana merged{" "}
              <span className="font-medium text-zinc-600 dark:text-zinc-300">
                {data.totalEuropeanaItems}
              </span>{" "}
              unique record
              {data.totalEuropeanaItems === 1 ? "" : "s"}
              {data.unmatchedItemCount > 0 ? (
                <>
                  {" "}
                  ·{" "}
                  <span className="text-amber-700 dark:text-amber-300">
                    {data.unmatchedItemCount} not mapped
                  </span>{" "}
                  to a curated venue
                </>
              ) : null}
            </p>
            {data.europeanaQueriesUsed &&
            data.europeanaQueriesUsed.length > 0 ? (
              <details className="rounded-md border border-zinc-200 bg-zinc-50/80 px-2 py-1.5 dark:border-zinc-800 dark:bg-zinc-900/50">
                <summary className="cursor-pointer text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  Europeana queries used ({data.europeanaQueriesUsed.length})
                </summary>
                <ul className="mt-1.5 list-inside list-disc space-y-0.5 font-mono text-[10px] text-zinc-500 dark:text-zinc-500">
                  {data.europeanaQueriesUsed.map((q) => (
                    <li key={q} className="break-all">
                      {q}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            {data.unmatchedProviderSample &&
            data.unmatchedProviderSample.length > 0 ? (
              <details className="rounded-md border border-amber-200/80 bg-amber-50/50 px-2 py-1.5 dark:border-amber-900/50 dark:bg-amber-950/20">
                <summary className="cursor-pointer text-[11px] font-medium text-amber-900 dark:text-amber-200">
                  Not pinned — sample data providers (for alias tuning)
                </summary>
                <ul className="mt-1.5 list-inside list-disc space-y-0.5 text-[11px] text-amber-900/90 dark:text-amber-100/90">
                  {data.unmatchedProviderSample.map((label) => (
                    <li key={label} className="break-all">
                      {label}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        ) : null}
      </header>

      <div className="relative min-h-[50vh] flex-1">
        <MapContainer
          center={LONDON_CENTER}
          zoom={DEFAULT_ZOOM}
          className="absolute inset-0 z-0 size-full"
          scrollWheelZoom
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FitBounds pins={pins} />
          {pins.map((pin) => (
            <Marker
              key={pin.id}
              position={[pin.lat, pin.lng]}
              icon={icons.get(pin.id) ?? PinIcon(pin.items.length)}
            >
              <Popup className="findinspo-popup" maxWidth={320}>
                <div className="min-w-[260px] max-w-[300px]">
                  <h2 className="mb-2 border-b border-zinc-200 pb-1 text-sm font-semibold text-zinc-900">
                    {pin.name}
                  </h2>
                  <ul className="max-h-64 space-y-2 overflow-y-auto pr-1">
                    {pin.items.map((item) => (
                      <li key={item.europeanaId}>
                        <button
                          type="button"
                          onClick={() => setSelectedItem({ venueName: pin.name, item })}
                          className="flex w-full gap-2 rounded-md p-1 text-left text-zinc-900 transition hover:bg-zinc-100"
                        >
                          <div className="relative size-14 shrink-0 overflow-hidden rounded bg-zinc-200">
                            {item.thumbnailUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={item.thumbnailUrl}
                                alt=""
                                className="size-full object-cover"
                                loading="lazy"
                              />
                            ) : (
                              <span className="flex size-full items-center justify-center text-[10px] text-zinc-500">
                                No image
                              </span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="line-clamp-2 text-xs font-medium text-zinc-900">
                              {item.title}
                            </p>
                            {item.type ? (
                              <p className="mt-0.5 text-[10px] uppercase tracking-wide text-zinc-500">
                                {item.type}
                              </p>
                            ) : null}
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>
      {selectedItem ? (
        <aside className="shrink-0 border-t border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950">
          <div className="mx-auto flex w-full max-w-3xl items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                {selectedItem.venueName}
              </p>
              <h3 className="mt-0.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {selectedItem.item.title}
              </h3>
              <div className="mt-1 flex flex-wrap gap-2 text-xs text-zinc-600 dark:text-zinc-300">
                {selectedItem.item.type ? (
                  <span className="rounded-full bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">
                    {selectedItem.item.type}
                  </span>
                ) : null}
                <span className="rounded-full bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">
                  {selectedItem.item.providerLabel}
                </span>
              </div>
              <div className="mt-2">
                <a
                  href={selectedItem.item.europeanaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-medium text-zinc-700 underline decoration-zinc-400 underline-offset-2 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100"
                >
                  Open full record on Europeana
                </a>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedItem(null)}
              className="shrink-0 rounded-md border border-zinc-200 px-2 py-1 text-xs text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
            >
              Close
            </button>
          </div>
        </aside>
      ) : null}

      <style jsx global>{`
        .findinspo-marker-wrap {
          background: transparent !important;
          border: none !important;
        }
        .findinspo-marker {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 36px;
          height: 36px;
          border-radius: 9999px;
          background: #18181b;
          color: #fafafa;
          font-size: 13px;
          font-weight: 600;
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
          border: 2px solid #fff;
        }
        .findinspo-marker-count {
          line-height: 1;
        }
        .leaflet-popup-content-wrapper {
          border-radius: 10px;
        }
        .findinspo-popup .leaflet-popup-content-wrapper {
          background: #ffffff;
          color: #111827;
        }
        .findinspo-popup .leaflet-popup-tip {
          background: #ffffff;
        }
        .findinspo-popup .leaflet-popup-content {
          margin: 10px 12px;
          color: #111827;
        }
        .findinspo-popup .leaflet-popup-content * {
          color: inherit;
        }
      `}</style>
    </div>
  );
}
