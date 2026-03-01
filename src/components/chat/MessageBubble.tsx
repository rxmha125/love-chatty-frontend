import { format, formatDistanceToNowStrict } from "date-fns";
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Forward,
  MoreVertical,
  Pencil,
  Pin,
  PinOff,
  Reply,
  SmilePlus,
  ThumbsUp,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useMemo, useState } from "react";
import { Theme } from "@/config/themes";
import EmojiPicker from "@/components/chat/EmojiPicker";
import AiMarkdown from "@/components/chat/AiMarkdown";

interface MessageBubbleProps {
  message: {
    id: string;
    content: string;
    created_at: string;
    edited_at?: string | null;
    status: string;
    read_at: string | null;
    file_url: string | null;
    file_type: string | null;
    sender_id: string;
    reactions?: { user_uuid: string; emoji: string }[];
    pinned?: boolean;
    ai_meta?: {
      thinking?: string | null;
      model?: string | null;
      links?: string[];
      tool_payload?: Record<string, unknown> | null;
      metrics?: {
        web_searched?: boolean | null;
        web_searched_at?: string | null;
        two_pass_search?: boolean | null;
        search_strategy?: string | null;
        provider?: string | null;
        model_preset?: string | null;
        fallback_model_used?: boolean | null;
      } | null;
    } | null;
  };
  currentUserUuid: string;
  isOwn: boolean;
  onReply?: () => void;
  onDelete?: (messageId: string) => void;
  onEdit?: () => void;
  onRemoveForMe?: (messageId: string) => void;
  onForward?: () => void;
  onPin?: () => void;
  onReact?: (messageId: string, emoji: string) => void;
  onImageClick?: (messageId: string) => void;
  replyToMessage?: {
    content: string;
    sender_id: string;
    sender_name?: string;
    replied_by_name?: string;
    status?: string;
    file_type?: string | null;
    file_url?: string | null;
  };
  theme?: Theme;
  enableAiFormatting?: boolean;
}

interface AiSearchResultItem {
  title: string;
  snippet: string;
  link: string;
  source: string;
  image_url: string;
  published_at: string;
}

interface AiSearchToolPayload {
  mode: string;
  query: string;
  result_count: number;
  sources: string[];
  items: AiSearchResultItem[];
  strategy?: string;
  searched_at?: string;
  web_searched?: boolean;
  two_pass_search?: boolean;
}

const SEARCH_MODE_LABELS: Record<string, string> = {
  text: "Web",
  image: "Images",
  videos: "Videos",
  places: "Places",
  maps: "Maps",
  reviews: "Reviews",
  news: "News",
  shopping: "Shopping",
  lens: "Lens",
  scholar: "Scholar",
  patents: "Patents",
  autocomplete: "Autocomplete",
  webpage: "Webpage",
};

const isHttpUrl = (value: string) => /^https?:\/\//i.test(String(value || "").trim());

