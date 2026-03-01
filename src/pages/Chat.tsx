import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Bell,
  BellOff,
  Check,
  Image,
  Mic,
  MicOff,
  MonitorUp,
  Pencil,
  Phone,
  PhoneOff,
  Plus,
  Reply,
  Search,
  Send,
  Settings2,
  Smile,
  MoreVertical,
  Pin,
  PinOff,
  ShieldAlert,
  ShieldCheck,
  UserRound,
  Users,
  Sticker,
  Flag,
  ThumbsUp,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useToast } from "@/hooks/use-toast";
import { useAiRealtimeState } from "@/hooks/chat/useAiRealtimeState";
import MessageBubble from "@/components/chat/MessageBubble";
import AttachmentMenu from "@/components/chat/AttachmentMenu";
import ChatSettings from "@/components/chat/ChatSettings";
import ContactList from "@/components/chat/ContactList";
import ChatSidebar from "@/components/chat/ChatSidebar";
import ImageViewer from "@/components/chat/ImageViewer";
import EmojiPicker from "@/components/chat/EmojiPicker";
import StickerPicker from "@/components/chat/StickerPicker";
import ProfilePanel from "@/components/chat/ProfilePanel";
import AiLivePanel from "@/components/chat/AiLivePanel";
import AiObservabilityPanel from "@/components/chat/AiObservabilityPanel";
import AiControlsPanel from "@/components/chat/AiControlsPanel";
import { usePresence } from "@/contexts/PresenceContext";
import { Theme, themes } from "@/config/themes";
import { AppGroup, ChatMessage, groupsApi, messagesApi, settingsApi, uploadApi, usersApi } from "@/lib/api";
import {
  AppUser,
  getCurrentUser,
  getSession,
  normalizeUser,
  saveSession,
  saveStoredUsername,
} from "@/lib/session";
import { connectSocket, getSocket } from "@/lib/socket";
import {
  AI_CONTACT_UUID,
  AiStreamPreviewState,
  isAiContactUuid,
  toAiRealtimeMetrics,
  toAiRealtimeStatus,
} from "@/lib/ai";

type CallMode = "audio" | "video";
type CallPhase = "incoming" | "outgoing" | "connecting" | "active";

interface CallSessionState {
  callId: string;
  phase: CallPhase;
  mode: CallMode;
  direction: "incoming" | "outgoing";
  peerUuid: string;
  peerName: string;
  peerAvatar: string | null;
  startedAt: number | null;
}

interface SocketCallPayload {
  callId: string;
  mode: CallMode;
  fromUserUuid: string;
  toUserUuid?: string;
  fromDisplayName?: string;
  fromProfilePictureUrl?: string | null;
}

const RTC_CONFIGURATION: RTCConfiguration = {
  iceServers: [
    {
      urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"],
    },
  ],
};

const getCallDurationLabel = (totalSeconds: number) => {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
};

const THUMBS_UP_EMOJI = "\u{1F44D}";
const VOICE_MIN_BLOB_BYTES = 700;
const VOICE_SUPPORTED_MIME_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
];
const AI_MENTION_REGEX = /(?:^|\s)@([a-z0-9_]*)$/i;
const AI_POLL_INTERVAL_MS = 1000;
const AI_POLL_TIMEOUT_MS = 90000;
const AI_TYPING_DELAY_MS = 18;
const AI_ACTIVE_WINDOW_MS = 20 * 60 * 1000;
const GROUP_ROUTE_PREFIX = "group:";

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const isGroupRouteId = (value: string | undefined) =>
  String(value || "").startsWith(GROUP_ROUTE_PREFIX);

const toGroupUuidFromRouteId = (value: string | undefined) =>
  isGroupRouteId(value) ? String(value).slice(GROUP_ROUTE_PREFIX.length).trim() : "";

const getCallSummaryText = (
  message: ChatMessage,
  currentUserUuid: string,
  otherDisplayName: string,
) => {
  const meta = message.call_meta;
  if (!meta) {
    return "Call event";
  }

  const modeLabel = meta.mode === "video" ? "Video call" : "Voice call";
  const startedByYou = meta.caller_uuid === currentUserUuid;
  const durationLabel =
    typeof meta.duration_sec === "number" && meta.duration_sec > 0
      ? getCallDurationLabel(meta.duration_sec)
      : "";

  if (meta.state === "missed") {
    return startedByYou
      ? `No answer - ${modeLabel}`
      : `Missed ${modeLabel} from ${otherDisplayName}`;
  }

  if (meta.state === "declined") {
    return startedByYou
      ? `${otherDisplayName} declined your ${modeLabel.toLowerCase()}`
      : `You declined ${otherDisplayName}'s ${modeLabel.toLowerCase()}`;
  }

  if (startedByYou) {
    return durationLabel
      ? `You started ${modeLabel.toLowerCase()} - ${durationLabel}`
      : `You started ${modeLabel.toLowerCase()}`;
  }

  return durationLabel
    ? `${otherDisplayName} started ${modeLabel.toLowerCase()} - ${durationLabel}`
    : `${otherDisplayName} started ${modeLabel.toLowerCase()}`;
};

const dedupeById = (messages: ChatMessage[]) => {
  const unique = new Map<string, ChatMessage>();
  messages.forEach((item) => {
    unique.set(item.id, item);
  });
  return Array.from(unique.values()).sort((a, b) => a.created_at.localeCompare(b.created_at));
};

const upsertMessage = (previous: ChatMessage[], message: ChatMessage) => {
  if (message.client_id) {
    const optimisticIndex = previous.findIndex(
      (item) =>
        item.id.startsWith("temp-") &&
        item.client_id &&
        item.client_id === message.client_id,
    );
    if (optimisticIndex !== -1) {
      const next = [...previous];
      next[optimisticIndex] = message;
      return dedupeById(next);
    }
  }

  const existingIndex = previous.findIndex((item) => item.id === message.id);
  if (existingIndex === -1) {
    return dedupeById([...previous, message]);
  }

  const next = [...previous];
  next[existingIndex] = message;
  return dedupeById(next);
};

const isConversationMessage = (
  message: Pick<ChatMessage, "sender_id" | "receiver_id">,
  currentUserUuid: string,
  otherUserUuid: string,
) =>
  (message.sender_id === currentUserUuid && message.receiver_id === otherUserUuid) ||
  (message.sender_id === otherUserUuid && message.receiver_id === currentUserUuid);

const isConversationMessageForRoute = (
  message: Pick<ChatMessage, "sender_id" | "receiver_id" | "group_id">,
  currentUserUuid: string,
  routeConversationId: string,
) => {
  if (isGroupRouteId(routeConversationId)) {
    const groupUuid = toGroupUuidFromRouteId(routeConversationId);
    return Boolean(groupUuid) && (message.group_id === groupUuid || message.receiver_id === routeConversationId);
  }

  return isConversationMessage(message, currentUserUuid, routeConversationId);
};

const isIncomingFromOtherParticipantForRoute = (
  message: Pick<ChatMessage, "sender_id" | "receiver_id" | "group_id">,
  currentUserUuid: string,
  routeConversationId: string,
) => {
  if (!isConversationMessageForRoute(message, currentUserUuid, routeConversationId)) {
    return false;
  }

  if (isGroupRouteId(routeConversationId)) {
    return message.sender_id !== currentUserUuid;
  }

  return message.sender_id === routeConversationId;
};

const parseTypingSocketPayload = (payload: unknown) => {
  if (!payload || typeof payload !== "object") {
    return { fromUserUuid: "", groupUuid: "" };
  }

  const source = payload as Record<string, unknown>;
  return {
    fromUserUuid: String(source.fromUserUuid || source.from_user_uuid || "").trim(),
    groupUuid: String(source.groupUuid || source.group_uuid || "").trim(),
  };
};
const getReplyPreviewText = (message: ChatMessage | null | undefined) => {
  if (!message) {
    return "";
  }

  if (message.status === "deleted") {
    return "Message removed";
  }

  const content = (message.content || "").trim();
  if (content) {
    return content;
  }
  if (message.file_type === "image") {
    return "Photo";
  }
  if (message.file_type === "video") {
    return "Video";
  }
  if (message.file_type === "audio") {
    return "Voice note";
  }
  if (message.file_url) {
    return "Attachment";
  }
  return "Message";
};

const toSocketCallPayload = (payload: unknown): SocketCallPayload | null => {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const source = payload as Record<string, unknown>;
  const callId = String(source.callId || source.call_id || "").trim();
  const fromUserUuid = String(source.fromUserUuid || source.from_user_uuid || "").trim();
  if (!callId || !fromUserUuid) {
    return null;
  }

  return {
    callId,
    mode: source.mode === "video" ? "video" : "audio",
    fromUserUuid,
    toUserUuid: String(source.toUserUuid || source.to_user_uuid || "").trim() || undefined,
    fromDisplayName: String(source.fromDisplayName || source.from_display_name || "").trim() || undefined,
    fromProfilePictureUrl:
      String(source.fromProfilePictureUrl || source.from_profile_picture_url || "").trim() || null,
  };
};

const DEFAULT_THEME: Theme = themes[0] || {
  id: "default",
  name: "Default",
  background: "bg-background",
  bubbleOwn: "bg-primary text-primary-foreground",
  bubbleOther: "bg-card text-card-foreground border border-border",
  accent: "#000000",
};

