import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

interface StickerPickerProps {
  onSelect: (stickerUrl: string) => void;
}

interface StickerItem {
  id: string;
  label: string;
  url: string;
}

interface MediaItem {
  id: string;
  label: string;
  url: string;
  previewUrl: string;
}

interface TenorMediaVariant {
  url?: string;
  preview?: string;
}

interface TenorResultMedia {
  gif?: TenorMediaVariant;
  tinygif?: TenorMediaVariant;
  gif_transparent?: TenorMediaVariant;
  tinygif_transparent?: TenorMediaVariant;
}

interface TenorResult {
  id?: string;
  title?: string;
  content_description?: string;
  media?: TenorResultMedia[];
}

interface TenorResponse {
  results?: TenorResult[];
  next?: string;
}

type PickerTab = "gifs" | "stickers";

const TENOR_API_KEY = import.meta.env.VITE_TENOR_API_KEY || "LIVDSRZULELA";
const TENOR_CLIENT_KEY = import.meta.env.VITE_TENOR_CLIENT_KEY || "lovechatty_web";
const TENOR_BASE_URL = "https://g.tenor.com/v1";
const PAGE_SIZE = 24;
const MAX_MEDIA_ITEMS = 180;

const STICKER_LIBRARY: StickerItem[] = [
  {
    id: "heart-sparkle",
    label: "Heart Sparkle",
    url: "https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/1f496.png",
  },
  {
    id: "smile",
    label: "Smile",
    url: "https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/1f60a.png",
  },
  {
    id: "party",
    label: "Party",
    url: "https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/1f973.png",
  },
  {
    id: "love-eyes",
    label: "Love Eyes",
    url: "https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/1f60d.png",
  },
  {
    id: "sparkles",
    label: "Sparkles",
    url: "https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/2728.png",
  },
  {
    id: "hug",
    label: "Hug",
    url: "https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/1f917.png",
  },
  {
    id: "fire",
    label: "Fire",
    url: "https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/1f525.png",
  },
  {
    id: "ok-hand",
    label: "OK",
    url: "https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/1f44c.png",
  },
];

const mapTenorResult = (item: TenorResult, isSticker: boolean): MediaItem | null => {
  const media = item.media?.[0];
  if (!media) {
    return null;
  }

  const url = isSticker
    ? media.gif_transparent?.url ||
      media.tinygif_transparent?.url ||
      media.gif?.url ||
      media.tinygif?.url ||
      ""
    : media.gif?.url || media.tinygif?.url || media.gif_transparent?.url || "";
  if (!url) {
    return null;
  }

  const previewUrl = isSticker
    ? media.tinygif_transparent?.url ||
      media.gif_transparent?.preview ||
      media.gif_transparent?.url ||
      media.tinygif?.url ||
      media.gif?.preview ||
      url
    : media.tinygif?.url ||
      media.gif?.preview ||
      media.gif?.url ||
      media.tinygif_transparent?.url ||
      url;

  return {
    id: item.id || `${url}-${Math.random()}`,
    label: item.title || item.content_description || (isSticker ? "Sticker" : "GIF"),
    url,
    previewUrl,
  };
};

const mergeMediaItems = (previous: MediaItem[], incoming: MediaItem[]) => {
  const deduped = new Map<string, MediaItem>();
  [...previous, ...incoming].forEach((item) => {
    deduped.set(item.id, item);
  });
  const merged = Array.from(deduped.values());
  if (merged.length <= MAX_MEDIA_ITEMS) {
    return merged;
  }
  return merged.slice(merged.length - MAX_MEDIA_ITEMS);
};