const extractHostname = (value: string) => {
  const raw = String(value || "").trim();
  if (!raw) {
    return "";
  }

  try {
    return new URL(raw).hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
};

const buildFaviconUrl = (value: string) => {
  const host = extractHostname(value);
  if (!host) {
    return "";
  }
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`;
};

const normalizeSearchItem = (value: unknown): AiSearchResultItem | null => {
  if (!value || typeof value !== "object") {
    return null;
  }

  const item = value as Record<string, unknown>;
  const title = String(item.title || "").trim();
  const snippet = String(item.snippet || "").trim();
  const link = String(item.link || "").trim();
  const source = String(item.source || "").trim();
  const imageUrl = String(item.image_url || "").trim();
  const publishedAt = String(item.published_at || "").trim();

  if (!title && !snippet && !link && !imageUrl) {
    return null;
  }

  return {
    title,
    snippet,
    link,
    source,
    image_url: imageUrl,
    published_at: publishedAt,
  };
};

const parseAiSearchPayload = (toolPayload: unknown): AiSearchToolPayload | null => {
  if (!toolPayload || typeof toolPayload !== "object") {
    return null;
  }

  const root = toolPayload as Record<string, unknown>;
  const rawSearch = root.search;
  if (!rawSearch || typeof rawSearch !== "object") {
    return null;
  }

  const search = rawSearch as Record<string, unknown>;
  const mode = String(search.mode || "").trim().toLowerCase();
  const query = String(search.query || "").trim();
  const resultCount = Number.isFinite(Number(search.result_count))
    ? Number(search.result_count)
    : 0;
  const items = Array.isArray(search.items)
    ? search.items
        .map(normalizeSearchItem)
        .filter((item): item is AiSearchResultItem => Boolean(item))
        .slice(0, 8)
    : [];
  const sources = Array.isArray(search.sources)
    ? search.sources
        .map((value) => String(value || "").trim())
        .filter((value) => isHttpUrl(value))
        .slice(0, 10)
    : [];

  if (!mode && !query && items.length === 0 && sources.length === 0) {
    return null;
  }

  const strategy = String(search.strategy || "").trim();
  const searchedAt = String(search.searched_at || search.searchedAt || "").trim();
  const webSearched = typeof search.web_searched === "boolean" ? search.web_searched : undefined;
  const twoPassSearch = typeof search.two_pass_search === "boolean" ? search.two_pass_search : undefined;

  return {
    mode,
    query,
    result_count: resultCount,
    sources,
    items,
    strategy: strategy || undefined,
    searched_at: searchedAt || undefined,
    web_searched: webSearched,
    two_pass_search: twoPassSearch,
  };
};

const MessageBubble = ({
  message,
  currentUserUuid,
  isOwn,
  onReply,
  onDelete,
  onEdit,
  onRemoveForMe,
  onForward,
  onPin,
  onReact,
  replyToMessage,
  onImageClick,
  theme,
  enableAiFormatting = false,
}: MessageBubbleProps) => {
  const [showActions, setShowActions] = useState(false);
  const [showTouchActions, setShowTouchActions] = useState(false);
  const [isReactionMenuOpen, setIsReactionMenuOpen] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [showAllSources, setShowAllSources] = useState(false);
  const isDeleted = message.status === "deleted";
  const isSending = message.status === "sending";
  const isEdited = Boolean(message.edited_at);
  const replyTargetName = replyToMessage?.sender_name || "message";
  const repliedByName = replyToMessage?.replied_by_name || (isOwn ? "You" : "User");
  const shouldShowActionBar = !isDeleted && (showActions || showTouchActions || isReactionMenuOpen || isMoreMenuOpen);

  const reactionSummary = useMemo(() => {
    const reactionItems = message.reactions || [];
    if (reactionItems.length === 0) {
      return {
        emoji: "",
        count: 0,
      };
    }

    const ownReaction = reactionItems.find((reaction) => reaction.user_uuid === currentUserUuid);
    const fallbackReaction = reactionItems[reactionItems.length - 1];

    return {
      emoji: (ownReaction || fallbackReaction).emoji,
      count: reactionItems.length,
    };
  }, [message.reactions, currentUserUuid]);
  const ownReactionEmoji = useMemo(() => {
    const reactionItems = message.reactions || [];
    return reactionItems.find((reaction) => reaction.user_uuid === currentUserUuid)?.emoji || null;
  }, [message.reactions, currentUserUuid]);
  const aiSearchPayload = useMemo(
    () =>
      enableAiFormatting
        ? parseAiSearchPayload(message.ai_meta?.tool_payload)
        : null,
    [enableAiFormatting, message.ai_meta?.tool_payload],
  );
  const visibleSources = useMemo(() => {
    if (!aiSearchPayload) {
      return [];
    }
    return showAllSources
      ? aiSearchPayload.sources
      : aiSearchPayload.sources.slice(0, 5);
  }, [aiSearchPayload, showAllSources]);
  const hiddenSourcesCount = useMemo(() => {
    if (!aiSearchPayload) {
      return 0;
    }
    return Math.max(0, aiSearchPayload.sources.length - visibleSources.length);
  }, [aiSearchPayload, visibleSources.length]);
  const aiGroundingBadge = useMemo(() => {
    if (!enableAiFormatting) {
      return null;
    }

    const metricSearch = message.ai_meta?.metrics?.web_searched === true;
    const payloadSearch = aiSearchPayload?.web_searched === true || Boolean(aiSearchPayload && (aiSearchPayload.items.length > 0 || aiSearchPayload.sources.length > 0));
    if (!metricSearch && !payloadSearch) {
      return null;
    }

    const searchedAtRaw =
      String(aiSearchPayload?.searched_at || message.ai_meta?.metrics?.web_searched_at || "").trim() || null;
    const searchedAtDate = searchedAtRaw ? new Date(searchedAtRaw) : null;
    const searchedAtLabel =
      searchedAtDate && !Number.isNaN(searchedAtDate.getTime())
        ? format(searchedAtDate, "MMM d, HH:mm")
        : null;

    return {
      searchedAtLabel,
      twoPass:
        aiSearchPayload?.two_pass_search === true || message.ai_meta?.metrics?.two_pass_search === true,
      strategy:
        String(aiSearchPayload?.strategy || message.ai_meta?.metrics?.search_strategy || "").trim() || null,
    };
  }, [aiSearchPayload, enableAiFormatting, message.ai_meta?.metrics?.search_strategy, message.ai_meta?.metrics?.two_pass_search, message.ai_meta?.metrics?.web_searched, message.ai_meta?.metrics?.web_searched_at]);
  const hasReactionBadge = !isDeleted && reactionSummary.count > 0;
  const createdAtDate = useMemo(() => new Date(message.created_at), [message.created_at]);
  const createdAtLabel = useMemo(() => {
    if (Number.isNaN(createdAtDate.getTime())) {
      return "";
    }
    return format(createdAtDate, "HH:mm");
  }, [createdAtDate]);
  const ownStatusLabel = useMemo(() => {
    if (!isOwn || isDeleted) {
      return "";
    }

    if (isSending) {
      return "Sending...";
    }

    if (message.group_id) {
      const seenCount = Math.max(
        0,
        (message.read_by_uuids || []).filter((uuid) => uuid && uuid !== currentUserUuid).length,
      );
      if (seenCount > 0) {
        return "Seen by " + String(seenCount);
      }
      return "Sent";
    }

    const readAtDate = message.read_at ? new Date(message.read_at) : null;
    if (readAtDate && !Number.isNaN(readAtDate.getTime())) {
      return "Seen " + formatDistanceToNowStrict(readAtDate, { addSuffix: true });
    }

    const normalizedStatus = String(message.status || "").trim().toLowerCase();
    if (normalizedStatus === "delivered") {
      return "Delivered";
    }
    if (normalizedStatus === "read") {
      return "Read";
    }

    if (!Number.isNaN(createdAtDate.getTime())) {
      return "Sent " + formatDistanceToNowStrict(createdAtDate, { addSuffix: true });
    }

    return "Sent";
  }, [
    createdAtDate,
    currentUserUuid,
    isDeleted,
    isOwn,
    isSending,
    message.group_id,
    message.read_at,
    message.read_by_uuids,
    message.status,
  ]);
  const normalizedMessageContent = (message.content || "").trim();
  const isBigLikeMessage =
    !isDeleted &&
    !message.file_url &&
    normalizedMessageContent === "\u{1F44D}";
  const isVisualOnlyAttachment =
    !message.content &&
    Boolean(message.file_url) &&
    (message.file_type === "image" || message.file_type === "video");
  const isBubblelessMessage = isVisualOnlyAttachment || isBigLikeMessage;

  const replyPreviewText = (() => {
    if (!replyToMessage) {
      return "";
    }

    if (replyToMessage.status === "deleted") {
      return "Message removed";
    }

    const content = (replyToMessage.content || "").trim();
    if (content) {
      return content;
    }
    if (replyToMessage.file_type === "image") {
      return "Photo";
    }
    if (replyToMessage.file_type === "video") {
      return "Video";
    }
    if (replyToMessage.file_type === "audio") {
      return "Voice note";
    }
    if (replyToMessage.file_url) {
      return "Attachment";
    }
    return "Message";
  })();

  const actionButtonClass =
    "h-10 w-10 sm:h-9 sm:w-9 rounded-full bg-zinc-900/90 hover:bg-zinc-800 border border-white/10 shadow-xl";
  const menuClass =
    "w-40 rounded-2xl bg-zinc-900/97 border border-white/10 p-1.5 text-zinc-100 shadow-2xl backdrop-blur-xl";
  const menuItemClass = "h-9 rounded-lg px-2.5 text-sm font-medium focus:bg-white/10 cursor-pointer gap-2";

  return (
    <div
      className={cn("flex animate-slide-up group", isOwn ? "justify-end" : "justify-start")}
      onMouseEnter={() => setShowActions(true)}
      onMouseLeave={() => setShowActions(false)}
      onClick={() => {
        if (typeof window !== "undefined" && window.matchMedia && window.matchMedia("(hover: none)").matches && !isDeleted) {
          setShowTouchActions((previous) => !previous);
        }
      }}
    >
      <div className="max-w-[85%] sm:max-w-[70%] space-y-1.5">
        {replyToMessage && (
          <div className={cn("space-y-1", isOwn ? "items-end text-right" : "items-start text-left")}>
            <div
              className={cn(
                "text-[11px] leading-none opacity-85 flex items-center gap-1.5",
                isOwn ? "justify-end text-foreground/85" : "justify-start text-muted-foreground",
              )}
            >
              <Reply className="w-3.5 h-3.5" />
              <span>{`${repliedByName} replied to ${replyTargetName}`}</span>
            </div>
            <div
              className={cn(
                "inline-block max-w-[95%] rounded-2xl px-3 py-2 text-xs leading-5 shadow-sm border",
                isOwn
                  ? "bg-black/30 text-foreground border-white/10"
                  : "bg-black/10 text-foreground/90 border-border/60",
              )}
            >
              {replyPreviewText}
            </div>
          </div>
        )}

        <div className={cn("relative w-fit max-w-full", isOwn && "ml-auto")}>
          <div
            className={cn(
              "relative block w-fit max-w-full space-y-2 shadow-sm transition-colors duration-300",
              isOwn && "ml-auto",
              isBubblelessMessage ? "p-0 bg-transparent shadow-none" : "px-4 py-3",
              isOwn ? "rounded-[22px] rounded-tr-[2px]" : "rounded-[22px] rounded-tl-[2px]",
              isOwn
                ? isBubblelessMessage
                  ? ""
                  : theme?.bubbleOwn || "bg-primary text-primary-foreground"
                : isBubblelessMessage
                  ? ""
                  : theme?.bubbleOther || "bg-card text-card-foreground border border-border",
            )}
          >
            {message.file_url && !isDeleted && (
              <div className={cn(message.content && "mb-2", "relative")}>
                {message.file_type === "image" ? (
                  <>
                    <img
                      src={message.file_url}
                      alt="Shared"
                      onClick={() => onImageClick?.(message.id)}
                      className={cn(
                        "h-auto max-h-[360px] w-auto max-w-[75vw] sm:max-w-[320px] object-contain shadow-md cursor-pointer hover:opacity-95 transition-opacity",
                        !message.content
                          ? isOwn
                            ? "rounded-2xl rounded-tr-sm"
                            : "rounded-2xl rounded-tl-sm"
                          : "rounded-xl",
                      )}
                    />
                    {!message.content && !isDeleted && (
                      <div className="absolute bottom-2 right-2 px-2 py-1 rounded-full bg-black/50 backdrop-blur-sm flex items-center gap-1">
                        <span className="text-[10px] text-white/90">
                          {isOwn ? ownStatusLabel : createdAtLabel}
                        </span>
                        {isOwn && isSending && (
                          <div className="w-2.5 h-2.5 border-2 border-white/90 border-t-transparent rounded-full animate-spin" />
                        )}
                      </div>
                    )}
                  </>
                ) : message.file_type === "video" ? (
                  <video
                    src={message.file_url}
                    controls
                    className={cn(
                      "max-h-[360px] max-w-[75vw] sm:max-w-[320px] shadow-md",
                      !message.content
                        ? isOwn
                          ? "rounded-2xl rounded-tr-sm"
                          : "rounded-2xl rounded-tl-sm"
                        : "rounded-xl",
                    )}
                  />
                ) : message.file_type === "audio" ? (
                  <audio
                    src={message.file_url}
                    controls
                    preload="metadata"
                    className="w-[260px] max-w-[75vw] rounded-xl"
                  />
                ) : (
                  <a
                    href={message.file_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-xs text-foreground/90 hover:bg-black/35"
                  >
                    Open attachment
                  </a>
                )}
              </div>
            )}

            {enableAiFormatting && aiGroundingBadge && !isDeleted && (
              <div className="mb-1 inline-flex flex-wrap items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-500/10 px-2.5 py-1 text-[10px] text-emerald-100">
                <span className="font-medium">Web searched</span>
                {aiGroundingBadge.searchedAtLabel ? <span className="text-emerald-200/90">{aiGroundingBadge.searchedAtLabel}</span> : null}
                {aiGroundingBadge.twoPass ? <span className="rounded-full border border-emerald-300/20 bg-black/20 px-1.5 py-0.5 text-[9px] uppercase tracking-[0.06em]">2-pass</span> : null}
                {aiGroundingBadge.strategy ? <span className="text-emerald-200/70">{aiGroundingBadge.strategy.replace(/_/g, " ")}</span> : null}
              </div>
            )}
            {isBigLikeMessage ? (

              <div className="inline-flex items-center justify-center rounded-full p-1">
                <ThumbsUp
                  className="h-12 w-12 text-blue-500"
                  style={{ fill: "rgba(59, 130, 246, 0.95)", strokeWidth: 1.9 }}
                />
              </div>
            ) : message.content ? (
              enableAiFormatting ? (
                <div className={cn("space-y-2", isDeleted && "italic opacity-60")}>
                  <AiMarkdown content={message.content || ""} />
                  {!isDeleted && isEdited && (
                    <span className="ml-0.5 inline-block text-[10px] opacity-70 align-middle">(edited)</span>
                  )}
                </div>
              ) : (
                <p
                  className={cn(
                    "inline-block break-words whitespace-pre-wrap text-sm",
                    isDeleted && "italic opacity-60",
                  )}
                >
                  {message.content}
                  {!isDeleted && isEdited && (
                    <span className="ml-1 text-[10px] opacity-70 align-middle">(edited)</span>
                  )}
                </p>
              )
            ) : null}
            {enableAiFormatting && aiSearchPayload && (aiSearchPayload.items.length > 0 || aiSearchPayload.sources.length > 0) && (
              <div className="mt-2.5 overflow-hidden rounded-2xl border border-zinc-600/45 bg-gradient-to-b from-zinc-800/75 to-zinc-900/80 shadow-xl backdrop-blur-xl">
                <div className="flex items-center justify-between gap-2 border-b border-zinc-600/35 bg-zinc-800/60 px-3 py-2">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.09em] text-zinc-300">
                    {SEARCH_MODE_LABELS[aiSearchPayload.mode] || "Search"} results
                  </p>
                  <div className="flex items-center gap-1.5">
                    {aiSearchPayload.query ? (
                      <span className="max-w-[180px] truncate rounded-full border border-zinc-600/40 bg-zinc-900/70 px-2 py-0.5 text-[10px] text-zinc-300">
                        {aiSearchPayload.query}
                      </span>
                    ) : null}
                    {aiSearchPayload.searched_at ? (
                      <span className="rounded-full border border-zinc-600/40 bg-zinc-900/60 px-2 py-0.5 text-[10px] text-zinc-400">
                        {(() => {
                          const d = new Date(aiSearchPayload.searched_at || "");
                          return Number.isNaN(d.getTime()) ? "searched" : `searched ${format(d, "HH:mm")}`;
                        })()}
                      </span>
                    ) : null}
                  </div>
                </div>

                {aiSearchPayload.items.length > 0 && (
                  <div className="grid grid-cols-1 gap-2.5 p-2.5 sm:grid-cols-2">
                    {aiSearchPayload.items.map((item, index) => {
                      const primaryLink = item.link || item.image_url;
                      const hostLabel = extractHostname(primaryLink) || item.source || "";
                      const title = item.title || `Result ${index + 1}`;
                      const iconUrl = buildFaviconUrl(primaryLink);

                      if (primaryLink) {
                        return (
                          <a
                            key={`${primaryLink}-${index}`}
                            href={primaryLink}
                            target="_blank"
                            rel="noreferrer"
                            className="group/search-result flex h-full gap-2 rounded-xl border border-zinc-600/40 bg-zinc-800/45 p-2.5 transition-colors hover:border-zinc-500/70 hover:bg-zinc-700/45"
                          >
                            {item.image_url && (
                              <img
                                src={item.image_url}
                                alt={title}
                                className="h-14 w-14 shrink-0 rounded-lg border border-zinc-600/35 object-cover"
                                loading="lazy"
                              />
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-semibold text-zinc-100">{title}</p>
                              {(item.source || item.published_at || hostLabel) && (
                                <p className="mt-0.5 truncate text-[10px] text-zinc-400">
                                  {[item.source || hostLabel, item.published_at].filter(Boolean).join(" - ")}
                                </p>
                              )}
                              {item.snippet && (
                                <p className="mt-1 max-h-10 overflow-hidden text-[11px] leading-5 text-zinc-300">
                                  {item.snippet}
                                </p>
                              )}
                              <div className="mt-1.5 inline-flex items-center gap-1 text-[10px] text-zinc-400 transition-colors group-hover/search-result:text-zinc-200">
                                {iconUrl ? (
                                  <img
                                    src={iconUrl}
                                    alt=""
                                    className="h-3.5 w-3.5 rounded-sm"
                                    loading="lazy"
                                  />
                                ) : null}
                                <span className="truncate">{hostLabel || "Open source"}</span>
                                <ExternalLink className="h-3 w-3" />
                              </div>
                            </div>
                          </a>
                        );
                      }

                      return (
                        <div
                          key={`search-result-${index}`}
                          className="rounded-xl border border-zinc-600/40 bg-zinc-800/45 p-2.5"
                        >
                          <p className="truncate text-xs font-semibold text-zinc-100">{title}</p>
                          {(item.source || item.published_at) && (
                            <p className="mt-0.5 truncate text-[10px] text-zinc-400">
                              {[item.source, item.published_at].filter(Boolean).join(" - ")}
                            </p>
                          )}
                          {item.snippet && (
                            <p className="mt-1 text-[11px] leading-5 text-zinc-300">{item.snippet}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {aiSearchPayload.sources.length > 0 && (
                  <div className="border-t border-zinc-600/35 px-2.5 py-2.5">
                    <div className="flex flex-wrap gap-1.5">
                    {visibleSources.map((sourceUrl, index) => {
                      const host = extractHostname(sourceUrl) || `Source ${index + 1}`;
                      const iconUrl = buildFaviconUrl(sourceUrl);
                      return (
                      <a
                        key={`${sourceUrl}-${index}`}
                        href={sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full border border-zinc-600/45 bg-zinc-800/65 px-2.5 py-1 text-[10px] text-zinc-200 transition-colors hover:border-zinc-500/70 hover:bg-zinc-700/70"
                      >
                        {iconUrl ? (
                          <img
                            src={iconUrl}
                            alt=""
                            className="h-3.5 w-3.5 rounded-sm"
                            loading="lazy"
                          />
                        ) : null}
                        <span className="max-w-[110px] truncate">{host}</span>
                        <ExternalLink className="h-3 w-3 text-zinc-400" />
                      </a>
                    )})}
                    </div>
                    {aiSearchPayload.sources.length > 5 && (
                      <button
                        type="button"
                        onClick={() => setShowAllSources((previous) => !previous)}
                        className="mt-2 inline-flex items-center gap-1 rounded-full border border-zinc-600/45 bg-zinc-800/65 px-2.5 py-1 text-[10px] text-zinc-200 transition-colors hover:border-zinc-500/70 hover:bg-zinc-700/70"
                      >
                        {showAllSources ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                        {showAllSources ? "Show fewer sources" : `Show ${hiddenSourcesCount} more sources`}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
            {message.pinned && !isDeleted && (
              <div className="pointer-events-none absolute -top-2 right-3 z-10 inline-flex items-center rounded-full border border-white/15 bg-zinc-900/95 px-1.5 py-1 shadow-lg backdrop-blur-sm">
                <Pin className="h-3 w-3 text-zinc-100" />
              </div>
            )}

            {hasReactionBadge && (
              <div className="pointer-events-none absolute -bottom-2.5 right-2 z-10 inline-flex items-center gap-1 rounded-full border border-white/15 bg-zinc-900/95 px-1.5 py-0.5 shadow-lg backdrop-blur-sm">
                <span className="text-xs leading-none">{reactionSummary.emoji}</span>
                {reactionSummary.count > 1 && (
                  <span className="text-[9px] font-medium text-zinc-200/90">{reactionSummary.count}</span>
                )}
              </div>
            )}

            {shouldShowActionBar && (
              <div
                className={cn(
                  "absolute -translate-y-1/2 flex gap-2 items-center z-20",
                  "top-1/2",
                  isOwn ? "right-full mr-2" : "left-full ml-2",
                )}
                onMouseEnter={() => setShowActions(true)}
                onMouseLeave={() => setShowActions(false)}
                onClick={(event) => event.stopPropagation()}
              >
                <Popover open={isReactionMenuOpen} onOpenChange={setIsReactionMenuOpen}>
                  <PopoverTrigger asChild>
                    <Button type="button" variant="ghost" size="icon" className={actionButtonClass}>
                      <SmilePlus className="w-4 h-4 text-foreground" />
                    </Button>
                  </PopoverTrigger>
                <PopoverContent
                  align="center"
                  side={isOwn ? "left" : "right"}
                  sideOffset={10}
                  collisionPadding={8}
                  className="w-auto max-w-[80vw] border-none bg-transparent p-0 shadow-none"
                >
                  <EmojiPicker
                    mode="reactions"
                    selectedEmoji={ownReactionEmoji}
                    onSelect={(emoji) => onReact?.(message.id, emoji)}
                  />
                </PopoverContent>
              </Popover>

                {onReply && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className={actionButtonClass}
                    onClick={onReply}
                  >
                    <Reply className="w-4 h-4 text-foreground" />
                  </Button>
                )}

                <DropdownMenu open={isMoreMenuOpen} onOpenChange={setIsMoreMenuOpen}>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" variant="ghost" size="icon" className={actionButtonClass}>
                      <MoreVertical className="w-4 h-4 text-foreground" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align={isOwn ? "end" : "start"}
                    side={isOwn ? "left" : "right"}
                    sideOffset={8}
                    className={menuClass}
                  >
                    {isOwn ? (
                      <>
                        <DropdownMenuItem
                          className={menuItemClass}
                          onSelect={(event) => {
                            event.preventDefault();
                            onEdit?.();
                            setIsMoreMenuOpen(false);
                          }}
                        >
                          <Pencil className="h-4 w-4 opacity-80" />
                          <span>Edit</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className={menuItemClass}
                          onSelect={(event) => {
                            event.preventDefault();
                            onDelete?.(message.id);
                            setIsMoreMenuOpen(false);
                            setShowTouchActions(false);
                          }}
                        >
                          <Trash2 className="h-4 w-4 opacity-80" />
                          <span>Unsend</span>
                        </DropdownMenuItem>
                      </>
                    ) : (
                      <DropdownMenuItem
                        className={menuItemClass}
                        onSelect={(event) => {
                          event.preventDefault();
                          onRemoveForMe?.(message.id);
                          setIsMoreMenuOpen(false);
                          setShowTouchActions(false);
                        }}
                      >
                        <Trash2 className="h-4 w-4 opacity-80" />
                        <span>Remove</span>
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                      className={menuItemClass}
                      onSelect={(event) => {
                        event.preventDefault();
                        onForward?.();
                        setIsMoreMenuOpen(false);
                        setShowTouchActions(false);
                      }}
                    >
                      <Forward className="h-4 w-4 opacity-80" />
                      <span>Forward</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className={menuItemClass}
                      onSelect={(event) => {
                        event.preventDefault();
                        onPin?.();
                        setIsMoreMenuOpen(false);
                        setShowTouchActions(false);
                      }}
                    >
                      {message.pinned ? (
                        <PinOff className="h-4 w-4 opacity-80" />
                      ) : (
                        <Pin className="h-4 w-4 opacity-80" />
                      )}
                      <span>{message.pinned ? "Unpin" : "Pin"}</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )}
          </div>

          {!isDeleted && !isVisualOnlyAttachment && (
            <div
              className={cn(
                "w-fit px-1 text-[10px]",
                hasReactionBadge ? "mt-5" : "mt-1",
                isOwn ? "ml-auto text-right text-zinc-300/90" : "text-left text-zinc-400/85",
              )}
            >
              {isOwn ? ownStatusLabel : createdAtLabel}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default MessageBubble;