const Chat = () => {
  const { userId } = useParams();
  const isProfileView = userId === "profile";
  const isGroupConversation = isGroupRouteId(userId);
  const groupConversationUuid = toGroupUuidFromRouteId(userId);
  const isAiConversation = isAiContactUuid(userId);
  const location = useLocation();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [otherUser, setOtherUser] = useState<AppUser | null>(null);
  const [activeGroup, setActiveGroup] = useState<AppGroup | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [messagePageCursor, setMessagePageCursor] = useState<string | null>(null);
  const [isLoadingOlderMessages, setIsLoadingOlderMessages] = useState(false);
  const [showConversationSearch, setShowConversationSearch] = useState(false);
  const [conversationSearchQuery, setConversationSearchQuery] = useState("");
  const [conversationSearchResults, setConversationSearchResults] = useState<ChatMessage[]>([]);
  const [isSearchingConversation, setIsSearchingConversation] = useState(false);
  const [showMediaGallery, setShowMediaGallery] = useState(false);
  const [mediaGalleryItems, setMediaGalleryItems] = useState<ChatMessage[]>([]);
  const [isLoadingMediaGallery, setIsLoadingMediaGallery] = useState(false);
  const [conversationMeta, setConversationMeta] = useState<{ pinned: boolean; muted: boolean; archived: boolean; blocked: boolean; draft_message: string; report_reason: string; reported_at: string | null }>({
    pinned: false, muted: false, archived: false, blocked: false, draft_message: "", report_reason: "", reported_at: null,
  });
  const [hiddenMessageIds, setHiddenMessageIds] = useState<string[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [customNickname, setCustomNickname] = useState("");
  const [isOtherUserTyping, setIsOtherUserTyping] = useState(false);
  const [showAttachmentMenu, setShowAttachmentMenu] = useState(false);
  const [showStickerPicker, setShowStickerPicker] = useState(false);
  const [showComposerEmojiPicker, setShowComposerEmojiPicker] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showContactProfileDialog, setShowContactProfileDialog] = useState(false);
  const [showMobileContacts, setShowMobileContacts] = useState(false);
  const [isSavingProfileDetails, setIsSavingProfileDetails] = useState(false);
  const [isClearingChats, setIsClearingChats] = useState(false);
  const [isUploadingProfileImage, setIsUploadingProfileImage] = useState(false);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [voiceRecordSeconds, setVoiceRecordSeconds] = useState(0);
  const [viewingImageId, setViewingImageId] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMessage, setEditingMessage] = useState<ChatMessage | null>(null);
  const fallbackTheme = DEFAULT_THEME;
  const [activeTheme, setActiveTheme] = useState<Theme>(fallbackTheme);
  const [callSession, setCallSession] = useState<CallSessionState | null>(null);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isSpeakerMuted, setIsSpeakerMuted] = useState(false);
  const [isVideoEnabled, setIsVideoEnabled] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [remoteHasVideo, setRemoteHasVideo] = useState(false);
  const [callDurationSeconds, setCallDurationSeconds] = useState(0);
  const [aiMentionContacts, setAiMentionContacts] = useState<AppUser[]>([]);
  const [aiMentionResults, setAiMentionResults] = useState<AppUser[]>([]);
  const [showAiMentionMenu, setShowAiMentionMenu] = useState(false);
  const [aiMentionSelectedIndex, setAiMentionSelectedIndex] = useState(0);
  const [animatedAiMessageIds, setAnimatedAiMessageIds] = useState<string[]>([]);
  const [aiLastActiveAt, setAiLastActiveAt] = useState<number | null>(null);
  const [aiPresenceTick, setAiPresenceTick] = useState(Date.now());
  const {
    aiStreamPreview,
    setAiStreamPreview,
    aiRealtimeStatus,
    setAiRealtimeStatus,
    aiRealtimeMetrics,
    setAiRealtimeMetrics,
    resetAiRealtime,
  } = useAiRealtimeState();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messageInputRef = useRef<HTMLTextAreaElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const otherTypingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isTypingRef = useRef(false);
  const typingHeartbeatAtRef = useRef(0);
  const callSessionRef = useRef<CallSessionState | null>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const cameraTrackRef = useRef<MediaStreamTrack | null>(null);
  const screenTrackRef = useRef<MediaStreamTrack | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const isEndingCallRef = useRef(false);
  const ringtoneTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ringtoneAudioContextRef = useRef<AudioContext | null>(null);
  const voiceRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceRecordStreamRef = useRef<MediaStream | null>(null);
  const voiceRecordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const voiceRecordChunksRef = useRef<Blob[]>([]);
  const voiceRecordTargetUserRef = useRef<string | null>(null);
  const voiceRecordCancelledRef = useRef(false);
  const aiMentionRangeRef = useRef<{ start: number; end: number } | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const aiAnimatedMessageIdsRef = useRef<Set<string>>(new Set());
  const aiAnimationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aiPollTokenRef = useRef(0);
  const draftSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingHeartbeatIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const { onlineUserIds } = usePresence();
  const isOtherUserOnline = otherUser ? onlineUserIds.has(otherUser.uuid) : false;
  const isCurrentUserOnline = currentUser ? onlineUserIds.has(currentUser.uuid) : false;
  const isAiStreaming =
    isAiConversation &&
    ((Boolean(aiStreamPreview) && !aiStreamPreview.done) || aiRealtimeStatus?.phase === "streaming");
  const aiHeaderPhase = isAiConversation
    ? aiRealtimeStatus?.phase || (isAiStreaming ? "streaming" : null)
    : null;
  const aiPresenceRemainingMs =
    aiLastActiveAt && aiPresenceTick >= aiLastActiveAt
      ? Math.max(0, AI_ACTIVE_WINDOW_MS - (aiPresenceTick - aiLastActiveAt))
      : 0;
  const isAiPresenceActive = aiPresenceTick >= 0 || aiPresenceRemainingMs > 0;
  const groupMembersCount =
    activeGroup?.members_count ||
    activeGroup?.member_uuids?.length ||
    activeGroup?.members?.length ||
    0;
  const groupMembersLabel = groupMembersCount === 1 ? "1 member" : `${groupMembersCount} members`;
  const otherDisplayName = isGroupConversation
    ? activeGroup?.name || "Group"
    : customNickname.trim() || otherUser?.display_name || "Unknown user";
  const canUseCallControls = !isProfileView && !isAiConversation && !isGroupConversation;
  const canUseContactQuickActions = !isProfileView && !isAiConversation && Boolean(otherUser);
  const settingsPeerUuid = !isProfileView && userId ? userId : undefined;
  const headerDisplayName = isProfileView
    ? "Profile"
    : isAiConversation
      ? "Txa 1"
      : isGroupConversation
        ? activeGroup?.name || "Group"
        : otherDisplayName;
  const headerStatusText = isProfileView
    ? isCurrentUserOnline
      ? "Manage your account (online)"
      : "Manage your account"
    : isAiConversation
      ? aiHeaderPhase === "thinking"
        ? "thinking..."
        : aiHeaderPhase === "streaming" || isOtherUserTyping
          ? "typing..."
          : aiHeaderPhase === "error"
            ? "temporarily unavailable"
            : isAiPresenceActive
              ? "active"
              : "offline"
      : isGroupConversation
        ? activeGroup
          ? groupMembersLabel
          : "Loading group..."
      : conversationMeta.blocked
        ? "blocked"
      : isOtherUserTyping || isAiStreaming
        ? "typing..."
      : isOtherUserOnline
        ? "Online"
        : "Offline";
  const replyToAuthorName = replyTo
    ? replyTo.sender_id === currentUser?.uuid
      ? "You"
      : otherDisplayName
    : "";
  const replyToPreviewText = getReplyPreviewText(replyTo);
  const editPreviewText = getReplyPreviewText(editingMessage);
  const hiddenStorageKey = currentUser?.uuid && userId
    ? `hiddenMessages:${currentUser.uuid}:${userId}`
    : "";

  const handleNicknameSaved = useCallback((nickname: string) => {
    const trimmedNickname = String(nickname || "").trim();
    setCustomNickname(trimmedNickname);

    if (!settingsPeerUuid || typeof window === "undefined") {
      return;
    }

    window.dispatchEvent(
      new CustomEvent("chat:nickname-updated", {
        detail: {
          peerUuid: settingsPeerUuid,
          nickname: trimmedNickname,
        },
      }),
    );
  }, [settingsPeerUuid]);

  const ensureSocket = useCallback(() => {
    const existingSocket = getSocket();
    if (existingSocket) {
      return existingSocket;
    }

    const session = getSession();
    if (!session?.token || !session.user?.uuid) {
      return null;
    }

    return connectSocket(session.token, session.user.uuid);
  }, []);

  const cancelAiAnimation = useCallback(() => {
    if (aiAnimationTimerRef.current) {
      clearTimeout(aiAnimationTimerRef.current);
      aiAnimationTimerRef.current = null;
    }
    setAnimatedAiMessageIds([]);
  }, []);

  const beginLocalAiThinking = useCallback((streamId: string) => {
    setAiStreamPreview(null);
    setAiRealtimeMetrics(null);
    setAiRealtimeStatus({
      streamId,
      phase: "thinking",
      model: null,
      message: "Analyzing your request...",
      error: null,
      updatedAt: Date.now(),
      metrics: null,
    });
    setIsOtherUserTyping(true);
  }, [setAiRealtimeMetrics, setAiRealtimeStatus, setAiStreamPreview]);

  const runLocalAiReplyAnimation = useCallback(
    (message: ChatMessage) => {
      if (!isAiConversation || message.sender_id !== AI_CONTACT_UUID) {
        return;
      }
      if (aiAnimatedMessageIdsRef.current.has(message.id)) {
        return;
      }

      aiPollTokenRef.current += 1;
      aiAnimatedMessageIdsRef.current.add(message.id);
      cancelAiAnimation();

      const streamId = `local-ai-${message.id}`;
      const fullContent = String(message.content || "");
      const model = String(message.ai_meta?.model || "").trim() || null;
      const metrics = toAiRealtimeMetrics(message.ai_meta?.metrics) || null;
      const parsedCreatedAt = Date.parse(String(message.created_at || ""));
      const activeAt = Number.isFinite(parsedCreatedAt) ? parsedCreatedAt : Date.now();
      setAiLastActiveAt(activeAt);
      setAiPresenceTick(Date.now());

      setAnimatedAiMessageIds((previous) =>
        previous.includes(message.id) ? previous : [...previous, message.id],
      );
      setAiRealtimeMetrics(metrics);
      setAiRealtimeStatus({
        streamId,
        phase: "streaming",
        model,
        message: "Writing response...",
        error: null,
        updatedAt: Date.now(),
        metrics,
      });
      setAiStreamPreview({
        streamId,
        content: "",
        thinking: "",
        model,
        done: false,
        error: null,
        metrics,
      });
      setIsOtherUserTyping(true);

      const completeAnimation = () => {
        if (aiAnimationTimerRef.current) {
          clearTimeout(aiAnimationTimerRef.current);
          aiAnimationTimerRef.current = null;
        }
        setAiStreamPreview((previous) =>
          previous && previous.streamId === streamId
            ? {
                ...previous,
                content: fullContent,
                done: true,
              }
            : previous,
        );
        setAiRealtimeStatus({
          streamId,
          phase: "done",
          model,
          message: "Response sent",
          error: null,
          updatedAt: Date.now(),
          metrics,
        });
        setIsOtherUserTyping(false);
        setAnimatedAiMessageIds((previous) => previous.filter((value) => value !== message.id));
        setTimeout(() => {
          setAiStreamPreview((previous) =>
            previous && previous.streamId === streamId ? null : previous,
          );
        }, 220);
      };

      if (!fullContent.trim()) {
        completeAnimation();
        return;
      }

      let cursor = 0;
      const revealNext = () => {
        const remaining = fullContent.length - cursor;
        if (remaining <= 0) {
          completeAnimation();
          return;
        }

        const step =
          remaining > 260 ? 8
          : remaining > 140 ? 6
          : remaining > 70 ? 4
          : 2;
        cursor = Math.min(fullContent.length, cursor + step);

        setAiStreamPreview((previous) =>
          previous && previous.streamId === streamId
            ? {
                ...previous,
                content: fullContent.slice(0, cursor),
                done: false,
              }
            : previous,
        );

        const delay = Math.max(10, AI_TYPING_DELAY_MS - (step > 5 ? 4 : 0));
        aiAnimationTimerRef.current = setTimeout(revealNext, delay);
      };

      revealNext();
    },
    [
      cancelAiAnimation,
      isAiConversation,
      setAiLastActiveAt,
      setAiPresenceTick,
      setAiRealtimeMetrics,
      setAiRealtimeStatus,
      setAiStreamPreview,
    ],
  );

  const pollForAiReplyFallback = useCallback(
    async (sinceIso: string) => {
      if (!isAiConversation || !userId) {
        return;
      }

      const parsedSince = Date.parse(String(sinceIso || ""));
      const sinceMs = Number.isFinite(parsedSince) ? parsedSince : Date.now();
      const pollToken = aiPollTokenRef.current + 1;
      aiPollTokenRef.current = pollToken;
      const startedAt = Date.now();

      const findMatchingReply = (items: ChatMessage[]) =>
        items.find((item) => {
          if (item.sender_id !== AI_CONTACT_UUID) {
            return false;
          }
          const createdAt = Date.parse(String(item.created_at || ""));
          return Number.isFinite(createdAt) && createdAt >= sinceMs - 400;
        }) || null;

      while (aiPollTokenRef.current === pollToken && Date.now() - startedAt < AI_POLL_TIMEOUT_MS) {
        const existingMatch = findMatchingReply(messagesRef.current);
        if (existingMatch) {
          runLocalAiReplyAnimation(existingMatch);
          return;
        }

        try {
          const fetched = await messagesApi.listByUser(userId);
          if (aiPollTokenRef.current !== pollToken) {
            return;
          }

          if (fetched.length > 0) {
            setMessages((previous) => dedupeById([...previous, ...fetched]));
          }

          const fetchedMatch = findMatchingReply(fetched);
          if (fetchedMatch) {
            runLocalAiReplyAnimation(fetchedMatch);
            return;
          }
        } catch {
          // Keep polling quietly as a resilient fallback when socket events fail.
        }

        await new Promise((resolve) => {
          setTimeout(resolve, AI_POLL_INTERVAL_MS);
        });
      }

      if (aiPollTokenRef.current === pollToken) {
        setIsOtherUserTyping(false);
      }
    },
    [isAiConversation, runLocalAiReplyAnimation, userId],
  );

  const startTypingSignal = useCallback(() => {
    if (!userId || isProfileView) {
      return;
    }
    const socket = ensureSocket();
    if (!socket) {
      return;
    }

    const now = Date.now();
    const shouldEmitStart =
      !isTypingRef.current || now - typingHeartbeatAtRef.current >= 1000;
    if (!shouldEmitStart) {
      return;
    }

    if (isGroupConversation && groupConversationUuid) {
      socket.emit("typing:start", { groupUuid: groupConversationUuid });
    } else {
      socket.emit("typing:start", { toUserUuid: userId });
    }
    isTypingRef.current = true;
    typingHeartbeatAtRef.current = now;

    if (!typingHeartbeatIntervalRef.current) {
      typingHeartbeatIntervalRef.current = setInterval(() => {
        if (!isTypingRef.current) {
          return;
        }
        const activeSocket = ensureSocket();
        if (!activeSocket) {
          return;
        }
        if (isGroupConversation && groupConversationUuid) {
          activeSocket.emit("typing:start", { groupUuid: groupConversationUuid });
        } else if (userId) {
          activeSocket.emit("typing:start", { toUserUuid: userId });
        }
        typingHeartbeatAtRef.current = Date.now();
      }, 1600);
    }
  }, [ensureSocket, groupConversationUuid, isGroupConversation, isProfileView, userId]);

  const stopTypingSignal = useCallback(() => {
    if (!userId || isProfileView || !isTypingRef.current) {
      return;
    }
    const socket = ensureSocket();
    if (!socket) {
      return;
    }
    if (isGroupConversation && groupConversationUuid) {
      socket.emit("typing:stop", { groupUuid: groupConversationUuid });
    } else {
      socket.emit("typing:stop", { toUserUuid: userId });
    }
    isTypingRef.current = false;
    typingHeartbeatAtRef.current = 0;
    if (typingHeartbeatIntervalRef.current) {
      clearInterval(typingHeartbeatIntervalRef.current);
      typingHeartbeatIntervalRef.current = null;
    }
  }, [ensureSocket, groupConversationUuid, isGroupConversation, isProfileView, userId]);

  const updateAiMentionSuggestions = useCallback(
    (value: string, caretPosition: number) => {
      if (!isAiConversation) {
        setShowAiMentionMenu(false);
        setAiMentionResults([]);
        setAiMentionSelectedIndex(0);
        aiMentionRangeRef.current = null;
        return;
      }

      const cursor = Number.isFinite(caretPosition) ? caretPosition : value.length;
      const beforeCursor = value.slice(0, Math.max(0, cursor));
      const match = beforeCursor.match(AI_MENTION_REGEX);
      if (!match) {
        setShowAiMentionMenu(false);
        setAiMentionResults([]);
        setAiMentionSelectedIndex(0);
        aiMentionRangeRef.current = null;
        return;
      }

      const query = String(match[1] || "").toLowerCase();
      const atIndex = beforeCursor.lastIndexOf("@");
      if (atIndex < 0) {
        setShowAiMentionMenu(false);
        setAiMentionResults([]);
        setAiMentionSelectedIndex(0);
        aiMentionRangeRef.current = null;
        return;
      }

      aiMentionRangeRef.current = {
        start: atIndex,
        end: cursor,
      };

      const nextResults = aiMentionContacts
        .filter((contact) => {
          const username = String(contact.username || "").toLowerCase();
          const displayName = String(contact.display_name || "").toLowerCase();
          return !query || username.includes(query) || displayName.includes(query);
        })
        .slice(0, 6);

      setAiMentionResults(nextResults);
      setAiMentionSelectedIndex(0);
      setShowAiMentionMenu(nextResults.length > 0);
    },
    [aiMentionContacts, isAiConversation],
  );

  const handleMessageInputChange = useCallback(
    (value: string, caretPosition?: number) => {
      setNewMessage(value);

      if (isAiConversation) {
        const cursor = Number.isFinite(caretPosition) ? Number(caretPosition) : value.length;
        updateAiMentionSuggestions(value, cursor);
      } else {
        setShowAiMentionMenu(false);
        setAiMentionResults([]);
        setAiMentionSelectedIndex(0);
        aiMentionRangeRef.current = null;
      }

      if (!userId || isProfileView) {
        return;
      }

      if (!value.trim()) {
        if (typingTimeoutRef.current) {
          clearTimeout(typingTimeoutRef.current);
          typingTimeoutRef.current = null;
        }
        stopTypingSignal();
        return;
      }

      startTypingSignal();

      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      typingTimeoutRef.current = setTimeout(() => {
        stopTypingSignal();
        typingTimeoutRef.current = null;
      }, 1200);
    },
    [isAiConversation, isProfileView, startTypingSignal, stopTypingSignal, updateAiMentionSuggestions, userId],
  );

  const handleComposerInputChange = useCallback(
    (event: React.ChangeEvent<HTMLTextAreaElement>) => {
      const element = event.target;
      const cursor = element.selectionStart ?? element.value.length;
      handleMessageInputChange(element.value, cursor);
      element.style.height = "auto";
      const nextHeight = Math.min(Math.max(element.scrollHeight, 24), 120);
      element.style.height = `${nextHeight}px`;
    },
    [handleMessageInputChange],
  );

  useEffect(() => {
    const element = messageInputRef.current;
    if (!element) {
      return;
    }
    element.style.height = "auto";
    const nextHeight = Math.min(Math.max(element.scrollHeight, 24), 120);
    element.style.height = `${nextHeight}px`;
  }, [newMessage]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    if (!isAiConversation) {
      if (aiLastActiveAt !== null) {
        setAiLastActiveAt(null);
      }
      return;
    }

    let latestAiTimestamp: number | null = null;
    for (const message of messages) {
      if (message.sender_id !== AI_CONTACT_UUID) {
        continue;
      }
      const createdAtMs = Date.parse(String(message.created_at || ""));
      if (!Number.isFinite(createdAtMs)) {
        continue;
      }
      if (latestAiTimestamp === null || createdAtMs > latestAiTimestamp) {
        latestAiTimestamp = createdAtMs;
      }
    }

    if (latestAiTimestamp === null) {
      if (aiLastActiveAt !== null) {
        setAiLastActiveAt(null);
      }
      return;
    }

    if (aiLastActiveAt !== latestAiTimestamp) {
      setAiLastActiveAt(latestAiTimestamp);
      setAiPresenceTick(Date.now());
    }
  }, [aiLastActiveAt, isAiConversation, messages]);

  useEffect(() => {
    if (!isAiConversation) {
      return;
    }

    setAiPresenceTick(Date.now());
    const timer = setInterval(() => {
      setAiPresenceTick(Date.now());
    }, 15_000);

    return () => {
      clearInterval(timer);
    };
  }, [isAiConversation]);

  useEffect(() => {
    callSessionRef.current = callSession;
  }, [callSession]);

  const stopRingtone = useCallback(() => {
    if (ringtoneTimerRef.current) {
      clearInterval(ringtoneTimerRef.current);
      ringtoneTimerRef.current = null;
    }

    if (ringtoneAudioContextRef.current) {
      ringtoneAudioContextRef.current.close().catch(() => {});
      ringtoneAudioContextRef.current = null;
    }
  }, []);

  const startRingtone = useCallback(
    (mode: "incoming" | "outgoing") => {
      if (typeof window === "undefined") {
        return;
      }

      const AudioCtx =
        window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        return;
      }

      stopRingtone();

      try {
        const context = new AudioCtx();
        ringtoneAudioContextRef.current = context;
        const frequencies = mode === "incoming" ? [880, 740] : [600, 660];

        const playBurst = () => {
          if (context.state === "suspended") {
            context.resume().catch(() => {});
          }

          const startAt = context.currentTime;
          frequencies.forEach((frequency, index) => {
            const oscillator = context.createOscillator();
            const gain = context.createGain();
            oscillator.type = "sine";
            oscillator.frequency.value = frequency;

            const noteStart = startAt + index * 0.24;
            const noteEnd = noteStart + 0.18;
            gain.gain.setValueAtTime(0.0001, noteStart);
            gain.gain.exponentialRampToValueAtTime(0.08, noteStart + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, noteEnd);

            oscillator.connect(gain);
            gain.connect(context.destination);
            oscillator.start(noteStart);
            oscillator.stop(noteEnd + 0.01);
          });
        };

        playBurst();
        ringtoneTimerRef.current = setInterval(playBurst, mode === "incoming" ? 2200 : 2800);
      } catch {
        stopRingtone();
      }
    },
    [stopRingtone],
  );

  const attachLocalPreview = useCallback((stream: MediaStream | null) => {
    if (!localVideoRef.current) {
      return;
    }

    localVideoRef.current.srcObject = stream;
    localVideoRef.current.muted = true;
    localVideoRef.current
      .play()
      .catch(() => {});
  }, []);

  const attachRemotePreview = useCallback((stream: MediaStream | null) => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = stream;
      remoteVideoRef.current.muted = isSpeakerMuted;
      remoteVideoRef.current
        .play()
        .catch(() => {});
    }

    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = stream;
      remoteAudioRef.current.muted = isSpeakerMuted;
      remoteAudioRef.current
        .play()
        .catch(() => {});
    }

    setRemoteHasVideo(Boolean(stream && stream.getVideoTracks().length > 0));
  }, [isSpeakerMuted]);

  const clearCallMedia = useCallback(() => {
    if (screenTrackRef.current) {
      screenTrackRef.current.onended = null;
      screenTrackRef.current.stop();
      screenTrackRef.current = null;
    }

    if (peerConnectionRef.current) {
      peerConnectionRef.current.onicecandidate = null;
      peerConnectionRef.current.ontrack = null;
      peerConnectionRef.current.onconnectionstatechange = null;
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }

    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach((track) => track.stop());
      remoteStreamRef.current = null;
    }

    cameraTrackRef.current = null;
    pendingCandidatesRef.current = [];
    attachLocalPreview(null);
    attachRemotePreview(null);
    setIsMicMuted(false);
    setIsSpeakerMuted(false);
    setIsVideoEnabled(false);
    setIsScreenSharing(false);
    setRemoteHasVideo(false);
    setCallDurationSeconds(0);
    stopRingtone();
  }, [attachLocalPreview, attachRemotePreview, stopRingtone]);

  const ensureLocalStream = useCallback(async (mode: CallMode) => {
    if (localStreamRef.current) {
      return localStreamRef.current;
    }

    const constraints: MediaStreamConstraints =
      mode === "video"
        ? {
            audio: true,
            video: {
              width: { ideal: 1280 },
              height: { ideal: 720 },
              facingMode: "user",
            },
          }
        : {
            audio: true,
            video: false,
          };

    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    localStreamRef.current = stream;
    cameraTrackRef.current = stream.getVideoTracks()[0] || null;
    setIsMicMuted(stream.getAudioTracks()[0] ? !stream.getAudioTracks()[0].enabled : false);
    setIsVideoEnabled(Boolean(cameraTrackRef.current?.enabled));
    attachLocalPreview(stream);
    return stream;
  }, [attachLocalPreview]);

  const endCallInternal = useCallback(async (emitToPeer: boolean, reason: string) => {
    const activeCall = callSessionRef.current;
    if (!activeCall || isEndingCallRef.current) {
      return;
    }

    isEndingCallRef.current = true;

    if (emitToPeer) {
      const socket = ensureSocket();
      socket?.emit("call:end", {
        callId: activeCall.callId,
        toUserUuid: activeCall.peerUuid,
        reason,
      });
    }

    clearCallMedia();
    setCallSession(null);
    callSessionRef.current = null;

    isEndingCallRef.current = false;
  }, [clearCallMedia, ensureSocket]);

  const flushPendingCandidates = useCallback(async () => {
    const peer = peerConnectionRef.current;
    if (!peer || !peer.remoteDescription || pendingCandidatesRef.current.length === 0) {
      return;
    }

    const queued = [...pendingCandidatesRef.current];
    pendingCandidatesRef.current = [];

    for (const candidate of queued) {
      try {
        await peer.addIceCandidate(candidate);
      } catch {
        // ignore invalid candidates during renegotiation
      }
    }
  }, []);

  const renegotiateCall = useCallback(async (callId: string, peerUuid: string) => {
    const socket = ensureSocket();
    const peer = peerConnectionRef.current;
    if (!socket || !peer) {
      return;
    }

    const offer = await peer.createOffer();
    await peer.setLocalDescription(offer);
    socket.emit("call:signal", {
      callId,
      toUserUuid: peerUuid,
      description: peer.localDescription,
    });
  }, [ensureSocket]);

  const ensurePeerConnection = useCallback((callId: string, peerUuid: string) => {
    if (peerConnectionRef.current) {
      return peerConnectionRef.current;
    }

    const socket = ensureSocket();
    if (!socket) {
      throw new Error("Socket is not available");
    }

    const connection = new RTCPeerConnection(RTC_CONFIGURATION);

    connection.onicecandidate = (event) => {
      if (!event.candidate) {
        return;
      }
      socket.emit("call:signal", {
        callId,
        toUserUuid: peerUuid,
        candidate: event.candidate.toJSON(),
      });
    };

    connection.ontrack = (event) => {
      const streamFromEvent = event.streams?.[0];
      if (streamFromEvent) {
        remoteStreamRef.current = streamFromEvent;
      } else {
        if (!remoteStreamRef.current) {
          remoteStreamRef.current = new MediaStream();
        }
        remoteStreamRef.current.addTrack(event.track);
      }

      attachRemotePreview(remoteStreamRef.current);
      setCallSession((previous) =>
        previous && previous.callId === callId
          ? {
              ...previous,
              phase: "active",
              startedAt: previous.startedAt || Date.now(),
            }
          : previous,
      );
    };

    connection.onconnectionstatechange = () => {
      if (connection.connectionState === "connected") {
        setCallSession((previous) =>
          previous
            ? {
                ...previous,
                phase: "active",
                startedAt: previous.startedAt || Date.now(),
              }
            : previous,
        );
        return;
      }

      if (
        !isEndingCallRef.current &&
        (connection.connectionState === "failed" || connection.connectionState === "disconnected")
      ) {
        void endCallInternal(false, "connection-lost");
      }
    };

    remoteStreamRef.current = new MediaStream();
    attachRemotePreview(remoteStreamRef.current);
    peerConnectionRef.current = connection;

    return connection;
  }, [attachRemotePreview, endCallInternal, ensureSocket]);

  const bootstrapCallConnection = useCallback(async (input: {
    callId: string;
    peerUuid: string;
    mode: CallMode;
    createOffer: boolean;
  }) => {
    const localStream = await ensureLocalStream(input.mode);
    const peer = ensurePeerConnection(input.callId, input.peerUuid);

    localStream.getTracks().forEach((track) => {
      const existingSender = peer.getSenders().find((sender) => sender.track === track);
      if (!existingSender) {
        peer.addTrack(track, localStream);
      }
    });

    if (input.createOffer) {
      await renegotiateCall(input.callId, input.peerUuid);
    }
  }, [ensureLocalStream, ensurePeerConnection, renegotiateCall]);

  const handleStartCall = useCallback(async (mode: CallMode) => {
    if (!otherUser || !currentUser || !userId || isProfileView || isAiConversation) {
      return;
    }

    if (callSessionRef.current) {
      toast({
        title: "Call in progress",
        description: "Finish the current call first.",
      });
      return;
    }

    try {
      await ensureLocalStream(mode);
    } catch (error) {
      toast({
        title: "Microphone/Camera blocked",
        description: error instanceof Error ? error.message : "Allow media access to start calls.",
        variant: "destructive",
      });
      return;
    }

    const socket = ensureSocket();
    if (!socket) {
      toast({
        title: "Call unavailable",
        description: "Realtime connection is not ready.",
        variant: "destructive",
      });
      return;
    }

    const callId =
      typeof globalThis !== "undefined" &&
      globalThis.crypto &&
      typeof globalThis.crypto.randomUUID === "function"
        ? globalThis.crypto.randomUUID()
        : `call-${Date.now()}-${Math.random().toString(16).slice(2)}`;

    const nextSession: CallSessionState = {
      callId,
      phase: "outgoing",
      mode,
      direction: "outgoing",
      peerUuid: otherUser.uuid,
      peerName: otherDisplayName,
      peerAvatar: otherUser.profile_picture_url || null,
      startedAt: null,
    };

    setCallSession(nextSession);
    callSessionRef.current = nextSession;

    socket.emit("call:invite", {
      callId,
      mode,
      toUserUuid: otherUser.uuid,
      fromDisplayName: currentUser.display_name,
      fromProfilePictureUrl: currentUser.profile_picture_url,
    });
  }, [
    currentUser,
    ensureLocalStream,
    ensureSocket,
    isAiConversation,
    groupConversationUuid,
    isGroupConversation,
    isProfileView,
    otherDisplayName,
    otherUser,
    toast,
    userId,
  ]);

  const handleAcceptIncomingCall = useCallback(async () => {
    const activeCall = callSessionRef.current;
    if (!activeCall || activeCall.phase !== "incoming") {
      return;
    }

    const socket = ensureSocket();
    if (!socket) {
      toast({
        title: "Call unavailable",
        description: "Realtime connection is not ready.",
        variant: "destructive",
      });
      return;
    }

    try {
      await bootstrapCallConnection({
        callId: activeCall.callId,
        peerUuid: activeCall.peerUuid,
        mode: activeCall.mode,
        createOffer: false,
      });
      socket.emit("call:accept", {
        callId: activeCall.callId,
        toUserUuid: activeCall.peerUuid,
      });
      window.dispatchEvent(
        new CustomEvent("call-overlay-dismiss", {
          detail: { callId: activeCall.callId },
        }),
      );
      setCallSession((previous) =>
        previous && previous.callId === activeCall.callId
          ? {
              ...previous,
              phase: "connecting",
            }
          : previous,
      );
    } catch (error) {
      socket.emit("call:decline", {
        callId: activeCall.callId,
        toUserUuid: activeCall.peerUuid,
        reason: "failed",
      });
      await endCallInternal(false, "failed");
      toast({
        title: "Call failed",
        description: error instanceof Error ? error.message : "Could not start media devices",
        variant: "destructive",
      });
    }
  }, [bootstrapCallConnection, endCallInternal, ensureSocket, toast]);

  const handleDeclineIncomingCall = useCallback(() => {
    const activeCall = callSessionRef.current;
    if (!activeCall || activeCall.phase !== "incoming") {
      return;
    }

    const socket = ensureSocket();
    socket?.emit("call:decline", {
      callId: activeCall.callId,
      toUserUuid: activeCall.peerUuid,
      reason: "declined",
    });
    window.dispatchEvent(
      new CustomEvent("call-overlay-dismiss", {
        detail: { callId: activeCall.callId },
      }),
    );
    void endCallInternal(false, "declined");
  }, [endCallInternal, ensureSocket]);

  const handleToggleMic = useCallback(() => {
    const audioTrack = localStreamRef.current?.getAudioTracks()[0];
    if (!audioTrack) {
      return;
    }
    audioTrack.enabled = !audioTrack.enabled;
    setIsMicMuted(!audioTrack.enabled);
  }, []);

  const handleToggleSpeaker = useCallback(() => {
    setIsSpeakerMuted((previous) => !previous);
  }, []);

  const handleToggleVideo = useCallback(async () => {
    const activeCall = callSessionRef.current;
    if (!activeCall) {
      return;
    }

    try {
      const stream = localStreamRef.current || (await ensureLocalStream(activeCall.mode));
      let videoTrack = stream.getVideoTracks()[0];

      if (videoTrack) {
        const nextEnabled = !videoTrack.enabled;
        videoTrack.enabled = nextEnabled;
        setIsVideoEnabled(nextEnabled);
        setCallSession((previous) =>
          previous
            ? {
                ...previous,
                mode: nextEnabled ? "video" : "audio",
              }
            : previous,
        );
        return;
      }

      const cameraStream = await navigator.mediaDevices.getUserMedia({ video: true });
      videoTrack = cameraStream.getVideoTracks()[0];
      if (!videoTrack) {
        return;
      }

      stream.addTrack(videoTrack);
      cameraTrackRef.current = videoTrack;
      const peer = peerConnectionRef.current;
      if (peer) {
        const sender = peer.getSenders().find((item) => item.track?.kind === "video");
        if (sender) {
          await sender.replaceTrack(videoTrack);
        } else {
          peer.addTrack(videoTrack, stream);
          await renegotiateCall(activeCall.callId, activeCall.peerUuid);
        }
      }

      attachLocalPreview(stream);
      setIsVideoEnabled(true);
      setCallSession((previous) =>
        previous
          ? {
              ...previous,
              mode: "video",
            }
          : previous,
      );
    } catch (error) {
      toast({
        title: "Camera unavailable",
        description: error instanceof Error ? error.message : "Could not enable video",
        variant: "destructive",
      });
    }
  }, [attachLocalPreview, ensureLocalStream, renegotiateCall, toast]);

  const stopScreenShare = useCallback(async () => {
    const peer = peerConnectionRef.current;
    const localStream = localStreamRef.current;
    const screenTrack = screenTrackRef.current;
    if (!peer || !localStream || !screenTrack) {
      return;
    }

    screenTrack.onended = null;
    screenTrack.stop();
    screenTrackRef.current = null;

    let cameraTrack = cameraTrackRef.current;
    if (!cameraTrack || cameraTrack.readyState === "ended") {
      try {
        const cameraStream = await navigator.mediaDevices.getUserMedia({ video: true });
        cameraTrack = cameraStream.getVideoTracks()[0] || null;
        if (cameraTrack) {
          localStream.addTrack(cameraTrack);
          cameraTrackRef.current = cameraTrack;
        }
      } catch {
        cameraTrack = null;
      }
    }

    const sender = peer.getSenders().find((item) => item.track?.kind === "video");
    if (sender) {
      await sender.replaceTrack(cameraTrack || null);
    }

    setIsScreenSharing(false);
    setIsVideoEnabled(Boolean(cameraTrack && cameraTrack.enabled));
    attachLocalPreview(localStream);
  }, [attachLocalPreview]);

  const handleToggleScreenShare = useCallback(async () => {
    const activeCall = callSessionRef.current;
    const peer = peerConnectionRef.current;
    if (!activeCall || !peer) {
      return;
    }

    if (isScreenSharing) {
      await stopScreenShare();
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) {
        return;
      }

      const localStream = localStreamRef.current || (await ensureLocalStream(activeCall.mode));
      const sender = peer.getSenders().find((item) => item.track?.kind === "video");

      if (sender) {
        cameraTrackRef.current = cameraTrackRef.current || localStream.getVideoTracks()[0] || null;
        await sender.replaceTrack(screenTrack);
      } else {
        localStream.addTrack(screenTrack);
        peer.addTrack(screenTrack, localStream);
        await renegotiateCall(activeCall.callId, activeCall.peerUuid);
      }

      screenTrackRef.current = screenTrack;
      screenTrack.onended = () => {
        void stopScreenShare();
      };

      const previewStream = new MediaStream([screenTrack, ...localStream.getAudioTracks()]);
      attachLocalPreview(previewStream);
      setIsScreenSharing(true);
      setIsVideoEnabled(true);
      setCallSession((previous) =>
        previous
          ? {
              ...previous,
              mode: "video",
            }
          : previous,
      );
    } catch (error) {
      toast({
        title: "Screen share failed",
        description: error instanceof Error ? error.message : "Could not start screen sharing",
        variant: "destructive",
      });
    }
  }, [attachLocalPreview, ensureLocalStream, isScreenSharing, renegotiateCall, stopScreenShare, toast]);

  useEffect(() => {
    const sessionUser = getCurrentUser();
    if (!sessionUser) {
      navigate("/login");
      return;
    }

    if (!userId) {
      navigate("/chat/profile");
      return;
    }

    if (otherTypingTimeoutRef.current) {
      clearTimeout(otherTypingTimeoutRef.current);
      otherTypingTimeoutRef.current = null;
    }
    setIsOtherUserTyping(false);
    setCustomNickname("");
    setHiddenMessageIds([]);
    setReplyTo(null);
    setEditingMessage(null);
    setNewMessage("");
    setHasMoreMessages(false);
    setMessagePageCursor(null);
    setIsLoadingOlderMessages(false);
    setShowConversationSearch(false);
    setConversationSearchQuery("");
    setConversationSearchResults([]);
    setIsSearchingConversation(false);
    setShowMediaGallery(false);
    setMediaGalleryItems([]);
    setIsLoadingMediaGallery(false);
    setConversationMeta({ pinned: false, muted: false, archived: false, blocked: false, draft_message: "", report_reason: "", reported_at: null });
    if (draftSaveTimerRef.current) {
      clearTimeout(draftSaveTimerRef.current);
      draftSaveTimerRef.current = null;
    }
    aiPollTokenRef.current += 1;
    aiAnimatedMessageIdsRef.current.clear();
    cancelAiAnimation();
    resetAiRealtime();
    setAiLastActiveAt(null);
    setAiPresenceTick(Date.now());
    setShowAiMentionMenu(false);
    setAiMentionResults([]);
    setAiMentionSelectedIndex(0);
    aiMentionRangeRef.current = null;
    setShowComposerEmojiPicker(false);
    setShowContactProfileDialog(false);
    setActiveTheme(fallbackTheme);
    if (callSessionRef.current) {
      void endCallInternal(true, "switched-chat");
    }
    setCurrentUser(sessionUser);

    const loadScopedSettings = () => {
      settingsApi
        .get(settingsPeerUuid)
        .then((settings) => {
          setCustomNickname((settings.custom_nickname || "").trim());
          const scopedTheme = themes.find((theme) => theme.id === settings.theme) || fallbackTheme;
          setActiveTheme(scopedTheme);
          setConversationMeta({
            pinned: Boolean(settings.pinned),
            muted: Boolean(settings.muted),
            archived: Boolean(settings.archived),
            blocked: Boolean(settings.blocked),
            draft_message: String(settings.draft_message || ""),
            report_reason: String(settings.report_reason || ""),
            reported_at: settings.reported_at || null,
          });
          if (!isProfileView && !editingMessage && !replyTo) {
            setNewMessage(String(settings.draft_message || ""));
          }
        })
        .catch(() => {
          setCustomNickname("");
          setActiveTheme(fallbackTheme);
          setConversationMeta({ pinned: false, muted: false, archived: false, blocked: false, draft_message: "", report_reason: "", reported_at: null });
        });
    };

    if (isProfileView) {
      setOtherUser(null);
      setActiveGroup(null);
      setMessages([]);
      loadScopedSettings();
      return;
    }

    if (isGroupConversation) {
      setOtherUser(null);
      setActiveGroup(null);
      setMessages([]);

      if (!groupConversationUuid) {
        toast({
          title: "Group not found",
          description: "Invalid group route.",
          variant: "destructive",
        });
        navigate("/chat/profile");
        return;
      }

      groupsApi
        .byId(groupConversationUuid)
        .then((group) => {
          setActiveGroup(group);
        })
        .catch(() => {
          toast({
            title: "Group not found",
            description: "Could not load this group.",
            variant: "destructive",
          });
          navigate("/chat/profile");
        });

      messagesApi
        .listByUserPage(userId, { limit: 60 })
        .then((response) => {
          setMessages(response.messages);
          setHasMoreMessages(Boolean(response.page?.has_more));
          setMessagePageCursor(response.page?.next_before || null);
        })
        .catch((error: Error) => {
          toast({
            title: "Could not load group messages",
            description: error.message,
            variant: "destructive",
          });
        });

      loadScopedSettings();
      return;
    }

    setActiveGroup(null);

    usersApi
      .byId(userId)
      .then(setOtherUser)
      .catch(() => {
        toast({
          title: "Contact not found",
          description: "Could not load this chat contact.",
          variant: "destructive",
        });
        navigate("/chat/profile");
      });

    messagesApi
      .listByUserPage(userId, { limit: 60 })
      .then((response) => {
        setMessages(response.messages);
        setHasMoreMessages(Boolean(response.page?.has_more));
        setMessagePageCursor(response.page?.next_before || null);
      })
      .catch((error: Error) => {
        toast({
          title: "Could not load messages",
          description: error.message,
          variant: "destructive",
        });
      });

    loadScopedSettings();
  }, [
    cancelAiAnimation,
    endCallInternal,
    fallbackTheme,
    groupConversationUuid,
    isGroupConversation,
    isProfileView,
    navigate,
    resetAiRealtime,
    settingsPeerUuid,
    toast,
    userId,
  ]);

  useEffect(() => {
    if (!isGroupConversation || !groupConversationUuid || isProfileView) {
      return;
    }

    const socket = ensureSocket();
    if (!socket) {
      return;
    }

    socket.emit("group:join", { groupUuid: groupConversationUuid });
    return () => {
      socket.emit("group:leave", { groupUuid: groupConversationUuid });
    };
  }, [ensureSocket, groupConversationUuid, isGroupConversation, isProfileView]);
  useEffect(() => {
    if (!isAiConversation || !currentUser?.uuid) {
      setAiMentionContacts([]);
      setAiMentionResults([]);
      setShowAiMentionMenu(false);
      setAiMentionSelectedIndex(0);
      aiMentionRangeRef.current = null;
      return;
    }

    let isActive = true;
    usersApi
      .list()
      .then((users) => {
        if (!isActive) {
          return;
        }
        const filtered = users.filter(
          (user) => user.uuid !== AI_CONTACT_UUID && user.uuid !== currentUser.uuid,
        );
        setAiMentionContacts(filtered);
      })
      .catch((error: Error) => {
        if (!isActive) {
          return;
        }
        toast({
          title: "Could not load mention contacts",
          description: error.message,
          variant: "destructive",
        });
      });

    return () => {
      isActive = false;
    };
  }, [currentUser?.uuid, isAiConversation, toast]);

  useEffect(() => {
    if (!isAiConversation) {
      return;
    }
    const input = messageInputRef.current;
    if (!input) {
      return;
    }
    const cursor = input.selectionStart ?? newMessage.length;
    updateAiMentionSuggestions(newMessage, cursor);
  }, [aiMentionContacts, isAiConversation, newMessage, updateAiMentionSuggestions]);

  useEffect(() => {
    if (!hiddenStorageKey) {
      setHiddenMessageIds([]);
      return;
    }

    try {
      const raw = localStorage.getItem(hiddenStorageKey);
      if (!raw) {
        setHiddenMessageIds([]);
        return;
      }

      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        setHiddenMessageIds(parsed.filter((value) => typeof value === "string"));
      } else {
        setHiddenMessageIds([]);
      }
    } catch {
      setHiddenMessageIds([]);
    }
  }, [hiddenStorageKey]);

  useEffect(() => {
    if (!hiddenStorageKey) {
      return;
    }
    localStorage.setItem(hiddenStorageKey, JSON.stringify(hiddenMessageIds));
  }, [hiddenStorageKey, hiddenMessageIds]);

  useEffect(() => {
    if (currentUser?.uuid && currentUser?.username) {
      saveStoredUsername(currentUser.uuid, currentUser.username);
    }
    if (otherUser?.uuid && otherUser?.username) {
      saveStoredUsername(otherUser.uuid, otherUser.username);
    }
  }, [currentUser, otherUser]);

  useEffect(() => {
    setShowMobileContacts(false);
  }, [userId]);

  useEffect(() => {
    const session = getSession();
    if (!session?.token || !session.user?.uuid || !userId) {
      return;
    }
    const currentUserUuid = session.user.uuid;
    const socket = connectSocket(session.token, currentUserUuid);

    const handleUserUpdate = (payload: unknown) => {
      const updatedUser = normalizeUser(payload);
      if (!updatedUser.uuid) {
        return;
      }

      if (updatedUser.uuid === currentUserUuid) {
        setCurrentUser(updatedUser);
        const session = getSession();
        if (session?.token) {
          saveSession({ token: session.token, user: updatedUser });
        }
      }

      if (updatedUser.uuid === otherUser?.uuid) {
        setOtherUser(updatedUser);
      }
    };

    socket.on("user:update", handleUserUpdate);

    if (isProfileView) {
      return () => {
        socket.off("user:update", handleUserUpdate);
      };
    }

    const handleNewMessage = (incoming: ChatMessage) => {
      if (!userId || !isConversationMessageForRoute(incoming, currentUserUuid, userId)) {
        return;
      }

      setMessages((previous) => upsertMessage(previous, incoming));

      if (isIncomingFromOtherParticipantForRoute(incoming, currentUserUuid, userId)) {
        if (isAiConversation && incoming.sender_id === AI_CONTACT_UUID) {
          runLocalAiReplyAnimation(incoming);
        } else if (isAiConversation) {
          resetAiRealtime();
        }
        if (otherTypingTimeoutRef.current) {
          clearTimeout(otherTypingTimeoutRef.current);
          otherTypingTimeoutRef.current = null;
        }
        setIsOtherUserTyping(false);
        messagesApi.markRead(userId).catch(() => {});
      }
    };

    const handleMessageUpdate = (incoming: ChatMessage) => {
      if (!userId || !isConversationMessageForRoute(incoming, currentUserUuid, userId)) {
        return;
      }

      setMessages((previous) => upsertMessage(previous, incoming));
    };

    const handleAiStream = (payload: unknown) => {
      if (!isAiConversation || !payload || typeof payload !== "object") {
        return;
      }

      const source = payload as Record<string, unknown>;
      const fromUserUuid = String(source.fromUserUuid || source.from_user_uuid || "").trim();
      const toUserUuid = String(source.toUserUuid || source.to_user_uuid || "").trim();
      if (fromUserUuid !== userId) {
        return;
      }
      if (toUserUuid && toUserUuid !== currentUserUuid) {
        return;
      }

      const streamId = String(source.streamId || source.stream_id || "").trim() || "ai-stream";
      const content = String(source.content || "");
      const thinking = String(source.thinking || "");
      const contentDelta = String(source.contentDelta || source.content_delta || "");
      const thinkingDelta = String(source.thinkingDelta || source.thinking_delta || "");
      const model = String(source.model || "").trim() || null;
      const done = Boolean(source.done);
      const errorText = String(source.error || "").trim();
      const metrics = toAiRealtimeMetrics(source.metrics);

      const hasChunkData = Boolean(content || thinking || contentDelta || thinkingDelta);
      if (done && !hasChunkData) {
        setAiStreamPreview(null);
        setIsOtherUserTyping(false);
        return;
      }

      setAiStreamPreview((previous) => {
        const isSameStream = previous?.streamId === streamId;
        const baseContent = isSameStream ? previous?.content || "" : "";
        const baseThinking = isSameStream ? previous?.thinking || "" : "";

        let nextContent = baseContent;
        let nextThinking = baseThinking;

        if (contentDelta) {
          nextContent = `${baseContent}${contentDelta}`;
        } else if (content || done || !isSameStream) {
          nextContent = content;
        }

        if (thinkingDelta) {
          nextThinking = `${baseThinking}${thinkingDelta}`;
        } else if (thinking || done || !isSameStream) {
          nextThinking = thinking;
        }

        return {
          streamId,
          content: nextContent,
          thinking: nextThinking,
          model,
          done,
          error: errorText || null,
          metrics: metrics || undefined,
        };
      });
      if (metrics) {
        setAiRealtimeMetrics(metrics);
      }
      setIsOtherUserTyping(!done);

      if (done) {
        setTimeout(() => {
          setAiStreamPreview((previous) =>
            previous && previous.streamId === streamId && previous.done ? null : previous,
          );
        }, 800);
      }
    };

    const handleAiStatus = (payload: unknown) => {
      if (!isAiConversation) {
        return;
      }

      const source = payload as Record<string, unknown>;
      const fromUserUuid = String(source?.fromUserUuid || source?.from_user_uuid || "").trim();
      const toUserUuid = String(source?.toUserUuid || source?.to_user_uuid || "").trim();
      if (fromUserUuid && fromUserUuid !== userId) {
        return;
      }
      if (toUserUuid && toUserUuid !== currentUserUuid) {
        return;
      }

      const nextStatus = toAiRealtimeStatus(payload);
      if (!nextStatus) {
        return;
      }

      setAiRealtimeStatus(nextStatus);
      if (nextStatus.metrics) {
        setAiRealtimeMetrics(nextStatus.metrics);
      }

      if (nextStatus.phase === "thinking" || nextStatus.phase === "streaming") {
        setIsOtherUserTyping(true);
      } else {
        setIsOtherUserTyping(false);
      }

      if (nextStatus.phase === "error" && nextStatus.error) {
        toast({
          title: "AI request failed",
          description: nextStatus.error,
          variant: "destructive",
        });
      }
    };

    const handleAiMetrics = (payload: unknown) => {
      if (!isAiConversation || !payload || typeof payload !== "object") {
        return;
      }

      const source = payload as Record<string, unknown>;
      const fromUserUuid = String(source.fromUserUuid || source.from_user_uuid || "").trim();
      const toUserUuid = String(source.toUserUuid || source.to_user_uuid || "").trim();
      if (fromUserUuid && fromUserUuid !== userId) {
        return;
      }
      if (toUserUuid && toUserUuid !== currentUserUuid) {
        return;
      }

      const metrics = toAiRealtimeMetrics(source.metrics);
      if (metrics) {
        setAiRealtimeMetrics(metrics);
      }
    };

    const handleTypingStart = (payload: unknown) => {
      const { fromUserUuid, groupUuid } = parseTypingSocketPayload(payload);
      if (!fromUserUuid) {
        return;
      }

      const matchesConversation = isGroupConversation
        ? Boolean(groupConversationUuid) && groupUuid === groupConversationUuid && fromUserUuid !== currentUserUuid
        : fromUserUuid === userId;

      if (!matchesConversation) {
        return;
      }

      setIsOtherUserTyping(true);
      if (otherTypingTimeoutRef.current) {
        clearTimeout(otherTypingTimeoutRef.current);
      }
      otherTypingTimeoutRef.current = setTimeout(() => {
        setIsOtherUserTyping(false);
        otherTypingTimeoutRef.current = null;
      }, 2000);
    };

    const handleTypingStop = (payload: unknown) => {
      const { fromUserUuid, groupUuid } = parseTypingSocketPayload(payload);
      if (!fromUserUuid) {
        return;
      }

      const matchesConversation = isGroupConversation
        ? Boolean(groupConversationUuid) && groupUuid === groupConversationUuid && fromUserUuid !== currentUserUuid
        : fromUserUuid === userId;

      if (!matchesConversation) {
        return;
      }

      if (otherTypingTimeoutRef.current) {
        clearTimeout(otherTypingTimeoutRef.current);
        otherTypingTimeoutRef.current = null;
      }
      setIsOtherUserTyping(false);
    };

    const handleConversationCleared = (payload: {
      user_a: string;
      user_b: string;
      cleared_by: string;
      cleared_at: string;
    }) => {
      const matchesConversation =
        (payload.user_a === currentUserUuid && payload.user_b === userId) ||
        (payload.user_b === currentUserUuid && payload.user_a === userId);

      if (!matchesConversation) {
        return;
      }

      setMessages([]);
      setReplyTo(null);
      setEditingMessage(null);
      setNewMessage("");
      aiPollTokenRef.current += 1;
      aiAnimatedMessageIdsRef.current.clear();
      cancelAiAnimation();
      resetAiRealtime();
      setAiLastActiveAt(null);
      setAiPresenceTick(Date.now());
      setShowAiMentionMenu(false);
      setAiMentionResults([]);
      setAiMentionSelectedIndex(0);
      aiMentionRangeRef.current = null;
      if (otherTypingTimeoutRef.current) {
        clearTimeout(otherTypingTimeoutRef.current);
        otherTypingTimeoutRef.current = null;
      }
      setIsOtherUserTyping(false);
      setHiddenMessageIds([]);
      if (payload.cleared_by !== currentUserUuid) {
        toast({
          title: "Chat cleared",
          description: "This conversation was cleared by the other user.",
        });
      }
    };

    const handleCallIncoming = (payload: unknown) => {
      const incoming = toSocketCallPayload(payload);
      if (!incoming || incoming.fromUserUuid !== userId) {
        return;
      }

      const activeCall = callSessionRef.current;
      if (activeCall && activeCall.callId !== incoming.callId) {
        socket.emit("call:decline", {
          callId: incoming.callId,
          toUserUuid: incoming.fromUserUuid,
          reason: "busy",
        });
        return;
      }

      if (activeCall?.callId === incoming.callId) {
        return;
      }

      const nextSession: CallSessionState = {
        callId: incoming.callId,
        phase: "incoming",
        mode: incoming.mode,
        direction: "incoming",
        peerUuid: incoming.fromUserUuid,
        peerName: incoming.fromDisplayName || otherDisplayName,
        peerAvatar: incoming.fromProfilePictureUrl || otherUser?.profile_picture_url || null,
        startedAt: null,
      };

      setCallSession(nextSession);
      callSessionRef.current = nextSession;
    };

    const handleCallAccepted = (payload: unknown) => {
      const accepted = toSocketCallPayload(payload);
      const activeCall = callSessionRef.current;
      if (
        !accepted ||
        !activeCall ||
        activeCall.callId !== accepted.callId ||
        activeCall.direction !== "outgoing"
      ) {
        return;
      }

      setCallSession((previous) =>
        previous && previous.callId === accepted.callId
          ? {
              ...previous,
              phase: "connecting",
            }
          : previous,
      );

      bootstrapCallConnection({
        callId: activeCall.callId,
        peerUuid: activeCall.peerUuid,
        mode: activeCall.mode,
        createOffer: true,
      }).catch((error) => {
        toast({
          title: "Call failed",
          description: error instanceof Error ? error.message : "Could not establish call",
          variant: "destructive",
        });
        void endCallInternal(true, "setup-failed");
      });
    };

    const handleCallDeclined = (payload: unknown) => {
      if (!payload || typeof payload !== "object") {
        return;
      }
      const source = payload as Record<string, unknown>;
      const callId = String(source.callId || source.call_id || "").trim();
      const activeCall = callSessionRef.current;
      if (!callId || !activeCall || activeCall.callId !== callId) {
        return;
      }

      toast({
        title: "Call declined",
        description: `${activeCall.peerName} declined the call.`,
      });
      void endCallInternal(false, "declined");
    };

    const handleCallEnded = (payload: unknown) => {
      if (!payload || typeof payload !== "object") {
        return;
      }
      const source = payload as Record<string, unknown>;
      const callId = String(source.callId || source.call_id || "").trim();
      const reason = String(source.reason || "").trim();
      const durationSec = Number(source.durationSec || source.duration_sec || 0);
      const activeCall = callSessionRef.current;
      if (!callId || !activeCall || activeCall.callId !== callId) {
        return;
      }

      if (reason && reason !== "declined" && reason !== "ended-by-user") {
        const durationText =
          Number.isFinite(durationSec) && durationSec > 0
            ? ` - ${getCallDurationLabel(Math.floor(durationSec))}`
            : "";
        toast({
          title: "Call ended",
          description: `Call ended (${reason.replace("-", " ")})${durationText}.`,
        });
      }
      void endCallInternal(false, reason || "ended");
    };

    const handleCallSignal = async (payload: unknown) => {
      if (!payload || typeof payload !== "object") {
        return;
      }

      const source = payload as Record<string, unknown>;
      const callId = String(source.callId || source.call_id || "").trim();
      const fromUserUuid = String(source.fromUserUuid || source.from_user_uuid || "").trim();
      if (!callId || !fromUserUuid || fromUserUuid !== userId) {
        return;
      }

      const activeCall = callSessionRef.current;
      if (!activeCall || activeCall.callId !== callId) {
        return;
      }

      try {
        if (!peerConnectionRef.current) {
          await bootstrapCallConnection({
            callId,
            peerUuid: activeCall.peerUuid,
            mode: activeCall.mode,
            createOffer: false,
          });
        }

        const peer = peerConnectionRef.current;
        if (!peer) {
          return;
        }

        const description = source.description as RTCSessionDescriptionInit | null;
        if (description?.type) {
          await peer.setRemoteDescription(new RTCSessionDescription(description));
          await flushPendingCandidates();

          if (description.type === "offer") {
            const localStream = localStreamRef.current || (await ensureLocalStream(activeCall.mode));
            localStream.getTracks().forEach((track) => {
              const existingSender = peer.getSenders().find((sender) => sender.track === track);
              if (!existingSender) {
                peer.addTrack(track, localStream);
              }
            });

            const answer = await peer.createAnswer();
            await peer.setLocalDescription(answer);
            socket.emit("call:signal", {
              callId,
              toUserUuid: activeCall.peerUuid,
              description: peer.localDescription,
            });
            setCallSession((previous) =>
              previous
                ? {
                    ...previous,
                    phase: "connecting",
                  }
                : previous,
            );
          }
        }

        const candidate = source.candidate as RTCIceCandidateInit | null;
        if (candidate) {
          if (peer.remoteDescription) {
            await peer.addIceCandidate(candidate);
          } else {
            pendingCandidatesRef.current.push(candidate);
          }
        }
      } catch (error) {
        toast({
          title: "Call connection error",
          description: error instanceof Error ? error.message : "Signal processing failed",
          variant: "destructive",
        });
        void endCallInternal(true, "signal-error");
      }
    };

    socket.on("message:new", handleNewMessage);
    socket.on("message:update", handleMessageUpdate);
    socket.on("ai:status", handleAiStatus);
    socket.on("ai:stream", handleAiStream);
    socket.on("ai:metrics", handleAiMetrics);
    socket.on("typing:start", handleTypingStart);
    socket.on("typing:stop", handleTypingStop);
    socket.on("conversation:cleared", handleConversationCleared);
    socket.on("call:incoming", handleCallIncoming);
    socket.on("call:accepted", handleCallAccepted);
    socket.on("call:declined", handleCallDeclined);
    socket.on("call:ended", handleCallEnded);
    socket.on("call:signal", handleCallSignal);

    return () => {
      socket.off("user:update", handleUserUpdate);
      socket.off("message:new", handleNewMessage);
      socket.off("message:update", handleMessageUpdate);
      socket.off("ai:status", handleAiStatus);
      socket.off("ai:stream", handleAiStream);
      socket.off("ai:metrics", handleAiMetrics);
      socket.off("typing:start", handleTypingStart);
      socket.off("typing:stop", handleTypingStop);
      socket.off("conversation:cleared", handleConversationCleared);
      socket.off("call:incoming", handleCallIncoming);
      socket.off("call:accepted", handleCallAccepted);
      socket.off("call:declined", handleCallDeclined);
      socket.off("call:ended", handleCallEnded);
      socket.off("call:signal", handleCallSignal);
      if (otherTypingTimeoutRef.current) {
        clearTimeout(otherTypingTimeoutRef.current);
        otherTypingTimeoutRef.current = null;
      }
    };
  }, [
    bootstrapCallConnection,
    cancelAiAnimation,
    endCallInternal,
    ensureLocalStream,
    flushPendingCandidates,
    isAiConversation,
    groupConversationUuid,
    isGroupConversation,
    isProfileView,
    otherDisplayName,
    otherUser?.profile_picture_url,
    otherUser?.uuid,
    resetAiRealtime,
    runLocalAiReplyAnimation,
    setAiRealtimeMetrics,
    setAiRealtimeStatus,
    setAiStreamPreview,
    userId,
    toast,
  ]);

  useEffect(() => {
    const state = (location.state || {}) as {
      autoAcceptCall?: boolean;
      incomingCall?: unknown;
    };

    if (!state.autoAcceptCall || !state.incomingCall || !userId || isProfileView) {
      return;
    }

    const incoming = toSocketCallPayload(state.incomingCall);
    if (!incoming || incoming.fromUserUuid !== userId) {
      return;
    }

    const nextSession: CallSessionState = {
      callId: incoming.callId,
      phase: "incoming",
      mode: incoming.mode,
      direction: "incoming",
      peerUuid: incoming.fromUserUuid,
      peerName: incoming.fromDisplayName || otherDisplayName,
      peerAvatar: incoming.fromProfilePictureUrl || otherUser?.profile_picture_url || null,
      startedAt: null,
    };

    setCallSession(nextSession);
    callSessionRef.current = nextSession;
    void handleAcceptIncomingCall();
    navigate(location.pathname, { replace: true, state: null });
  }, [
    handleAcceptIncomingCall,
    isProfileView,
    location.pathname,
    location.state,
    navigate,
    otherDisplayName,
    otherUser?.profile_picture_url,
    userId,
  ]);

  useEffect(() => {
    if (!callSession) {
      stopRingtone();
      return;
    }

    if (callSession.phase === "incoming") {
      startRingtone("incoming");
      return;
    }

    if (callSession.phase === "outgoing") {
      startRingtone("outgoing");
      return;
    }

    stopRingtone();
  }, [callSession, callSession?.callId, callSession?.phase, startRingtone, stopRingtone]);

  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.muted = isSpeakerMuted;
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.muted = isSpeakerMuted;
    }
  }, [isSpeakerMuted]);

  useEffect(() => {
    if (localStreamRef.current) {
      attachLocalPreview(localStreamRef.current);
    }
  }, [attachLocalPreview, callSession?.callId, isScreenSharing, isVideoEnabled]);

  useEffect(() => {
    if (remoteStreamRef.current) {
      attachRemotePreview(remoteStreamRef.current);
    }
  }, [attachRemotePreview, callSession?.callId]);

  useEffect(() => {
    if (!callSession?.startedAt || callSession.phase !== "active") {
      setCallDurationSeconds(0);
      return;
    }

    const updateDuration = () => {
      setCallDurationSeconds(Math.max(0, Math.floor((Date.now() - callSession.startedAt) / 1000)));
    };

    updateDuration();
    const timer = setInterval(updateDuration, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [callSession?.phase, callSession?.startedAt]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [messages]);

  useEffect(() => {
    return () => {
      const activeCall = callSessionRef.current;
      if (activeCall) {
        const socket = getSocket();
        socket?.emit("call:end", {
          callId: activeCall.callId,
          toUserUuid: activeCall.peerUuid,
          reason: "left-chat",
        });
        clearCallMedia();
        setCallSession(null);
        callSessionRef.current = null;
      }

      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }
      if (otherTypingTimeoutRef.current) {
        clearTimeout(otherTypingTimeoutRef.current);
        otherTypingTimeoutRef.current = null;
      }
      if (typingHeartbeatIntervalRef.current) {
        clearInterval(typingHeartbeatIntervalRef.current);
        typingHeartbeatIntervalRef.current = null;
      }
      if (userId && isTypingRef.current) {
        const socket = getSocket();
        if (socket) {
          if (isGroupConversation && groupConversationUuid) {
      socket.emit("typing:stop", { groupUuid: groupConversationUuid });
    } else {
      socket.emit("typing:stop", { toUserUuid: userId });
    }
        }
        isTypingRef.current = false;
        typingHeartbeatAtRef.current = 0;
      }
      stopRingtone();
      aiPollTokenRef.current += 1;
      cancelAiAnimation();
      setIsOtherUserTyping(false);
    };
  }, [cancelAiAnimation, clearCallMedia, groupConversationUuid, isGroupConversation, stopRingtone, userId]);

  const sendNewChatMessage = useCallback(
    async (rawContent: string) => {
      const content = (rawContent || "").trim();
      if (!content || !currentUser || !userId || isProfileView || conversationMeta.blocked) {
        return;
      }

      const tempId = `temp-${Date.now()}`;
      const clientId =
        typeof globalThis !== "undefined" &&
        globalThis.crypto &&
        typeof globalThis.crypto.randomUUID === "function"
          ? globalThis.crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`;
      const replyToId =
        replyTo?.id && !replyTo.id.startsWith("temp-") ? replyTo.id : null;

      const optimisticMessage: ChatMessage = {
        id: tempId,
        client_id: clientId,
        content,
        sender_id: currentUser.uuid,
        receiver_id: userId,
        created_at: new Date().toISOString(),
        read_at: null,
        status: "sending",
        file_url: null,
        file_type: null,
        reply_to_id: replyToId,
      };

      setMessages((previous) => [...previous, optimisticMessage]);
      setNewMessage("");
      setReplyTo(null);
      if (isAiConversation) {
        aiAnimatedMessageIdsRef.current.clear();
        cancelAiAnimation();
        beginLocalAiThinking(`local-send-${clientId}`);
      }
      setShowAiMentionMenu(false);
      setAiMentionResults([]);
      setAiMentionSelectedIndex(0);
      aiMentionRangeRef.current = null;
      setShowComposerEmojiPicker(false);

      try {
        const saved = await messagesApi.send({
          receiver_id: userId,
          client_id: clientId,
          content,
          reply_to_id: replyToId,
        });

        setMessages((previous) => upsertMessage(previous, saved));
        if (settingsPeerUuid) {
          void settingsApi.save({ clear_draft: true }, settingsPeerUuid).catch(() => {});
          setConversationMeta((previous) => ({ ...previous, draft_message: "" }));
        }
        if (isAiConversation) {
          const sinceIso = String(saved.created_at || optimisticMessage.created_at || new Date().toISOString());
          void pollForAiReplyFallback(sinceIso);
        }
      } catch (error) {
        setMessages((previous) => previous.filter((message) => message.id !== tempId));
        if (isAiConversation) {
          setIsOtherUserTyping(false);
          setAiRealtimeStatus((previous) =>
            previous
              ? {
                  ...previous,
                  phase: "error",
                  message: "AI request failed",
                  error: error instanceof Error ? error.message : "Failed to send message",
                  updatedAt: Date.now(),
                }
              : previous,
          );
        }
        toast({
          title: "Error",
          description: error instanceof Error ? error.message : "Failed to send message",
          variant: "destructive",
        });
      }
    },
    [
      beginLocalAiThinking,
      cancelAiAnimation,
      conversationMeta.blocked,
      currentUser,
      isAiConversation,
      isProfileView,
      pollForAiReplyFallback,
      replyTo?.id,
      setAiRealtimeStatus,
      settingsPeerUuid,
      toast,
      userId,
    ],
  );

  const sendMediaMessage = useCallback(
    async (payload: {
      receiverId: string;
      fileUrl: string;
      fileType: string;
      content?: string;
    }) => {
      if (!currentUser || !payload.receiverId || conversationMeta.blocked) {
        return false;
      }

      try {
        await messagesApi.send({
          receiver_id: payload.receiverId,
          content: payload.content || "",
          file_url: payload.fileUrl,
          file_type: payload.fileType,
        });
        if (settingsPeerUuid) {
          void settingsApi.save({ clear_draft: true }, settingsPeerUuid).catch(() => {});
          setConversationMeta((previous) => ({ ...previous, draft_message: "" }));
        }
        return true;
      } catch (error) {
        toast({
          title: "Send failed",
          description: error instanceof Error ? error.message : "Could not send media message",
          variant: "destructive",
        });
        return false;
      }
    },
    [conversationMeta.blocked, currentUser, settingsPeerUuid, toast],
  );

  const uploadAndSendAttachment = useCallback(
    async (payload: {
      file: File;
      fallbackType: string;
      receiverId: string;
      content?: string;
    }) => {
      if (!payload.receiverId) {
        return false;
      }

      try {
        const uploaded = await uploadApi.upload(payload.file);
        return sendMediaMessage({
          receiverId: payload.receiverId,
          fileUrl: uploaded.file_url,
          fileType: uploaded.file_type || payload.fallbackType,
          content: payload.content,
        });
      } catch (error) {
        toast({
          title: "Upload failed",
          description: error instanceof Error ? error.message : "Could not upload file",
          variant: "destructive",
        });
        return false;
      }
    },
    [sendMediaMessage, toast],
  );

  const clearVoiceRecordTimer = useCallback(() => {
    if (voiceRecordTimerRef.current) {
      clearInterval(voiceRecordTimerRef.current);
      voiceRecordTimerRef.current = null;
    }
  }, []);

  const releaseVoiceRecorderResources = useCallback(() => {
    clearVoiceRecordTimer();

    if (voiceRecordStreamRef.current) {
      voiceRecordStreamRef.current.getTracks().forEach((track) => track.stop());
      voiceRecordStreamRef.current = null;
    }

    voiceRecorderRef.current = null;
    voiceRecordChunksRef.current = [];
  }, [clearVoiceRecordTimer]);

  const finalizeVoiceRecording = useCallback(
    async (mimeTypeFromRecorder: string) => {
      const chunks = [...voiceRecordChunksRef.current];
      const receiverId = voiceRecordTargetUserRef.current;
      const cancelled = voiceRecordCancelledRef.current;
      const mimeType = mimeTypeFromRecorder || "audio/webm";

      setIsRecordingVoice(false);
      setVoiceRecordSeconds(0);
      releaseVoiceRecorderResources();
      voiceRecordTargetUserRef.current = null;
      voiceRecordCancelledRef.current = false;

      if (cancelled) {
        return;
      }

      if (!receiverId) {
        toast({
          title: "Voice note failed",
          description: "No chat is selected for this recording.",
          variant: "destructive",
        });
        return;
      }

      if (chunks.length === 0) {
        toast({
          title: "Voice note too short",
          description: "Record a little longer before sending.",
        });
        return;
      }

      const blob = new Blob(chunks, { type: mimeType });
      if (blob.size < VOICE_MIN_BLOB_BYTES) {
        toast({
          title: "Voice note too short",
          description: "Record a little longer before sending.",
        });
        return;
      }

      const fileExtension = mimeType.includes("mp4") ? "m4a" : "webm";
      const voiceFile = new File([blob], `voice-note-${Date.now()}.${fileExtension}`, {
        type: mimeType,
      });
      await uploadAndSendAttachment({
        file: voiceFile,
        fallbackType: "audio",
        receiverId,
      });
    },
    [releaseVoiceRecorderResources, toast, uploadAndSendAttachment],
  );

  const stopVoiceRecording = useCallback(
    (cancel = false) => {
      voiceRecordCancelledRef.current = cancel;
      const recorder = voiceRecorderRef.current;
      if (!recorder || recorder.state === "inactive") {
        if (cancel) {
          setIsRecordingVoice(false);
          setVoiceRecordSeconds(0);
          releaseVoiceRecorderResources();
          voiceRecordTargetUserRef.current = null;
          voiceRecordCancelledRef.current = false;
        }
        return;
      }

      recorder.stop();
    },
    [releaseVoiceRecorderResources],
  );

  const startVoiceRecording = useCallback(async () => {
    if (!currentUser || !userId || isProfileView || conversationMeta.blocked) {
      return;
    }

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    stopTypingSignal();

    if (
      typeof window === "undefined" ||
      typeof MediaRecorder === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      toast({
        title: "Voice note unavailable",
        description: "Your browser does not support voice recording.",
        variant: "destructive",
      });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const supportedMimeType = VOICE_SUPPORTED_MIME_TYPES.find((mimeType) =>
        MediaRecorder.isTypeSupported(mimeType),
      );
      const recorder = supportedMimeType
        ? new MediaRecorder(stream, { mimeType: supportedMimeType })
        : new MediaRecorder(stream);

      voiceRecorderRef.current = recorder;
      voiceRecordStreamRef.current = stream;
      voiceRecordChunksRef.current = [];
      voiceRecordTargetUserRef.current = userId;
      voiceRecordCancelledRef.current = false;

      setIsRecordingVoice(true);
      setVoiceRecordSeconds(0);
      clearVoiceRecordTimer();
      voiceRecordTimerRef.current = setInterval(() => {
        setVoiceRecordSeconds((previous) => previous + 1);
      }, 1000);

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          voiceRecordChunksRef.current.push(event.data);
        }
      };
      recorder.onerror = () => {
        toast({
          title: "Voice note failed",
          description: "Could not capture microphone audio.",
          variant: "destructive",
        });
        voiceRecordCancelledRef.current = true;
        setIsRecordingVoice(false);
        setVoiceRecordSeconds(0);
        releaseVoiceRecorderResources();
        voiceRecordTargetUserRef.current = null;
        voiceRecordCancelledRef.current = false;
      };
      recorder.onstop = () => {
        void finalizeVoiceRecording(recorder.mimeType || supportedMimeType || "audio/webm");
      };

      recorder.start(200);
    } catch (error) {
      releaseVoiceRecorderResources();
      setIsRecordingVoice(false);
      setVoiceRecordSeconds(0);
      toast({
        title: "Microphone access blocked",
        description:
          error instanceof Error ? error.message : "Allow microphone access to send voice notes.",
        variant: "destructive",
      });
    }
  }, [
    clearVoiceRecordTimer,
    currentUser,
    finalizeVoiceRecording,
    isProfileView,
    releaseVoiceRecorderResources,
    stopTypingSignal,
    toast,
    userId,
  ]);

  const handleVoiceAction = useCallback(() => {
    if (isRecordingVoice) {
      stopVoiceRecording(false);
      return;
    }
    void startVoiceRecording();
  }, [isRecordingVoice, startVoiceRecording, stopVoiceRecording]);

  const handleSendSticker = useCallback(async (stickerUrl: string) => {
    if (!currentUser || !userId || isProfileView) {
      return;
    }

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    stopTypingSignal();

    const sent = await sendMediaMessage({
      receiverId: userId,
      fileUrl: stickerUrl,
      fileType: "image",
    });
    if (sent) {
      setShowStickerPicker(false);
    }
  }, [conversationMeta.blocked, currentUser, isProfileView, sendMediaMessage, stopTypingSignal, userId]);

  useEffect(() => {
    return () => {
      const recorder = voiceRecorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        recorder.onstop = null;
        recorder.stop();
      }

      clearVoiceRecordTimer();
      if (voiceRecordStreamRef.current) {
        voiceRecordStreamRef.current.getTracks().forEach((track) => track.stop());
        voiceRecordStreamRef.current = null;
      }
      voiceRecorderRef.current = null;
      voiceRecordChunksRef.current = [];
      voiceRecordTargetUserRef.current = null;
      voiceRecordCancelledRef.current = false;
    };
  }, [clearVoiceRecordTimer]);

  useEffect(() => {
    if (!isRecordingVoice) {
      return;
    }
    if (!userId || isProfileView) {
      stopVoiceRecording(true);
    }
  }, [isProfileView, isRecordingVoice, stopVoiceRecording, userId]);

  const handleSendQuickLike = useCallback(async () => {
    if (!currentUser || !userId || isProfileView || editingMessage) {
      return;
    }

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    stopTypingSignal();
    await sendNewChatMessage(THUMBS_UP_EMOJI);
  }, [currentUser, editingMessage, isProfileView, sendNewChatMessage, stopTypingSignal, userId]);

  const handleComposerEmojiSelect = useCallback((emoji: string) => {
    const nextValue = `${newMessage}${emoji}`;
    handleMessageInputChange(nextValue, nextValue.length);
    messageInputRef.current?.focus();
  }, [handleMessageInputChange, newMessage]);

  const handleSelectAiMention = useCallback(
    (contact: AppUser) => {
      const mentionRange = aiMentionRangeRef.current;
      const mentionToken = `@${contact.username} `;
      const sourceText = newMessage;

      const start = mentionRange ? mentionRange.start : sourceText.length;
      const end = mentionRange ? mentionRange.end : sourceText.length;
      const safeStart = Math.max(0, Math.min(start, sourceText.length));
      const safeEnd = Math.max(safeStart, Math.min(end, sourceText.length));

      const before = sourceText.slice(0, safeStart);
      const after = sourceText.slice(safeEnd);
      const nextValue = `${before}${mentionToken}${after}`;
      const nextCursor = before.length + mentionToken.length;

      handleMessageInputChange(nextValue, nextCursor);
      setShowAiMentionMenu(false);
      setAiMentionResults([]);
      setAiMentionSelectedIndex(0);
      aiMentionRangeRef.current = null;

      requestAnimationFrame(() => {
        const input = messageInputRef.current;
        if (!input) {
          return;
        }
        input.focus();
        input.setSelectionRange(nextCursor, nextCursor);
        input.style.height = "auto";
        const nextHeight = Math.min(Math.max(input.scrollHeight, 24), 120);
        input.style.height = `${nextHeight}px`;
      });
    },
    [handleMessageInputChange, newMessage],
  );

  const handleSendMessage = useCallback(
    async (event?: React.FormEvent) => {
      event?.preventDefault();
      if (!currentUser || !userId || isProfileView || isRecordingVoice) {
        return;
      }

      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }
      stopTypingSignal();

      const content = newMessage.trim();
      if (!content) {
        return;
      }

      if (editingMessage) {
        if (editingMessage.status === "deleted") {
          setEditingMessage(null);
          setNewMessage("");
          setShowAiMentionMenu(false);
          setAiMentionResults([]);
          setAiMentionSelectedIndex(0);
          aiMentionRangeRef.current = null;
          toast({
            title: "Edit unavailable",
            description: "This message was already removed.",
            variant: "destructive",
          });
          return;
        }

        const originalMessage = editingMessage;
        const originalText = (originalMessage.content || "").trim();
        if (content === originalText) {
          setEditingMessage(null);
          setNewMessage("");
          setShowAiMentionMenu(false);
          setAiMentionResults([]);
          setAiMentionSelectedIndex(0);
          aiMentionRangeRef.current = null;
          return;
        }

        setMessages((previous) =>
          previous.map((item) =>
            item.id === originalMessage.id
              ? {
                  ...item,
                  content,
                  edited_at: new Date().toISOString(),
                }
              : item,
          ),
        );
        setEditingMessage(null);
        setNewMessage("");
        setShowAiMentionMenu(false);
        setAiMentionResults([]);
        setAiMentionSelectedIndex(0);
        aiMentionRangeRef.current = null;

        try {
          await messagesApi.edit(originalMessage.id, content);
        } catch (error) {
          setMessages((previous) =>
            previous.map((item) => (item.id === originalMessage.id ? originalMessage : item)),
          );
          setEditingMessage(originalMessage);
          setNewMessage(content);
          setShowAiMentionMenu(false);
          setAiMentionResults([]);
          setAiMentionSelectedIndex(0);
          aiMentionRangeRef.current = null;
          toast({
            title: "Edit failed",
            description: error instanceof Error ? error.message : "Could not edit message",
            variant: "destructive",
          });
        }
        return;
      }

      await sendNewChatMessage(content);
    },
    [
      currentUser,
      editingMessage,
      isProfileView,
      isRecordingVoice,
      newMessage,
      sendNewChatMessage,
      stopTypingSignal,
      toast,
      userId,
    ],
  );

  const handleComposerKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (showAiMentionMenu && aiMentionResults.length > 0) {
        if (event.key === "ArrowDown") {
          event.preventDefault();
          setAiMentionSelectedIndex((previous) =>
            previous + 1 >= aiMentionResults.length ? 0 : previous + 1,
          );
          return;
        }

        if (event.key === "ArrowUp") {
          event.preventDefault();
          setAiMentionSelectedIndex((previous) =>
            previous - 1 < 0 ? aiMentionResults.length - 1 : previous - 1,
          );
          return;
        }

        if (event.key === "Escape") {
          event.preventDefault();
          setShowAiMentionMenu(false);
          setAiMentionResults([]);
          setAiMentionSelectedIndex(0);
          aiMentionRangeRef.current = null;
          return;
        }

        const shouldCommitMention =
          event.key === "Tab" || (event.key === "Enter" && !event.shiftKey);
        if (shouldCommitMention) {
          event.preventDefault();
          const selectedContact =
            aiMentionResults[aiMentionSelectedIndex] || aiMentionResults[0];
          if (selectedContact) {
            handleSelectAiMention(selectedContact);
          }
          return;
        }
      }

      if (event.key !== "Enter") {
        return;
      }
      if (event.shiftKey) {
        return;
      }

      event.preventDefault();
      if (isRecordingVoice) {
        return;
      }

      const hasMessageText = Boolean(newMessage.trim());
      const hasEditText = Boolean(editingMessage && newMessage.trim());
      if (!hasMessageText && !hasEditText) {
        return;
      }

      void handleSendMessage();
    },
    [
      aiMentionResults,
      aiMentionSelectedIndex,
      editingMessage,
      handleSelectAiMention,
      isRecordingVoice,
      newMessage,
      handleSendMessage,
      showAiMentionMenu,
    ],
  );

  const handleDeleteMessage = async (messageId: string) => {
    let previousMessage: ChatMessage | undefined;
    setMessages((previous) => {
      previousMessage = previous.find((message) => message.id === messageId);
      if (!previousMessage) {
        return previous;
      }
      return previous.map((message) =>
        message.id === messageId
          ? {
              ...message,
              content: "This message was removed",
              status: "deleted",
            }
          : message,
      );
    });
    if (editingMessage?.id === messageId) {
      setEditingMessage(null);
      setNewMessage("");
    }
    if (replyTo?.id === messageId) {
      setReplyTo(null);
    }

    try {
      await messagesApi.delete(messageId);
    } catch (error) {
      if (previousMessage) {
        setMessages((previous) =>
          previous.map((message) =>
            message.id === messageId ? previousMessage || message : message,
          ),
        );
      }
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to delete message",
        variant: "destructive",
      });
    }
  };

  const handleEditMessage = (message: ChatMessage) => {
    if (message.status === "deleted") {
      return;
    }

    setReplyTo(null);
    setEditingMessage(message);
    setNewMessage(message.content || "");
    setShowAiMentionMenu(false);
    setAiMentionResults([]);
    setAiMentionSelectedIndex(0);
    aiMentionRangeRef.current = null;
    messageInputRef.current?.focus();
  };

  const handleReactToMessage = async (messageId: string, emoji: string) => {
    try {
      const updated = await messagesApi.react(messageId, emoji);
      setMessages((previous) => upsertMessage(previous, updated));
    } catch (error) {
      toast({
        title: "Reaction failed",
        description: error instanceof Error ? error.message : "Could not add reaction",
        variant: "destructive",
      });
    }
  };

  const handleRemoveForMe = (messageId: string) => {
    setHiddenMessageIds((previous) =>
      previous.includes(messageId) ? previous : [...previous, messageId],
    );
  };

  const handleForwardMessage = (message: ChatMessage) => {
    const text = (message.content || "").trim();
    if (!text) {
      toast({
        title: "Forward unavailable",
        description: "Only text messages can be forwarded right now.",
      });
      return;
    }

    setEditingMessage(null);
    setReplyTo(null);
    setNewMessage(text);
    setShowAiMentionMenu(false);
    setAiMentionResults([]);
    setAiMentionSelectedIndex(0);
    aiMentionRangeRef.current = null;
    messageInputRef.current?.focus();
    toast({
      title: "Forward ready",
      description: "Message copied into the composer.",
    });
  };

  const handlePinMessage = async (message: ChatMessage) => {
    try {
      const updated = await messagesApi.pin(message.id, !message.pinned);
      setMessages((previous) => upsertMessage(previous, updated));
    } catch (error) {
      toast({
        title: "Pin failed",
        description: error instanceof Error ? error.message : "Could not change pin state",
        variant: "destructive",
      });
    }
  };

  const handleThemeChange = async (themeId: string) => {
    const nextTheme = themes.find((theme) => theme.id === themeId);
    if (!nextTheme) {
      return;
    }

    const previousTheme = activeTheme;
    setActiveTheme(nextTheme);

    try {
      await settingsApi.save({ theme: nextTheme.id }, settingsPeerUuid);
    } catch {
      setActiveTheme(previousTheme);
      toast({
        title: "Theme update failed",
        description: "Could not save theme for this conversation.",
        variant: "destructive",
      });
    }
  };

  const saveConversationMetaPatch = useCallback(
    async (patch: Parameters<typeof settingsApi.save>[0]) => {
      if (!settingsPeerUuid) {
        return null;
      }
      const saved = await settingsApi.save(patch, settingsPeerUuid);
      setConversationMeta((previous) => ({
        ...previous,
        pinned: Boolean(saved.pinned),
        muted: Boolean(saved.muted),
        archived: Boolean(saved.archived),
        blocked: Boolean(saved.blocked),
        draft_message: String(saved.draft_message || ""),
        report_reason: String(saved.report_reason || ""),
        reported_at: saved.reported_at || null,
      }));
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("chat:conversation-settings-updated", {
          detail: {
            peerUuid: settingsPeerUuid,
            pinned: Boolean(saved.pinned),
            muted: Boolean(saved.muted),
            archived: Boolean(saved.archived),
            blocked: Boolean(saved.blocked),
          },
        }));
      }
      return saved;
    },
    [settingsPeerUuid],
  );

  const loadOlderMessages = useCallback(async () => {
    if (!userId || isProfileView || isLoadingOlderMessages || !hasMoreMessages || !messagePageCursor) {
      return;
    }
    setIsLoadingOlderMessages(true);
    try {
      const response = await messagesApi.listByUserPage(userId, { limit: 60, before: messagePageCursor, mark_read: false });
      setMessages((previous) => dedupeById([...response.messages, ...previous]));
      setHasMoreMessages(Boolean(response.page?.has_more));
      setMessagePageCursor(response.page?.next_before || null);
    } catch (error) {
      toast({
        title: "Could not load older messages",
        description: error instanceof Error ? error.message : "Request failed",
        variant: "destructive",
      });
    } finally {
      setIsLoadingOlderMessages(false);
    }
  }, [hasMoreMessages, isLoadingOlderMessages, isProfileView, messagePageCursor, toast, userId]);

  const runConversationSearch = useCallback(async (query: string) => {
    const trimmed = query.trim();
    if (!userId || isProfileView || !trimmed) {
      setConversationSearchResults([]);
      return;
    }
    setIsSearchingConversation(true);
    try {
      const result = await messagesApi.searchInConversation(userId, trimmed, 40);
      setConversationSearchResults(result.messages);
    } catch (error) {
      toast({
        title: "Search failed",
        description: error instanceof Error ? error.message : "Could not search this conversation",
        variant: "destructive",
      });
    } finally {
      setIsSearchingConversation(false);
    }
  }, [isProfileView, toast, userId]);

  const openMediaGallery = useCallback(async () => {
    if (!userId || isProfileView) {
      return;
    }
    setShowMediaGallery(true);
    setIsLoadingMediaGallery(true);
    try {
      const response = await messagesApi.listMedia(userId, 80);
      setMediaGalleryItems(response.messages);
    } catch (error) {
      toast({
        title: "Could not load media",
        description: error instanceof Error ? error.message : "Media gallery failed",
        variant: "destructive",
      });
    } finally {
      setIsLoadingMediaGallery(false);
    }
  }, [isProfileView, toast, userId]);

  const handleToggleConversationPin = useCallback(async () => {
    try {
      await saveConversationMetaPatch({ pinned: !conversationMeta.pinned });
    } catch (error) {
      toast({ title: "Update failed", description: error instanceof Error ? error.message : "Could not pin chat", variant: "destructive" });
    }
  }, [conversationMeta.pinned, saveConversationMetaPatch, toast]);

  const handleToggleConversationMute = useCallback(async () => {
    try {
      await saveConversationMetaPatch({ muted: !conversationMeta.muted });
    } catch (error) {
      toast({ title: "Update failed", description: error instanceof Error ? error.message : "Could not mute chat", variant: "destructive" });
    }
  }, [conversationMeta.muted, saveConversationMetaPatch, toast]);

  const handleToggleConversationArchive = useCallback(async () => {
    try {
      await saveConversationMetaPatch({ archived: !conversationMeta.archived });
    } catch (error) {
      toast({ title: "Update failed", description: error instanceof Error ? error.message : "Could not archive chat", variant: "destructive" });
    }
  }, [conversationMeta.archived, saveConversationMetaPatch, toast]);

  const handleToggleConversationBlock = useCallback(async () => {
    const nextBlocked = !conversationMeta.blocked;
    const confirmed = window.confirm(nextBlocked ? "Block this contact? You will not be able to send messages until unblocked." : "Unblock this contact?");
    if (!confirmed) {
      return;
    }
    try {
      await saveConversationMetaPatch({ blocked: nextBlocked });
      toast({ title: nextBlocked ? "Contact blocked" : "Contact unblocked" });
    } catch (error) {
      toast({ title: "Update failed", description: error instanceof Error ? error.message : "Could not change block state", variant: "destructive" });
    }
  }, [conversationMeta.blocked, saveConversationMetaPatch, toast]);

  const handleReportContact = useCallback(async () => {
    const reason = window.prompt("Report reason (optional):", conversationMeta.report_reason || "") || "";
    try {
      await saveConversationMetaPatch({ report_contact: true, report_reason: reason });
      toast({ title: "Contact reported", description: "Your report was saved for review." });
    } catch (error) {
      toast({ title: "Report failed", description: error instanceof Error ? error.message : "Could not submit report", variant: "destructive" });
    }
  }, [conversationMeta.report_reason, saveConversationMetaPatch, toast]);

  const handleClearAllChats = async () => {
    if (!userId || isClearingChats) {
      return;
    }

    const confirmed = window.confirm(
      "Clear all messages in this chat for both users? This action cannot be undone.",
    );
    if (!confirmed) {
      return;
    }

    setIsClearingChats(true);
    try {
      await messagesApi.clearConversation(userId);
      setMessages([]);
      setReplyTo(null);
      setEditingMessage(null);
      setNewMessage("");
      setShowAiMentionMenu(false);
      setAiMentionResults([]);
      setAiMentionSelectedIndex(0);
      aiMentionRangeRef.current = null;
      setHiddenMessageIds([]);
      setAiLastActiveAt(null);
      setAiPresenceTick(Date.now());
      toast({
        title: "Chat cleared",
        description: "All messages in this conversation were removed.",
      });
    } catch (error) {
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to clear conversation",
        variant: "destructive",
      });
    } finally {
      setIsClearingChats(false);
    }
  };

  const handleFileUpload = async (file: File, type: string) => {
    if (!currentUser || !userId || isProfileView) {
      return;
    }

    const sent = await uploadAndSendAttachment({
      file,
      fallbackType: type,
      receiverId: userId,
    });
    if (sent) {
      setShowAttachmentMenu(false);
    }
  };

  const handleProfileImageUpload = async (file: File) => {
    if (!currentUser) {
      return;
    }

    setIsUploadingProfileImage(true);
    try {
      const uploaded = await uploadApi.upload(file);
      const updatedUser = await usersApi.updateProfile({
        profile_picture_url: uploaded.file_url,
      });

      setCurrentUser(updatedUser);

      const session = getSession();
      if (session?.token) {
        saveSession({
          token: session.token,
          user: updatedUser,
        });
      }

      toast({
        title: "Profile updated",
        description: "Your profile picture was updated successfully.",
      });
    } catch (error) {
      toast({
        title: "Profile update failed",
        description: error instanceof Error ? error.message : "Could not update profile picture",
        variant: "destructive",
      });
    } finally {
      setIsUploadingProfileImage(false);
    }
  };

  const handleSavePublicProfileDetails = async (input: {
    bio: string;
    website_url: string;
    social_links: {
      x: string;
      instagram: string;
      facebook: string;
      linkedin: string;
      github: string;
      youtube: string;
    };
  }) => {
    if (!currentUser) {
      return;
    }

    setIsSavingProfileDetails(true);
    try {
      const updatedUser = await usersApi.updateProfile(input);
      setCurrentUser(updatedUser);

      const session = getSession();
      if (session?.token) {
        saveSession({
          token: session.token,
          user: updatedUser,
        });
      }

      toast({
        title: "Profile updated",
        description: "Your public profile details were saved.",
      });
    } catch (error) {
      toast({
        title: "Profile update failed",
        description: error instanceof Error ? error.message : "Could not save profile details",
        variant: "destructive",
      });
    } finally {
      setIsSavingProfileDetails(false);
    }
  };

  useEffect(() => {
    if (!settingsPeerUuid || isProfileView || editingMessage) {
      return;
    }
    if ((conversationMeta.draft_message || "") === newMessage) {
      return;
    }
    if (draftSaveTimerRef.current) {
      clearTimeout(draftSaveTimerRef.current);
    }
    draftSaveTimerRef.current = setTimeout(() => {
      void saveConversationMetaPatch({ draft_message: newMessage }).catch(() => {});
      draftSaveTimerRef.current = null;
    }, 450);
    return () => {
      if (draftSaveTimerRef.current) {
        clearTimeout(draftSaveTimerRef.current);
      }
    };
  }, [conversationMeta.draft_message, editingMessage, isProfileView, newMessage, saveConversationMetaPatch, settingsPeerUuid]);

  useEffect(() => {
    if (!showConversationSearch) {
      setConversationSearchResults([]);
      setIsSearchingConversation(false);
      return;
    }
    const trimmed = conversationSearchQuery.trim();
    if (!trimmed) {
      setConversationSearchResults([]);
      setIsSearchingConversation(false);
      return;
    }
    const timer = setTimeout(() => {
      void runConversationSearch(conversationSearchQuery);
    }, 260);
    return () => clearTimeout(timer);
  }, [conversationSearchQuery, runConversationSearch, showConversationSearch]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopTypingSignal();
      }
    };
    const handleBlur = () => {
      stopTypingSignal();
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleBlur);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleBlur);
    };
  }, [stopTypingSignal]);

  const visibleMessages = messages.filter(
    (message) =>
      !hiddenMessageIds.includes(message.id) && !animatedAiMessageIds.includes(message.id),
  );
  const latestAiMessageMetrics = [...messages]
    .reverse()
    .find((message) => message.sender_id === AI_CONTACT_UUID && message.ai_meta?.metrics)?.ai_meta
    ?.metrics || null;
  const callStatusLabel = callSession
    ? callSession.phase === "incoming"
      ? "Incoming call"
      : callSession.phase === "outgoing"
        ? "Calling..."
        : callSession.phase === "connecting"
          ? "Connecting..."
          : "In call"
    : "";
  const callDurationLabel = getCallDurationLabel(callDurationSeconds);

  return (
    <div className="safe-x safe-top safe-bottom flex h-[100dvh] overflow-hidden bg-background md:gap-4 md:p-4">
      <div className="hidden md:flex w-1/4 min-w-[250px] max-w-sm flex-col bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
        <ContactList />
      </div>

      <div
        className={`flex-1 flex flex-col min-w-0 md:border md:border-border md:rounded-2xl overflow-hidden shadow-sm ${
          activeTheme?.background || "bg-background"
        }`}
      >
        <div className="z-10 flex h-16 items-center gap-2 border-b border-white/10 bg-black/20 px-2 sm:gap-3 sm:px-4 backdrop-blur-md">
          {!isProfileView && (
            <button
              onClick={() => navigate("/chat/profile")}
              className="md:hidden inline-flex h-11 w-11 items-center justify-center rounded-xl hover:bg-white/10 transition-colors"
              aria-label="Back to profile"
            >
              <ArrowLeft className="w-5 h-5 text-foreground" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowMobileContacts(true)}
            className="md:hidden inline-flex h-11 w-11 items-center justify-center rounded-xl hover:bg-white/10 transition-colors"
            aria-label="Open contacts"
            title="Contacts"
          >
            <Users className="w-5 h-5 text-foreground" />
          </button>

          <div className="flex items-center gap-3 flex-1">
            <div className="relative">
              {isProfileView ? (
                currentUser?.profile_picture_url ? (
                  <img
                    src={currentUser.profile_picture_url}
                    alt={currentUser?.display_name || "Profile"}
                    className="w-10 h-10 rounded-full object-cover border border-white/10"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-zinc-700 text-zinc-100 flex items-center justify-center font-semibold">
                    {(currentUser?.display_name || "P")[0]}
                  </div>
                )
              ) : isGroupConversation ? (
                activeGroup?.profile_picture_url ? (
                  <img
                    src={activeGroup.profile_picture_url}
                    alt={headerDisplayName}
                    className="w-10 h-10 rounded-full object-cover border border-white/10"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-zinc-700 text-zinc-100 flex items-center justify-center font-semibold">
                    {(activeGroup?.name || "G")[0]}
                  </div>
                )
              ) : (
                otherUser?.profile_picture_url ? (
                  <img
                    src={otherUser.profile_picture_url}
                    alt={otherDisplayName}
                    className="w-10 h-10 rounded-full object-cover border border-white/10"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-zinc-700 text-zinc-100 flex items-center justify-center font-semibold">
                    {otherDisplayName[0] || "?"}
                  </div>
                )
              )}

              {canUseCallControls && isOtherUserOnline && (
                <div className="absolute bottom-0 right-0 w-3 h-3 bg-green-500 rounded-full border-2 border-transparent" />
              )}
            </div>
            <div>
              <h2 className="font-semibold text-foreground">
                {headerDisplayName}
              </h2>
              <p className="text-xs text-muted-foreground">{headerStatusText}</p>
            </div>
          </div>

          {canUseCallControls && (
            <>
              <button
                type="button"
                onClick={() => {
                  void handleStartCall("audio");
                }}
                disabled={Boolean(callSession)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl hover:bg-white/10 transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:h-10 sm:w-10"
                aria-label="Start voice call"
                title="Voice call"
              >
                <Phone className="w-5 h-5 text-foreground" />
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleStartCall("video");
                }}
                disabled={Boolean(callSession)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl hover:bg-white/10 transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:h-10 sm:w-10"
                aria-label="Start video call"
                title="Video call"
              >
                <Video className="w-5 h-5 text-foreground" />
              </button>
            </>
          )}

          {canUseContactQuickActions && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl hover:bg-white/10 transition-colors sm:h-10 sm:w-10"
                  aria-label="More chat actions"
                  title="More actions"
                >
                  <MoreVertical className="w-5 h-5 text-foreground" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-52"
              >
                <DropdownMenuItem
                  className="cursor-pointer gap-2"
                  onClick={() => setShowContactProfileDialog(true)}
                >
                  <UserRound className="h-4 w-4" />
                  View Profile
                </DropdownMenuItem>
                <DropdownMenuItem className="cursor-pointer gap-2" onClick={() => setShowConversationSearch((previous) => !previous)}>
                  <Search className="h-4 w-4" />
                  {showConversationSearch ? "Hide search" : "Search messages"}
                </DropdownMenuItem>
                <DropdownMenuItem className="cursor-pointer gap-2" onClick={() => { void openMediaGallery(); }}>
                  <Image className="h-4 w-4" />
                  Media gallery
                </DropdownMenuItem>
                <DropdownMenuItem className="cursor-pointer gap-2" onClick={() => { void handleToggleConversationPin(); }}>
                  {conversationMeta.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                  {conversationMeta.pinned ? "Unpin chat" : "Pin chat"}
                </DropdownMenuItem>
                <DropdownMenuItem className="cursor-pointer gap-2" onClick={() => { void handleToggleConversationMute(); }}>
                  {conversationMeta.muted ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
                  {conversationMeta.muted ? "Unmute chat" : "Mute chat"}
                </DropdownMenuItem>
                <DropdownMenuItem className="cursor-pointer gap-2" onClick={() => { void handleToggleConversationArchive(); }}>
                  {conversationMeta.archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
                  {conversationMeta.archived ? "Unarchive chat" : "Archive chat"}
                </DropdownMenuItem>
                <DropdownMenuItem className="cursor-pointer gap-2" onClick={() => { void handleToggleConversationBlock(); }}>
                  {conversationMeta.blocked ? <ShieldCheck className="h-4 w-4" /> : <ShieldAlert className="h-4 w-4" />}
                  {conversationMeta.blocked ? "Unblock contact" : "Block contact"}
                </DropdownMenuItem>
                <DropdownMenuItem className="cursor-pointer gap-2" onClick={() => { void handleReportContact(); }}>
                  <Flag className="h-4 w-4" />
                  Report contact
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="cursor-pointer gap-2 md:hidden"
                  onClick={() => setShowSettings(true)}
                >
                  <Settings2 className="h-4 w-4" />
                  Chat Settings
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {!isGroupConversation && (
            <button
              onClick={() => setShowSettings(true)}
              className="md:hidden inline-flex h-11 w-11 items-center justify-center rounded-xl hover:bg-white/10 transition-colors"
            >
              <Settings2 className="w-5 h-5 text-foreground" />
            </button>
          )}
        </div>

        {isProfileView ? (
          <div className="flex-1 overflow-auto px-3 py-3 sm:p-4">
            <ProfilePanel
              profileUser={currentUser}
              isOwnProfile
              isUploading={isUploadingProfileImage}
              isSaving={isSavingProfileDetails}
              onUploadProfileImage={handleProfileImageUpload}
              onSaveProfileDetails={handleSavePublicProfileDetails}
            />
          </div>
        ) : showContactProfileDialog && otherUser ? (
          <div className="flex-1 overflow-auto px-3 py-3 sm:p-4">
            <div className="mx-auto w-full max-w-3xl space-y-3">
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-zinc-900/45 px-4 py-3 backdrop-blur-xl">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.12em] text-zinc-400">Contact profile</p>
                  <p className="mt-1 text-sm text-zinc-200">Viewing public profile for {otherDisplayName}</p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setShowContactProfileDialog(false)}
                  className="h-10 rounded-xl border border-white/10 bg-black/20 px-3 text-zinc-100 hover:bg-black/30"
                >
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Back to chat
                </Button>
              </div>
              <ProfilePanel
                profileUser={otherUser}
                isOwnProfile={false}
              />
            </div>
          </div>
        ) : callSession ? (
          <div className="flex-1 px-3 py-3 sm:p-4">
            <div className="relative h-full overflow-hidden rounded-2xl sm:rounded-3xl border border-white/15 bg-black/35 shadow-2xl backdrop-blur-2xl animate-slide-up">
              <div className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full bg-primary/25 blur-3xl" />
              <div className="pointer-events-none absolute -left-10 -bottom-10 h-40 w-40 rounded-full bg-cyan-400/20 blur-3xl" />
              {remoteHasVideo ? (
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  className="absolute inset-0 h-full w-full object-cover"
                />
              ) : (
                <div className={`absolute inset-0 ${activeTheme.background} opacity-80`} />
              )}

              <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-black/80" />

              <div className="absolute left-4 right-4 top-4 sm:left-5 sm:right-5 sm:top-5 flex items-start justify-between gap-3 sm:gap-4">
                <div>
                  <p className="text-lg font-semibold text-zinc-100">{callSession.peerName}</p>
                  <p className="text-sm text-zinc-300">
                    {callStatusLabel}
                    {callSession.phase === "active" ? ` - ${callDurationLabel}` : ""}
                  </p>
                </div>
                {callSession.phase === "active" && (
                  <div className="rounded-full border border-white/20 bg-black/35 px-3 py-1 text-xs font-medium text-zinc-200">
                    {callSession.mode === "video" ? "Video" : "Audio"}
                  </div>
                )}
              </div>

              {!remoteHasVideo && (
                <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
                  {callSession.peerAvatar ? (
                    <div className="relative">
                      {(callSession.phase === "incoming" || callSession.phase === "outgoing") && (
                        <span className="absolute inset-0 rounded-full border border-primary/60 animate-ping" />
                      )}
                      <img
                        src={callSession.peerAvatar}
                        alt={callSession.peerName}
                        className="relative h-28 w-28 rounded-full border border-white/20 object-cover shadow-xl"
                      />
                    </div>
                  ) : (
                    <div className="relative flex h-28 w-28 items-center justify-center rounded-full border border-white/20 bg-white/10 text-4xl font-semibold text-zinc-100 shadow-xl">
                      {(callSession.phase === "incoming" || callSession.phase === "outgoing") && (
                        <span className="absolute inset-0 rounded-full border border-primary/60 animate-ping" />
                      )}
                      <span className="relative">{(callSession.peerName || "?")[0]}</span>
                    </div>
                  )}
                  <p className="mt-4 text-sm text-zinc-300">
                    {callSession.phase === "incoming"
                      ? `${callSession.peerName} is calling you`
                      : callSession.phase === "outgoing"
                        ? "Waiting for answer..."
                        : callSession.phase === "connecting"
                          ? "Setting up media..."
                          : "Call is live"}
                  </p>
                </div>
              )}

              {(isVideoEnabled || isScreenSharing) && (
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="absolute bottom-24 right-3 h-20 w-32 rounded-2xl border border-white/20 bg-black/50 object-cover shadow-xl sm:bottom-28 sm:right-5 sm:h-28 sm:w-44"
                />
              )}

              <audio ref={remoteAudioRef} autoPlay playsInline />

              {callSession.phase === "incoming" ? (
                <div className="absolute bottom-[calc(0.75rem+var(--safe-area-bottom))] left-1/2 flex w-[calc(100%-1rem)] max-w-md -translate-x-1/2 items-center justify-center gap-2 sm:gap-3">
                  <Button
                    type="button"
                    onClick={handleDeclineIncomingCall}
                    className="h-12 min-w-0 flex-1 rounded-full bg-red-500/90 px-4 sm:px-6 text-white hover:bg-red-500"
                  >
                    <PhoneOff className="mr-2 h-4 w-4" />
                    Decline
                  </Button>
                  <Button
                    type="button"
                    onClick={handleAcceptIncomingCall}
                    className="h-12 min-w-0 flex-1 rounded-full bg-emerald-500/90 px-4 sm:px-6 text-white hover:bg-emerald-500"
                  >
                    <Phone className="mr-2 h-4 w-4" />
                    Accept
                  </Button>
                </div>
              ) : (
                <div className="absolute bottom-[calc(0.75rem+var(--safe-area-bottom))] left-1/2 flex w-[calc(100%-1rem)] max-w-lg -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-2xl sm:rounded-full border border-white/20 bg-black/45 px-3 py-2 backdrop-blur-xl">
                  <Button
                    type="button"
                    onClick={handleToggleMic}
                    size="icon"
                    className="h-10 w-10 rounded-full bg-white/10 text-zinc-100 hover:bg-white/20"
                    title={isMicMuted ? "Unmute microphone" : "Mute microphone"}
                  >
                    {isMicMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  </Button>

                  <Button
                    type="button"
                    onClick={handleToggleSpeaker}
                    size="icon"
                    className="h-10 w-10 rounded-full bg-white/10 text-zinc-100 hover:bg-white/20"
                    title={isSpeakerMuted ? "Unmute speaker" : "Mute speaker"}
                  >
                    {isSpeakerMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                  </Button>

                  <Button
                    type="button"
                    onClick={() => {
                      void handleToggleVideo();
                    }}
                    size="icon"
                    className="h-10 w-10 rounded-full bg-white/10 text-zinc-100 hover:bg-white/20"
                    title={isVideoEnabled ? "Switch to audio" : "Switch to video"}
                  >
                    {isVideoEnabled ? <VideoOff className="h-4 w-4" /> : <Video className="h-4 w-4" />}
                  </Button>

                  <Button
                    type="button"
                    onClick={() => {
                      void handleToggleScreenShare();
                    }}
                    size="icon"
                    className={`h-10 w-10 rounded-full ${
                      isScreenSharing
                        ? "bg-primary text-primary-foreground hover:bg-primary/90"
                        : "bg-white/10 text-zinc-100 hover:bg-white/20"
                    }`}
                    title={isScreenSharing ? "Stop sharing" : "Share screen"}
                  >
                    <MonitorUp className="h-4 w-4" />
                  </Button>

                  <Button
                    type="button"
                    onClick={() => {
                      void endCallInternal(true, "ended-by-user");
                    }}
                    size="icon"
                    className="h-10 w-10 rounded-full bg-red-500/90 text-white hover:bg-red-500"
                    title="End call"
                  >
                    <PhoneOff className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <>
            {(conversationMeta.blocked || showConversationSearch || showMediaGallery) && (
              <div className="px-4 pt-3 space-y-2">
                {conversationMeta.blocked && (
                  <div className="rounded-2xl border border-amber-400/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                    This contact is blocked. Sending messages and attachments is disabled until you unblock them.
                  </div>
                )}
                {showConversationSearch && (
                  <div className="rounded-2xl border border-white/10 bg-white/5 p-3 backdrop-blur-xl">
                    <div className="flex items-center gap-2">
                      <Search className="h-4 w-4 text-muted-foreground" />
                      <input
                        value={conversationSearchQuery}
                        onChange={(event) => setConversationSearchQuery(event.target.value)}
                        placeholder="Search inside this chat..."
                        className="h-8 flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none"
                      />
                      {isSearchingConversation && <span className="text-[10px] text-muted-foreground">Searching...</span>}
                    </div>
                    {conversationSearchQuery.trim() && (
                      <div className="mt-2 max-h-40 space-y-1 overflow-y-auto">
                        {conversationSearchResults.length === 0 && !isSearchingConversation ? (
                          <p className="text-xs text-muted-foreground">No matches found.</p>
                        ) : (
                          conversationSearchResults.map((result) => (
                            <button
                              key={result.id}
                              type="button"
                              onClick={() => {
                                const target = document.getElementById("msg-" + result.id);
                                target?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "center" });
                              }}
                              className="w-full rounded-xl border border-white/5 bg-black/10 px-2.5 py-2 text-left hover:bg-white/5"
                            >
                              <p className="truncate text-xs text-zinc-200">{(result.content || result.file_type || "Message").trim() || "Message"}</p>
                              <p className="mt-0.5 text-[10px] text-zinc-400">{format(new Date(result.created_at), "MMM d, HH:mm")}</p>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                )}
                {showMediaGallery && (
                  <div className="rounded-2xl border border-white/10 bg-white/5 p-3 backdrop-blur-xl">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">Media gallery</p>
                      <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setShowMediaGallery(false)}>Close</Button>
                    </div>
                    {isLoadingMediaGallery ? (
                      <p className="text-xs text-muted-foreground">Loading media...</p>
                    ) : mediaGalleryItems.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No media in this conversation yet.</p>
                    ) : (
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                        {mediaGalleryItems.slice(0, 48).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              if (item.file_type === "image") {
                                setViewingImageId(item.id);
                              } else if (item.file_url) {
                                window.open(item.file_url, "_blank", "noopener,noreferrer");
                              }
                            }}
                            className="group relative aspect-square overflow-hidden rounded-xl border border-white/10 bg-black/20"
                          >
                            {item.file_type === "image" && item.file_url ? (
                              <img src={item.file_url} alt="Media" className="h-full w-full object-cover transition-transform group-hover:scale-105" />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-[11px] text-zinc-300">
                                {item.file_type === "video" ? "Video" : item.file_type === "audio" ? "Audio" : "File"}
                              </div>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
            <div className="flex-1 overflow-auto px-3 py-3 sm:p-4 space-y-3">
              {!showConversationSearch && hasMoreMessages && (
                <div className="flex justify-center pb-1">
                  <Button type="button" variant="ghost" onClick={() => { void loadOlderMessages(); }} disabled={isLoadingOlderMessages} className="h-8 rounded-full border border-white/10 bg-white/5 px-3 text-xs hover:bg-white/10">
                    {isLoadingOlderMessages ? "Loading..." : "Load older messages"}
                  </Button>
                </div>
              )}
              {visibleMessages.map((message) => {
                if (message.message_type === "system_call") {
                  const summaryText = getCallSummaryText(
                    message,
                    currentUser?.uuid || "",
                    otherDisplayName,
                  );
                  const isVideoCall = message.call_meta?.mode === "video";
                  return (
                    <div key={message.id} className="flex justify-center py-1">
                      <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-black/35 px-3 py-2 text-xs text-zinc-200 shadow-lg backdrop-blur-xl">
                        {isVideoCall ? (
                          <Video className="h-3.5 w-3.5 text-zinc-300" />
                        ) : (
                          <Phone className="h-3.5 w-3.5 text-zinc-300" />
                        )}
                        <span className="max-w-[320px] truncate">{summaryText}</span>
                        <span className="text-[10px] text-zinc-400">
                          {format(new Date(message.created_at), "HH:mm")}
                        </span>
                      </div>
                    </div>
                  );
                }

                const repliedMessage = message.reply_to_id
                  ? messages.find((item) => item.id === message.reply_to_id)
                  : undefined;

                return (
                  <div id={"msg-" + message.id} key={"wrap-" + message.id}>
                  <MessageBubble
                    key={message.id}
                    message={message}
                    isOwn={message.sender_id === currentUser?.uuid}
                    currentUserUuid={currentUser?.uuid || ""}
                    enableAiFormatting={isAiConversation && message.sender_id === AI_CONTACT_UUID}
                    onReply={() => {
                      setEditingMessage(null);
                      setReplyTo(message);
                      messageInputRef.current?.focus();
                    }}
                    onReact={handleReactToMessage}
                    onEdit={() => handleEditMessage(message)}
                    onDelete={handleDeleteMessage}
                    onRemoveForMe={handleRemoveForMe}
                    onForward={() => handleForwardMessage(message)}
                    onPin={() => handlePinMessage(message)}
                    replyToMessage={
                      repliedMessage
                        ? {
                            content: repliedMessage.content,
                            sender_id: repliedMessage.sender_id,
                            sender_name:
                              repliedMessage.sender_id === currentUser?.uuid
                                ? "You"
                                : otherDisplayName,
                            replied_by_name:
                              message.sender_id === currentUser?.uuid
                                ? "You"
                                : otherDisplayName,
                            status: repliedMessage.status,
                            file_type: repliedMessage.file_type,
                            file_url: repliedMessage.file_url,
                          }
                        : undefined
                    }
                    onImageClick={(id) => setViewingImageId(id)}
                    theme={activeTheme}
                  />
                  </div>
                );
              })}
              {isAiConversation &&
                (aiStreamPreview || aiRealtimeStatus) &&
                ((aiStreamPreview &&
                  (aiStreamPreview.thinking || aiStreamPreview.content || aiStreamPreview.error)) ||
                  aiRealtimeStatus?.phase === "thinking" ||
                  aiRealtimeStatus?.phase === "streaming" ||
                  aiRealtimeStatus?.phase === "error") && (
                  <AiLivePanel preview={aiStreamPreview} status={aiRealtimeStatus} />
                )}
              <div ref={messagesEndRef} />
            </div>

            <div className="bg-transparent px-3 pb-[calc(0.5rem+var(--safe-area-bottom))] pt-2 sm:p-4">
              <div className="px-0 sm:px-3 py-2">
                {editingMessage ? (
                  <div className="mb-2 rounded-2xl border border-white/10 bg-white/5 px-3 py-2.5">
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 h-8 w-1 rounded-full bg-amber-400/80" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                          <Pencil className="h-3.5 w-3.5" />
                          <span>Editing message</span>
                        </p>
                        <p className="mt-1 text-sm text-foreground/90 break-words max-h-10 overflow-hidden leading-5">
                          {editPreviewText}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => {
                          setEditingMessage(null);
                          setNewMessage("");
                        }}
                        className="h-7 w-7 rounded-full text-muted-foreground hover:text-foreground hover:bg-white/10"
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ) : replyTo ? (
                  <div className="mb-2 rounded-2xl border border-white/10 bg-white/5 px-3 py-2.5">
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 h-8 w-1 rounded-full bg-primary/80" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-primary flex items-center gap-1.5">
                          <Reply className="h-3.5 w-3.5" />
                          <span>Replying to {replyToAuthorName}</span>
                        </p>
                        <p className="mt-1 text-sm text-foreground/90 break-words max-h-10 overflow-hidden leading-5">
                          {replyToPreviewText}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => setReplyTo(null)}
                        className="h-7 w-7 rounded-full text-muted-foreground hover:text-foreground hover:bg-white/10"
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ) : null}

                {isRecordingVoice && (
                  <div className="mb-2 flex items-center justify-between rounded-2xl border border-rose-400/25 bg-rose-500/10 px-3 py-2">
                    <div className="flex items-center gap-2 text-xs font-medium text-rose-200">
                      <span className="h-2 w-2 rounded-full bg-rose-400 animate-pulse" />
                      <span>Recording voice note {getCallDurationLabel(voiceRecordSeconds)}</span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => stopVoiceRecording(true)}
                      className="h-7 rounded-full px-3 text-xs text-rose-200 hover:bg-rose-500/20 hover:text-rose-100"
                    >
                      Cancel
                    </Button>
                  </div>
                )}

                <form onSubmit={handleSendMessage} className="flex items-center gap-2">
                  <div className={`flex items-center gap-0.5 ${conversationMeta.blocked ? "pointer-events-none opacity-60" : ""}`}>
                    <AttachmentMenu
                      open={showAttachmentMenu}
                      onOpenChange={setShowAttachmentMenu}
                      onFileSelect={handleFileUpload}
                    >
                      <Button type="button" variant="ghost" size="icon" className="h-10 w-10 rounded-full text-primary sm:h-9 sm:w-9">
                        <Plus className="w-5 h-5" />
                      </Button>
                    </AttachmentMenu>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className={`sm:hidden h-10 w-10 rounded-full ${
                        isRecordingVoice
                          ? "bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                          : "text-primary"
                      }`}
                      onClick={handleVoiceAction}
                      title={isRecordingVoice ? "Stop and send voice note" : "Record voice note"}
                    >
                      {isRecordingVoice ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className={`hidden sm:inline-flex h-9 w-9 rounded-full ${
                        isRecordingVoice
                          ? "bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                          : "text-primary"
                      }`}
                      onClick={handleVoiceAction}
                      title={isRecordingVoice ? "Stop and send voice note" : "Record voice note"}
                    >
                      {isRecordingVoice ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="hidden sm:inline-flex h-9 w-9 rounded-full text-primary"
                      onClick={() => setShowAttachmentMenu(true)}
                    >
                      <Image className="w-5 h-5" />
                    </Button>
                    <Popover open={showStickerPicker} onOpenChange={setShowStickerPicker}>
                      <PopoverTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="hidden sm:inline-flex h-9 w-9 rounded-full text-primary"
                          title="Stickers and GIFs"
                        >
                          <Sticker className="w-5 h-5" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent
                        side="top"
                        align="start"
                        sideOffset={10}
                        className="w-[360px] max-w-[85vw] border-none bg-transparent p-0 shadow-none"
                      >
                        <StickerPicker onSelect={handleSendSticker} />
                      </PopoverContent>
                    </Popover>
                  </div>

                  <div className="relative flex min-h-10 flex-1 items-center rounded-3xl border border-white/10 bg-zinc-900/90 px-3.5 py-1.5 shadow-lg backdrop-blur-xl">
                    <textarea
                      ref={messageInputRef}
                      value={newMessage}
                      rows={1}
                      onChange={handleComposerInputChange}
                      disabled={conversationMeta.blocked}
                      onKeyDown={handleComposerKeyDown}
                      onBlur={() => {
                        stopTypingSignal();
                        setShowAiMentionMenu(false);
                        setAiMentionResults([]);
                        setAiMentionSelectedIndex(0);
                        aiMentionRangeRef.current = null;
                      }}
                      placeholder={
                        editingMessage
                          ? "Edit your message..."
                          : replyTo
                            ? "Write your reply..."
                            : isAiConversation
                              ? "Type to Txa 1..."
                              : "Type a message..."
                      }
                      className="h-6 min-h-[24px] max-h-24 flex-1 resize-none overflow-y-auto border-0 bg-transparent px-0 py-0 text-sm leading-[1.5rem] text-zinc-100 placeholder:text-zinc-400 focus:outline-none disabled:cursor-not-allowed disabled:opacity-70"
                    />
                    {showAiMentionMenu && aiMentionResults.length > 0 && (
                      <div className="absolute bottom-[calc(100%+8px)] left-1.5 right-12 z-30 overflow-hidden rounded-2xl border border-white/15 bg-zinc-900/95 shadow-2xl backdrop-blur-xl">
                        {aiMentionResults.map((contact, index) => (
                          <button
                            key={contact.uuid}
                            type="button"
                            onMouseDown={(event) => {
                              event.preventDefault();
                              handleSelectAiMention(contact);
                            }}
                            className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors ${
                              index === aiMentionSelectedIndex
                                ? "bg-white/10 text-white"
                                : "text-zinc-200 hover:bg-white/5"
                            }`}
                          >
                            <span className="truncate text-sm font-medium">{contact.display_name}</span>
                            <span className="shrink-0 text-xs text-zinc-400">@{contact.username}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    <Popover open={showComposerEmojiPicker} onOpenChange={setShowComposerEmojiPicker}>
                      <PopoverTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-10 w-10 rounded-full text-primary hover:bg-primary/10 hover:text-primary/90 sm:h-8 sm:w-8"
                        >
                          <Smile className="w-5 h-5" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent
                        side="top"
                        align="end"
                        sideOffset={10}
                        className="w-[340px] max-w-[85vw] border-none bg-transparent p-0 shadow-none"
                      >
                        <EmojiPicker mode="full" onSelect={handleComposerEmojiSelect} />
                      </PopoverContent>
                    </Popover>
                  </div>

                  <Button
                    type={newMessage.trim() || editingMessage ? "submit" : "button"}
                    size="icon"
                    className="h-11 w-11 shrink-0 rounded-full bg-primary hover:bg-primary/90 sm:h-10 sm:w-10"
                    disabled={conversationMeta.blocked || isRecordingVoice || Boolean(editingMessage && !newMessage.trim())}
                    onClick={() => {
                      if (!isRecordingVoice && !newMessage.trim() && !editingMessage) {
                        void handleSendQuickLike();
                      }
                    }}
                  >
                    {editingMessage ? (
                      <Check className="w-5 h-5 text-primary-foreground" />
                    ) : newMessage.trim() ? (
                      <Send className="w-5 h-5 text-primary-foreground" />
                    ) : (
                      <ThumbsUp className="w-5 h-5 text-primary-foreground" />
                    )}
                  </Button>
                </form>
              </div>
            </div>
          </>
        )}
      </div>

      <div className="hidden md:block w-80 rounded-2xl overflow-hidden shadow-sm border border-border bg-card/50 backdrop-blur-xl">
        {isAiConversation ? (
          <div className="h-full overflow-auto p-3 space-y-3">
            <AiControlsPanel />
            <AiObservabilityPanel
              metrics={
                aiRealtimeMetrics ||
                aiStreamPreview?.metrics ||
                aiRealtimeStatus?.metrics ||
                latestAiMessageMetrics
              }
              status={aiRealtimeStatus}
            />
            <div className="rounded-2xl border border-border/60 bg-card/60 p-3 text-xs text-foreground/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.02)]">
              <p className="font-semibold uppercase tracking-[0.08em] text-zinc-400 mb-2">Agent tools</p>
              <p className="mb-2 text-zinc-400">How it works: ask normally. The agent uses tools when needed and formats the results in chat.</p>
              <p>1. Memory: `remember that ...` and `what do you remember about ...`</p>
              <p>2. Tasks/reminders: `remind me to ... in 10 minutes`, `show tasks`, `complete task 1`</p>
              <p>3. Mentions: type `@username` in the AI box to mention a contact (select from suggestions)</p>
              <p>4. Send to a contact: `send @username "message"`</p>
              <p>5. Quick web search: `/web your query`</p>
              <p>6. Advanced search token: {`<search?query?videos?="your topic">`}</p>
              <p>7. Search modes: `text`, `image`, `videos`, `news`, `shopping`, `webpage`</p>
            </div>
          </div>
        ) : isGroupConversation ? (
          <div className="h-full overflow-auto p-3 space-y-3">
            <div className="rounded-2xl border border-border/60 bg-card/60 p-3 text-xs text-foreground/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.02)]">
              <p className="font-semibold uppercase tracking-[0.08em] text-zinc-400 mb-2">Group details</p>
              <p className="text-zinc-400">Name</p>
              <p className="mt-1 text-sm font-medium text-zinc-100">{activeGroup?.name || "Loading group..."}</p>
              <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-xl border border-border/60 bg-background/30 p-2">
                  <p className="text-zinc-400">Members</p>
                  <p className="mt-1 text-sm font-semibold text-zinc-100">{activeGroup ? groupMembersCount : "-"}</p>
                </div>
                <div className="rounded-xl border border-border/60 bg-background/30 p-2">
                  <p className="text-zinc-400">Created by</p>
                  <p className="mt-1 truncate text-sm font-semibold text-zinc-100">{activeGroup?.created_by || "-"}</p>
                </div>
              </div>
            </div>
            <div className="rounded-2xl border border-border/60 bg-card/60 p-3 text-xs text-foreground/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.02)]">
              <p className="font-semibold uppercase tracking-[0.08em] text-zinc-400 mb-2">Group tools</p>
              <p>1. Create groups from the + button in the contacts sidebar.</p>
              <p>2. Select contacts (Profile and AI are excluded).</p>
              <p>3. Composite avatar auto-builds from member profile pictures.</p>
              <p>4. Group messages, typing, and read sync are now active.</p>
            </div>
          </div>
        ) : (
          <ChatSidebar
            currentUser={currentUser}
            otherUser={otherUser}
            initialNickname={customNickname}
            activeThemeId={activeTheme.id}
            onThemeChange={handleThemeChange}
            settingsPeerUuid={settingsPeerUuid}
            onNicknameSaved={handleNicknameSaved}
            onClearAllChats={handleClearAllChats}
            isClearingChats={isClearingChats}
          />
        )}
      </div>

      <Sheet open={showMobileContacts} onOpenChange={setShowMobileContacts}>
        <SheetContent side="left" className="w-[min(92vw,380px)] border-white/10 bg-zinc-950/92 p-0 backdrop-blur-2xl safe-top safe-bottom">
          <div className="h-full min-h-0 overflow-hidden pt-10">
            <ContactList />
          </div>
        </SheetContent>
      </Sheet>

      <ChatSettings
        open={showSettings && !isGroupConversation}
        onClose={() => setShowSettings(false)}
        currentUser={currentUser}
        otherUser={otherUser}
        initialNickname={customNickname}
        activeThemeId={activeTheme.id}
        onThemeChange={handleThemeChange}
        settingsPeerUuid={settingsPeerUuid}
        onNicknameSaved={handleNicknameSaved}
        onClearAllChats={handleClearAllChats}
        isClearingChats={isClearingChats}
      />

      <ImageViewer
        isOpen={Boolean(viewingImageId)}
        onClose={() => setViewingImageId(null)}
        currentImageId={viewingImageId || ""}
        images={messages
          .filter((message) => message.file_url && message.file_type === "image")
          .map((message) => ({
            id: message.id,
            file_url: message.file_url || "",
            content: message.content || "",
          }))}
        onSelectImage={setViewingImageId}
      />
    </div>
  );
};

export default Chat;