const StickerPicker = ({ onSelect }: StickerPickerProps) => {
  const [tab, setTab] = useState<PickerTab>("gifs");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [mediaItems, setMediaItems] = useState<MediaItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [providerError, setProviderError] = useState("");
  const [hasLoadedAtLeastOnce, setHasLoadedAtLeastOnce] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const loadMoreTriggerRef = useRef<HTMLDivElement | null>(null);
  const activeRequestIdRef = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 280);
    return () => {
      clearTimeout(timer);
    };
  }, [query]);

  const fetchProviderItems = useCallback(
    async (options?: { reset?: boolean; cursor?: string | null }) => {
      const reset = options?.reset ?? false;
      const cursor = options?.cursor || null;

      const isStickerTab = tab === "stickers";
      const hasSearch = debouncedQuery.length > 0;
      const endpoint = hasSearch ? "search" : "trending";
      const requestUrl = new URL(`${TENOR_BASE_URL}/${endpoint}`);
      requestUrl.searchParams.set("key", TENOR_API_KEY);
      requestUrl.searchParams.set("client_key", TENOR_CLIENT_KEY);
      requestUrl.searchParams.set("limit", String(PAGE_SIZE));
      requestUrl.searchParams.set("media_filter", "minimal");
      requestUrl.searchParams.set("contentfilter", "medium");
      requestUrl.searchParams.set("ar_range", "wide");
      if (hasSearch) {
        requestUrl.searchParams.set("q", debouncedQuery);
      }
      if (isStickerTab) {
        requestUrl.searchParams.set("searchfilter", "sticker");
      }
      if (!reset && cursor) {
        requestUrl.searchParams.set("pos", cursor);
      }

      const requestId = activeRequestIdRef.current + 1;
      activeRequestIdRef.current = requestId;

      if (reset) {
        setIsLoading(true);
        setProviderError("");
      } else {
        setIsLoadingMore(true);
      }

      try {
        const response = await fetch(requestUrl.toString());
        if (!response.ok) {
          throw new Error(`Provider error ${response.status}`);
        }

        const payload = (await response.json()) as TenorResponse;
        if (requestId !== activeRequestIdRef.current) {
          return;
        }

        const incomingItems = (payload.results || [])
          .map((item) => mapTenorResult(item, isStickerTab))
          .filter((item): item is MediaItem => Boolean(item));

        setMediaItems((previous) =>
          reset ? mergeMediaItems([], incomingItems) : mergeMediaItems(previous, incomingItems),
        );

        const nextToken = (payload.next || "").trim();
        const hasNextPage = Boolean(nextToken) && incomingItems.length > 0;
        setNextCursor(hasNextPage ? nextToken : null);
        setHasMore(hasNextPage);
        setProviderError("");
      } catch (error) {
        if (requestId !== activeRequestIdRef.current) {
          return;
        }
        if (reset) {
          setMediaItems([]);
        }
        setProviderError(
          error instanceof Error ? error.message : "Could not load media right now.",
        );
        setNextCursor(null);
        setHasMore(false);
      } finally {
        if (requestId === activeRequestIdRef.current) {
          setIsLoading(false);
          setIsLoadingMore(false);
          setHasLoadedAtLeastOnce(true);
        }
      }
    },
    [debouncedQuery, tab],
  );

  useEffect(() => {
    setMediaItems([]);
    setNextCursor(null);
    setHasMore(true);
    setProviderError("");
    setHasLoadedAtLeastOnce(false);
    activeRequestIdRef.current += 1;
    void fetchProviderItems({ reset: true, cursor: null });
  }, [debouncedQuery, fetchProviderItems, tab]);

  const useFallbackStickers = tab === "stickers" && Boolean(providerError);

  useEffect(() => {
    if (useFallbackStickers || !hasLoadedAtLeastOnce || !hasMore || isLoading || isLoadingMore) {
      return;
    }

    const root = scrollContainerRef.current;
    const target = loadMoreTriggerRef.current;
    if (!root || !target) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const [entry] = entries;
        if (entry?.isIntersecting && nextCursor) {
          void fetchProviderItems({ reset: false, cursor: nextCursor });
        }
      },
      {
        root,
        rootMargin: "120px 0px",
        threshold: 0.1,
      },
    );

    observer.observe(target);
    return () => {
      observer.disconnect();
    };
  }, [fetchProviderItems, hasLoadedAtLeastOnce, hasMore, isLoading, isLoadingMore, nextCursor, useFallbackStickers]);

  const filteredFallbackStickers = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) {
      return STICKER_LIBRARY;
    }
    return STICKER_LIBRARY.filter((item) =>
      item.label.toLowerCase().includes(normalized),
    );
  }, [query]);

  const isStickerTab = tab === "stickers";
  const showProviderEmpty =
    !isLoading && !providerError && hasLoadedAtLeastOnce && mediaItems.length === 0 && !useFallbackStickers;

  return (
    <div className="w-[390px] max-w-[88vw] rounded-2xl border border-white/10 bg-zinc-900/95 p-3 shadow-2xl backdrop-blur-xl">
      <div className="mb-3 flex items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => setTab("gifs")}
          className={`h-8 rounded-full px-3 text-xs ${
            tab === "gifs" ? "bg-primary/20 text-primary" : "text-zinc-300 hover:bg-white/10"
          }`}
        >
          GIFs
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => setTab("stickers")}
          className={`h-8 rounded-full px-3 text-xs ${
            tab === "stickers" ? "bg-primary/20 text-primary" : "text-zinc-300 hover:bg-white/10"
          }`}
        >
          Stickers
        </Button>
      </div>

      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={tab === "gifs" ? "Search GIFs" : "Search stickers"}
          className="h-9 rounded-xl border-white/10 bg-zinc-950/70 pl-9 text-zinc-100 placeholder:text-zinc-500"
        />
      </div>

      <div ref={scrollContainerRef} className="max-h-80 overflow-y-auto pr-1">
        {isLoading && (
          <div className="flex h-28 items-center justify-center text-zinc-300">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        )}

        {!isLoading && !isStickerTab && providerError && (
          <div className="rounded-xl border border-dashed border-white/10 bg-zinc-950/50 px-3 py-6 text-center text-sm text-zinc-400">
            GIF provider is unavailable right now.
          </div>
        )}

        {!isLoading && isStickerTab && providerError && (
          <p className="mb-2 text-xs text-zinc-500">Sticker provider unavailable, using fallback stickers.</p>
        )}

        {!isLoading && !useFallbackStickers && mediaItems.length > 0 && (
          <div className={isStickerTab ? "grid grid-cols-4 gap-2" : "grid grid-cols-3 gap-2"}>
            {mediaItems.map((item) => (
              <button
                key={item.id}
                type="button"
                title={item.label}
                onClick={() => onSelect(item.url)}
                className={`group relative overflow-hidden rounded-xl border border-white/10 bg-zinc-950/70 transition hover:scale-[1.02] hover:border-white/20 ${
                  isStickerTab ? "h-20 p-1" : "aspect-square"
                }`}
              >
                <img
                  src={item.previewUrl}
                  alt={item.label}
                  loading="lazy"
                  decoding="async"
                  className={`h-full w-full ${isStickerTab ? "rounded-lg object-contain" : "object-cover"}`}
                />
              </button>
            ))}
          </div>
        )}

        {showProviderEmpty && (
          <div className="rounded-xl border border-dashed border-white/10 bg-zinc-950/50 px-3 py-6 text-center text-sm text-zinc-400">
            {isStickerTab ? "No sticker found." : "No GIF found."}
          </div>
        )}

        {useFallbackStickers && (
          <>
            {filteredFallbackStickers.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 bg-zinc-950/50 px-3 py-6 text-center text-sm text-zinc-400">
                No sticker found.
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-2">
                {filteredFallbackStickers.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    title={item.label}
                    onClick={() => onSelect(item.url)}
                    className="group h-16 rounded-xl border border-white/10 bg-zinc-950/70 p-1.5 transition hover:scale-[1.03] hover:border-white/20 hover:bg-zinc-900"
                  >
                    <img
                      src={item.url}
                      alt={item.label}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full rounded-lg object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {!useFallbackStickers && hasMore && hasLoadedAtLeastOnce && (
          <div ref={loadMoreTriggerRef} className="flex h-14 items-center justify-center">
            {isLoadingMore ? <Loader2 className="h-4 w-4 animate-spin text-zinc-400" /> : null}
          </div>
        )}
      </div>
    </div>
  );
};

export default StickerPicker;
