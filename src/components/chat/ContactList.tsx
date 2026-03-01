import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { BellOff, Check, MessageCircle, Pin, Plus, Search, UserRound, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { usePresence } from "@/contexts/PresenceContext";
import { AppGroup, ChatMessage, groupsApi, messagesApi, settingsApi, usersApi } from "@/lib/api";
import { AI_CONTACT_UUID, isAiContactUuid } from "@/lib/ai";
import { AppUser, getCurrentUser, getSession, normalizeUser } from "@/lib/session";
import { useToast } from "@/hooks/use-toast";
import { connectSocket, getSocket } from "@/lib/socket";

const PROFILE_CONTACT_ID = "profile";
const GROUP_ROUTE_PREFIX = "group:";
const AI_ACTIVE_WINDOW_MS = 20 * 60 * 1000;
const CHAT_NICKNAME_UPDATED_EVENT = "chat:nickname-updated";
const CHAT_CONVERSATION_SETTINGS_UPDATED_EVENT = "chat:conversation-settings-updated";

type ContactEntry =
  | { type: "profile" }
  | { type: "contact"; contact: AppUser }
  | { type: "group"; group: AppGroup };

const toTimestamp = (value?: string | null) => {
  if (!value) {
    return 0;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const toGroupRouteId = (groupUuid: string) => `${GROUP_ROUTE_PREFIX}${groupUuid}`;

const getMessagePreviewText = (message: Partial<ChatMessage>) => {
  const status = String(message.status || "").trim().toLowerCase();
  if (status === "deleted") {
    return "Message removed";
  }

  const messageType = String(message.message_type || "chat").trim().toLowerCase();
  if (messageType === "system_call") {
    const callState = String(message.call_meta?.state || "").trim().toLowerCase();
    const mode = String(message.call_meta?.mode || "audio").trim().toLowerCase();
    if (callState === "missed") {
      return "Missed call";
    }
    if (callState === "declined") {
      return "Declined call";
    }
    return mode === "video" ? "Video call" : "Audio call";
  }

  const content = typeof message.content === "string" ? message.content.replace(/\s+/g, " ").trim() : "";
  if (content) {
    return content.slice(0, 140);
  }

  if (message.file_url) {
    const fileType = String(message.file_type || "").trim().toLowerCase();
    if (fileType === "image") {
      return "Photo";
    }
    if (fileType === "video") {
      return "Video";
    }
    if (fileType === "audio") {
      return "Audio";
    }
    return "File";
  }

  return "New message";
};

const AvatarTile = ({ label, imageUrl }: { label: string; imageUrl?: string | null }) => {
  if (imageUrl) {
    return <img src={imageUrl} alt={label} className="h-full w-full object-cover" />;
  }

  return (
    <div className="flex h-full w-full items-center justify-center bg-zinc-700 text-[10px] font-semibold text-zinc-100">
      {(label || "?")[0]}
    </div>
  );
};

const CompositeGroupAvatar = ({
  group,
  currentUserUuid,
}: {
  group: AppGroup;
  currentUserUuid?: string | null;
}) => {
  if (group.profile_picture_url) {
    return (
      <img
        src={group.profile_picture_url}
        alt={group.name}
        className="h-10 w-10 rounded-full border border-white/10 object-cover"
      />
    );
  }

  const members = Array.isArray(group.member_previews) ? group.member_previews : [];
  const reordered = [
    ...members.filter((member) => member.uuid !== currentUserUuid),
    ...members.filter((member) => member.uuid === currentUserUuid),
  ];
  const uniqueMembers = reordered.filter(
    (member, index, array) => array.findIndex((item) => item.uuid === member.uuid) === index,
  );

  if (uniqueMembers.length === 0) {
    return (
      <div className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-zinc-800 text-zinc-200">
        <Users className="h-4 w-4" />
      </div>
    );
  }

  if (uniqueMembers.length === 1) {
    return (
      <div className="h-10 w-10 overflow-hidden rounded-full border border-white/10">
        <AvatarTile label={uniqueMembers[0].display_name} imageUrl={uniqueMembers[0].profile_picture_url} />
      </div>
    );
  }

  if (uniqueMembers.length === 2) {
    return (
      <div className="grid h-10 w-10 grid-rows-2 overflow-hidden rounded-full border border-white/10 bg-zinc-900">
        <AvatarTile label={uniqueMembers[0].display_name} imageUrl={uniqueMembers[0].profile_picture_url} />
        <AvatarTile label={uniqueMembers[1].display_name} imageUrl={uniqueMembers[1].profile_picture_url} />
      </div>
    );
  }

  const hiddenCount = Math.max(0, uniqueMembers.length - 3);
  const tileMembers = hiddenCount > 0 ? uniqueMembers.slice(0, 3) : uniqueMembers.slice(0, 3);

  return (
    <div className="grid h-10 w-10 grid-cols-2 grid-rows-2 overflow-hidden rounded-full border border-white/10 bg-zinc-900">
      <div className="overflow-hidden border-b border-r border-white/5">
        <AvatarTile label={tileMembers[0]?.display_name || group.name} imageUrl={tileMembers[0]?.profile_picture_url} />
      </div>
      <div className="overflow-hidden border-b border-white/5">
        <AvatarTile label={tileMembers[1]?.display_name || group.name} imageUrl={tileMembers[1]?.profile_picture_url} />
      </div>
      <div className={`overflow-hidden ${hiddenCount > 0 ? "border-r border-white/5" : "col-span-2"}`}>
        <AvatarTile label={tileMembers[2]?.display_name || group.name} imageUrl={tileMembers[2]?.profile_picture_url} />
      </div>
      {hiddenCount > 0 && (
        <div className="flex items-center justify-center bg-zinc-800 text-[10px] font-semibold text-zinc-100">
          +{hiddenCount}
        </div>
      )}
    </div>
  );
};

const ContactList = () => {
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [contacts, setContacts] = useState<AppUser[]>([]);
  const [groups, setGroups] = useState<AppGroup[]>([]);
  const [search, setSearch] = useState("");
  const [aiLastActiveAt, setAiLastActiveAt] = useState<number | null>(null);
  const [aiPresenceTick, setAiPresenceTick] = useState(Date.now());
  const [contactNicknames, setContactNicknames] = useState<Record<string, string>>({});
  const [conversationMetaByPeer, setConversationMetaByPeer] = useState<Record<string, { pinned: boolean; muted: boolean; archived: boolean; blocked: boolean }>>({});
  const [showCreateGroupDialog, setShowCreateGroupDialog] = useState(false);
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [selectedGroupMemberUuids, setSelectedGroupMemberUuids] = useState<string[]>([]);
  const navigate = useNavigate();
  const { userId } = useParams();
  const { onlineUserIds } = usePresence();
  const { toast } = useToast();
  const selectedContactUuid = userId && userId !== PROFILE_CONTACT_ID ? userId : null;
  const selectedDirectContactUuid =
    selectedContactUuid && !selectedContactUuid.startsWith(GROUP_ROUTE_PREFIX) ? selectedContactUuid : null;
  const isProfileSelected = userId === PROFILE_CONTACT_ID;

  const fetchContacts = useCallback(() => {
    usersApi
      .list()
      .then(setContacts)
      .catch((error: Error) => {
        toast({
          title: "Could not load contacts",
          description: error.message,
          variant: "destructive",
        });
      });
  }, [toast]);

  const fetchGroups = useCallback(() => {
    groupsApi
      .list()
      .then(setGroups)
      .catch(() => {
        // Avoid noisy toasts if user has no groups or route is temporarily unavailable during restart.
      });
  }, []);

  useEffect(() => {
    setCurrentUser(getCurrentUser());

    const handleAuthChange = () => {
      setCurrentUser(getCurrentUser());
    };

    window.addEventListener("auth-change", handleAuthChange);
    return () => {
      window.removeEventListener("auth-change", handleAuthChange);
    };
  }, []);

  useEffect(() => {
    fetchContacts();
    fetchGroups();
  }, [fetchContacts, fetchGroups]);

  useEffect(() => {
    let isCancelled = false;

    settingsApi
      .listConversationSettings()
      .then((rows) => {
        if (isCancelled) {
          return;
        }

        const nextNicknames: Record<string, string> = {};
        const nextMeta: Record<string, { pinned: boolean; muted: boolean; archived: boolean; blocked: boolean }> = {};

        rows.forEach((row) => {
          const peerUuid = String(row.peer_uuid || "").trim();
          if (!peerUuid) {
            return;
          }

          const nickname = String(row.custom_nickname || "").trim();
          if (nickname) {
            nextNicknames[peerUuid] = nickname;
          }

          nextMeta[peerUuid] = {
            pinned: Boolean(row.pinned),
            muted: Boolean(row.muted),
            archived: Boolean(row.archived),
            blocked: Boolean(row.blocked),
          };
        });

        setContactNicknames(nextNicknames);
        setConversationMetaByPeer(nextMeta);
      })
      .catch(() => {});

    const handleNicknameUpdated = (event: Event) => {
      const customEvent = event as CustomEvent<{ peerUuid?: string; nickname?: string }>;
      const peerUuid = String(customEvent.detail?.peerUuid || "").trim();
      if (!peerUuid) {
        return;
      }
      const nickname = String(customEvent.detail?.nickname || "").trim();
      setContactNicknames((previous) => {
        if (!nickname) {
          if (!(peerUuid in previous)) {
            return previous;
          }
          const next = { ...previous };
          delete next[peerUuid];
          return next;
        }
        if (previous[peerUuid] === nickname) {
          return previous;
        }
        return {
          ...previous,
          [peerUuid]: nickname,
        };
      });
    };

    const handleConversationSettingsUpdated = (event: Event) => {
      const customEvent = event as CustomEvent<{ peerUuid?: string; pinned?: boolean; muted?: boolean; archived?: boolean; blocked?: boolean }>;
      const peerUuid = String(customEvent.detail?.peerUuid || "").trim();
      if (!peerUuid) {
        return;
      }
      setConversationMetaByPeer((previous) => ({
        ...previous,
        [peerUuid]: {
          pinned: Boolean(customEvent.detail?.pinned),
          muted: Boolean(customEvent.detail?.muted),
          archived: Boolean(customEvent.detail?.archived),
          blocked: Boolean(customEvent.detail?.blocked),
        },
      }));
    };

    window.addEventListener(CHAT_NICKNAME_UPDATED_EVENT, handleNicknameUpdated as EventListener);
    window.addEventListener(CHAT_CONVERSATION_SETTINGS_UPDATED_EVENT, handleConversationSettingsUpdated as EventListener);
    return () => {
      isCancelled = true;
      window.removeEventListener(CHAT_NICKNAME_UPDATED_EVENT, handleNicknameUpdated as EventListener);
      window.removeEventListener(CHAT_CONVERSATION_SETTINGS_UPDATED_EVENT, handleConversationSettingsUpdated as EventListener);
    };
  }, []);

  useEffect(() => {
    const session = getSession();
    const currentUserUuid = session?.user?.uuid;
    if (!currentUserUuid) {
      return;
    }

    let isCancelled = false;

    messagesApi
      .listByUser(AI_CONTACT_UUID)
      .then((rows) => {
        if (isCancelled || rows.length === 0) {
          return;
        }
        let latestAiReplyAt: number | null = null;
        for (const row of rows) {
          if (row.sender_id !== AI_CONTACT_UUID || row.receiver_id !== currentUserUuid) {
            continue;
          }
          const parsed = Date.parse(String(row.created_at || ""));
          if (!Number.isFinite(parsed)) {
            continue;
          }
          if (latestAiReplyAt === null || parsed > latestAiReplyAt) {
            latestAiReplyAt = parsed;
          }
        }
        if (latestAiReplyAt !== null) {
          setAiLastActiveAt(latestAiReplyAt);
          setAiPresenceTick(Date.now());
        }
      })
      .catch(() => {});

    return () => {
      isCancelled = true;
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setAiPresenceTick(Date.now());
    }, 15_000);
    return () => {
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!selectedDirectContactUuid) {
      return;
    }

    setContacts((previous) =>
      previous.map((contact) =>
        contact.uuid === selectedDirectContactUuid && (contact.unread_count || 0) > 0
          ? { ...contact, unread_count: 0 }
          : contact,
      ),
    );
  }, [selectedDirectContactUuid]);

  useEffect(() => {
    const session = getSession();
    if (!session?.token || !session.user?.uuid) {
      return;
    }

    const socket = getSocket() || connectSocket(session.token, session.user.uuid);
    const currentUserUuid = session.user.uuid;

    const handleMessageActivity = (incoming: ChatMessage) => {
      let counterpartUuid = "";
      if (incoming.sender_id === currentUserUuid) {
        counterpartUuid = incoming.receiver_id;
      } else if (incoming.receiver_id === currentUserUuid) {
        counterpartUuid = incoming.sender_id;
      } else {
        return;
      }

      const activityTimestamp = incoming.created_at || new Date().toISOString();
      const previewText = getMessagePreviewText(incoming);
      const isSelectedConversation = selectedDirectContactUuid === counterpartUuid;
      setContacts((previous) =>
        previous.map((contact) => {
          if (contact.uuid !== counterpartUuid) {
            return contact;
          }

          const currentUnread = Math.max(0, Number(contact.unread_count || 0));
          const nextUnread =
            incoming.sender_id === currentUserUuid
              ? (isSelectedConversation ? 0 : currentUnread)
              : (isSelectedConversation ? 0 : currentUnread + 1);

          return {
            ...contact,
            last_message_at: activityTimestamp,
            last_message_preview: previewText,
            last_message_sender_id: incoming.sender_id || null,
            last_message_status: incoming.status || null,
            last_message_read_at: incoming.read_at || null,
            unread_count: nextUnread,
          };
        }),
      );

      if (incoming.sender_id === AI_CONTACT_UUID && incoming.receiver_id === currentUserUuid) {
        const parsed = Date.parse(String(activityTimestamp));
        const nextActiveAt = Number.isFinite(parsed) ? parsed : Date.now();
        setAiLastActiveAt(nextActiveAt);
        setAiPresenceTick(Date.now());
      }
    };

    const handleUserUpdate = (payload: unknown) => {
      const updatedUser = normalizeUser(payload);
      if (!updatedUser.uuid) {
        return;
      }

      setCurrentUser((previous) =>
        previous?.uuid === updatedUser.uuid ? { ...previous, ...updatedUser } : previous,
      );
      setContacts((previous) =>
        previous.map((contact) =>
          contact.uuid === updatedUser.uuid ? { ...contact, ...updatedUser } : contact,
        ),
      );
    };

    const handleMessageUpdate = (incoming: ChatMessage) => {
      let counterpartUuid = "";
      if (incoming.sender_id === currentUserUuid) {
        counterpartUuid = incoming.receiver_id;
      } else if (incoming.receiver_id === currentUserUuid) {
        counterpartUuid = incoming.sender_id;
      } else {
        return;
      }

      setContacts((previous) =>
        previous.map((contact) => {
          if (contact.uuid !== counterpartUuid) {
            return contact;
          }

          const sameLastMessage =
            String(contact.last_message_at || "") === String(incoming.created_at || "") ||
            Date.parse(String(incoming.created_at || "")) >= Date.parse(String(contact.last_message_at || 0));

          if (!sameLastMessage) {
            return contact;
          }

          return {
            ...contact,
            last_message_at: incoming.created_at || contact.last_message_at || null,
            last_message_preview: getMessagePreviewText(incoming),
            last_message_sender_id: incoming.sender_id || contact.last_message_sender_id || null,
            last_message_status: incoming.status || contact.last_message_status || null,
            last_message_read_at: incoming.read_at || contact.last_message_read_at || null,
          };
        }),
      );
    };

    socket.on("message:new", handleMessageActivity);
    socket.on("message:update", handleMessageUpdate);
    socket.on("user:update", handleUserUpdate);

    return () => {
      socket.off("message:new", handleMessageActivity);
      socket.off("message:update", handleMessageUpdate);
      socket.off("user:update", handleUserUpdate);
    };
  }, [selectedDirectContactUuid]);

  const isAiPresenceActive =
    aiPresenceTick >= 0 ||
    (aiLastActiveAt !== null &&
      aiPresenceTick >= aiLastActiveAt &&
      aiPresenceTick - aiLastActiveAt < AI_ACTIVE_WINDOW_MS);

  const getContactDisplayName = useCallback(
    (contact: AppUser) => {
      const nickname = String(contactNicknames[contact.uuid] || "").trim();
      return nickname || contact.display_name;
    },
    [contactNicknames],
  );

  const getConversationMeta = useCallback(
    (peerKey: string) =>
      conversationMetaByPeer[peerKey] || { pinned: false, muted: false, archived: false, blocked: false },
    [conversationMetaByPeer],
  );

  const availableGroupContacts = useMemo(
    () => contacts.filter((contact) => !isAiContactUuid(contact.uuid)),
    [contacts],
  );

  const handleToggleGroupMember = useCallback((uuid: string) => {
    setSelectedGroupMemberUuids((previous) =>
      previous.includes(uuid) ? previous.filter((value) => value !== uuid) : [...previous, uuid],
    );
  }, []);

  const handleCreateGroup = useCallback(async () => {
    const trimmedName = newGroupName.trim();
    if (!trimmedName) {
      toast({
        title: "Group name required",
        description: "Enter a name for the group.",
        variant: "destructive",
      });
      return;
    }
    if (selectedGroupMemberUuids.length === 0) {
      toast({
        title: "Select contacts",
        description: "Choose at least one contact to create a group.",
        variant: "destructive",
      });
      return;
    }

    setIsCreatingGroup(true);
    try {
      const created = await groupsApi.create({
        name: trimmedName,
        member_uuids: selectedGroupMemberUuids,
      });
      setGroups((previous) => {
        const next = [created, ...previous.filter((group) => group.uuid !== created.uuid)];
        return next;
      });
      setShowCreateGroupDialog(false);
      setNewGroupName("");
      setSelectedGroupMemberUuids([]);
      navigate(`/chat/${toGroupRouteId(created.uuid)}`);
      toast({
        title: "Group created",
        description: `${created.name} is ready. Group messaging UI will open here.`,
      });
    } catch (error) {
      toast({
        title: "Could not create group",
        description: error instanceof Error ? error.message : "Group creation failed",
        variant: "destructive",
      });
    } finally {
      setIsCreatingGroup(false);
    }
  }, [navigate, newGroupName, selectedGroupMemberUuids, toast]);

  const visibleEntries = useMemo(() => {
    const query = search.trim().toLowerCase();

    const filteredContacts = contacts.filter((contact) => {
      const contactDisplayName = getContactDisplayName(contact);
      const value = `${contactDisplayName} ${contact.display_name} ${contact.email} ${contact.username || ""}`.toLowerCase();
      return value.includes(query);
    });

    const filteredGroups = groups.filter((group) => {
      const memberText = Array.isArray(group.member_previews)
        ? group.member_previews.map((member) => member.display_name).join(" ")
        : "";
      const value = `${group.name} ${memberText}`.toLowerCase();
      return value.includes(query);
    });

    const contactEntries: ContactEntry[] = filteredContacts.map((contact) => ({ type: "contact", contact }));
    const groupEntries: ContactEntry[] = filteredGroups.map((group) => ({ type: "group", group }));
    const combined = [...groupEntries, ...contactEntries].sort((a, b) => {
      const peerKeyA = a.type === "group" ? toGroupRouteId(a.group.uuid) : a.contact.uuid;
      const peerKeyB = b.type === "group" ? toGroupRouteId(b.group.uuid) : b.contact.uuid;
      const metaA = getConversationMeta(peerKeyA);
      const metaB = getConversationMeta(peerKeyB);

      if (metaA.pinned !== metaB.pinned) {
        return metaA.pinned ? -1 : 1;
      }
      if (metaA.archived !== metaB.archived) {
        return metaA.archived ? 1 : -1;
      }

      const timeA =
        a.type === "group"
          ? Math.max(toTimestamp(a.group.updated_at), toTimestamp(a.group.created_at))
          : toTimestamp(a.contact.last_message_at);
      const timeB =
        b.type === "group"
          ? Math.max(toTimestamp(b.group.updated_at), toTimestamp(b.group.created_at))
          : toTimestamp(b.contact.last_message_at);
      if (timeA !== timeB) {
        return timeB - timeA;
      }

      const labelA = a.type === "group" ? a.group.name : getContactDisplayName(a.contact);
      const labelB = b.type === "group" ? b.group.name : getContactDisplayName(b.contact);
      return labelA.localeCompare(labelB);
    });

    const profileSearchValue =
      `profile me you ${currentUser?.display_name || ""} ${currentUser?.email || ""} ${currentUser?.username || ""}`
        .trim()
        .toLowerCase();
    const includeProfile = isProfileSelected || !query || profileSearchValue.includes(query);

    const entries: ContactEntry[] = [];
    if (includeProfile) {
      entries.push({ type: "profile" });
    }
    entries.push(...combined);
    return entries;
  }, [contacts, currentUser, getContactDisplayName, getConversationMeta, groups, isProfileSelected, search]);

  return (
    <>
      <div className="flex h-full flex-col border-r border-border bg-card/50">
        <div className="border-b border-border p-4">
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search contacts..."
                className="border-0 bg-secondary pl-10"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" size="icon" className="h-10 w-10 rounded-xl border border-white/10 bg-secondary/60">
                  <Plus className="h-5 w-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem className="cursor-pointer gap-2" onClick={() => setShowCreateGroupDialog(true)}>
                  <Users className="h-4 w-4" />
                  Create Group
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto p-2">
          {visibleEntries.map((entry) => {
            if (entry.type === "profile") {
              const isSelected = userId === PROFILE_CONTACT_ID;
              return (
                <div
                  key={PROFILE_CONTACT_ID}
                  onClick={() => navigate(`/chat/${PROFILE_CONTACT_ID}`)}
                  className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3 transition-all duration-200 ${
                    isSelected
                      ? "border-primary/20 bg-primary/10 shadow-sm"
                      : "border-transparent hover:scale-[1.02] hover:bg-secondary/50 active:scale-[0.98]"
                  }`}
                >
                  <div className="relative">
                    {currentUser?.profile_picture_url ? (
                      <img
                        src={currentUser.profile_picture_url}
                        alt={currentUser?.display_name || "Profile"}
                        className="h-10 w-10 rounded-full border border-white/10 object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-700 font-semibold text-zinc-100">
                        {(currentUser?.display_name || "P")[0]}
                      </div>
                    )}
                    <div className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full border border-white/20 bg-black/75">
                      <UserRound className="h-2.5 w-2.5 text-zinc-100" />
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-foreground">Profile</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {currentUser?.display_name || "Manage your profile"}
                    </div>
                  </div>
                  {isSelected && <UserRound className="h-4 w-4 text-primary" />}
                </div>
              );
            }

            if (entry.type === "group") {
              const group = entry.group;
              const routeId = toGroupRouteId(group.uuid);
              const isSelected = userId === routeId;
              const subtitle = `${Math.max(0, Number(group.members_count || group.member_uuids?.length || 0))} members`;

              return (
                <div
                  key={routeId}
                  onClick={() => navigate(`/chat/${routeId}`)}
                  className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3 transition-all duration-200 ${
                    isSelected
                      ? "border-primary/20 bg-primary/10 shadow-sm"
                      : "border-transparent hover:scale-[1.02] hover:bg-secondary/50 active:scale-[0.98]"
                  }`}
                >
                  <div className="relative">
                    <CompositeGroupAvatar group={group} currentUserUuid={currentUser?.uuid} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-foreground">{group.name}</div>
                    <div className="truncate text-xs text-muted-foreground">{subtitle}</div>
                  </div>
                  {isSelected ? <MessageCircle className="h-4 w-4 text-primary" /> : <Users className="h-4 w-4 text-zinc-400" />}
                </div>
              );
            }

            const contact = entry.contact;
            const contactDisplayName = getContactDisplayName(contact);
            const isOnline =
              onlineUserIds.has(contact.uuid) ||
              (isAiContactUuid(contact.uuid) && isAiPresenceActive);
            const contactMeta = getConversationMeta(contact.uuid);
            const lastPreview = String(contact.last_message_preview || "").trim();
            const unreadCount = Math.max(0, Number(contact.unread_count || 0));
            const hasUnread = unreadCount > 0 && userId !== contact.uuid;
            const isOwnLastMessage = contact.last_message_sender_id === currentUser?.uuid;
            const ownStatus = String(contact.last_message_status || "").trim().toLowerCase();
            const receiptPrefix = isOwnLastMessage
              ? ownStatus === "read"
                ? "?? "
                : ownStatus === "delivered"
                  ? "?? "
                  : "? "
              : "";
            const previewPrefix = isOwnLastMessage ? receiptPrefix + "You: " : "";
            const statusFallback = contactMeta.blocked
              ? "Blocked"
              : contactMeta.archived
                ? "Archived"
                : isOnline
                  ? "Online"
                  : "Offline";
            const subtitle = lastPreview ? previewPrefix + lastPreview : statusFallback;

            return (
              <div
                key={contact.uuid}
                onClick={() => navigate(`/chat/${contact.uuid}`)}
                className={`relative flex cursor-pointer items-center gap-3 rounded-2xl border p-3 pr-9 transition-all duration-200 ${
                  userId === contact.uuid
                    ? "border-primary/20 bg-primary/10 shadow-sm"
                    : contactMeta.archived
                      ? "border-transparent opacity-80 hover:bg-secondary/35"
                      : "border-transparent hover:scale-[1.02] hover:bg-secondary/50 active:scale-[0.98]"
                }`}
              >
                <div className="relative">
                  {contact.profile_picture_url ? (
                    <img
                      src={contact.profile_picture_url}
                      alt={contactDisplayName}
                      className="h-10 w-10 rounded-full border border-white/10 object-cover"
                    />
                  ) : (
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-700 font-semibold text-zinc-100">
                      {(contactDisplayName || contact.display_name || "?")[0]}
                    </div>
                  )}
                  {isOnline && (
                    <div className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-card bg-green-500" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <div className={`truncate font-medium ${hasUnread ? "text-foreground" : "text-foreground"}`}>
                      {contactDisplayName}
                    </div>
                    {contactMeta.pinned && <Pin className="h-3.5 w-3.5 shrink-0 text-zinc-400" />}
                    {contactMeta.muted && <BellOff className="h-3.5 w-3.5 shrink-0 text-zinc-400" />}
                  </div>
                  <div className={`truncate text-xs ${hasUnread ? "font-medium text-foreground/90" : "text-muted-foreground"}`}>
                    {subtitle}
                  </div>
                </div>
                {userId === contact.uuid && <MessageCircle className="h-4 w-4 text-primary" />}
                {hasUnread && (
                  <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground shadow-[0_0_0_3px_rgba(59,130,246,0.12)]">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <Dialog open={showCreateGroupDialog} onOpenChange={setShowCreateGroupDialog}>
        <DialogContent className="max-w-xl border-white/10 bg-zinc-950/90 p-4 backdrop-blur-2xl sm:p-5">
          <DialogHeader>
            <DialogTitle className="text-zinc-100">Create Group</DialogTitle>
            <DialogDescription className="text-zinc-400">
              Choose a group name and select contacts to add.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 overflow-y-auto">
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-[0.12em] text-zinc-400">Group name</label>
              <Input
                value={newGroupName}
                onChange={(event) => setNewGroupName(event.target.value)}
                placeholder="e.g. Weekend Team"
                className="h-11 rounded-xl border-white/10 bg-zinc-900/90 text-zinc-100 placeholder:text-zinc-400"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold uppercase tracking-[0.12em] text-zinc-400">Add members</label>
                <span className="text-xs text-zinc-500">{selectedGroupMemberUuids.length} selected</span>
              </div>
              <div className="max-h-[50dvh] sm:max-h-72 space-y-2 overflow-y-auto rounded-2xl border border-white/10 bg-zinc-900/50 p-2">
                {availableGroupContacts.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/10 px-3 py-4 text-center text-xs text-zinc-500">
                    No contacts available to add.
                  </div>
                ) : (
                  availableGroupContacts.map((contact) => {
                    const contactDisplayName = getContactDisplayName(contact);
                    const selected = selectedGroupMemberUuids.includes(contact.uuid);
                    return (
                      <button
                        key={contact.uuid}
                        type="button"
                        onClick={() => handleToggleGroupMember(contact.uuid)}
                        className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors ${
                          selected
                            ? "border-primary/30 bg-primary/10"
                            : "border-transparent bg-black/20 hover:bg-white/5"
                        }`}
                      >
                        <div className="relative">
                          {contact.profile_picture_url ? (
                            <img
                              src={contact.profile_picture_url}
                              alt={contactDisplayName}
                              className="h-9 w-9 rounded-full border border-white/10 object-cover"
                            />
                          ) : (
                            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-700 text-sm font-semibold text-zinc-100">
                              {(contactDisplayName || "?")[0]}
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-zinc-100">{contactDisplayName}</div>
                          <div className="truncate text-xs text-zinc-400">@{contact.username}</div>
                        </div>
                        <div className={`flex h-5 w-5 items-center justify-center rounded-md border ${selected ? "border-primary/40 bg-primary/20" : "border-white/10 bg-black/20"}`}>
                          {selected && <Check className="h-3.5 w-3.5 text-primary" />}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setShowCreateGroupDialog(false)}
                className="h-10 rounded-xl border border-white/10 bg-white/5 px-4 text-zinc-100 hover:bg-white/10"
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={() => {
                  void handleCreateGroup();
                }}
                disabled={isCreatingGroup}
                className="h-10 rounded-xl px-4"
              >
                {isCreatingGroup ? "Creating..." : "Create Group"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default ContactList;