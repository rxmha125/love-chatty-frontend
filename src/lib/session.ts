export interface AppUser {
  id: string;
  uuid: string;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  display_name: string;
  profile_picture_url: string | null;
  online_status?: boolean;
  last_seen?: string | null;
  last_message_at?: string | null;
  last_message_preview?: string | null;
  last_message_sender_id?: string | null;
  last_message_status?: string | null;
  last_message_read_at?: string | null;
  unread_count?: number;
  chat_pinned?: boolean;
  chat_muted?: boolean;
  chat_archived?: boolean;
  chat_blocked?: boolean;
  bio?: string;
  website_url?: string | null;
  social_links?: {
    x?: string;
    instagram?: string;
    facebook?: string;
    linkedin?: string;
    github?: string;
    youtube?: string;
  } | null;
}

export interface AppSession {
  token: string;
  user: AppUser;
}

type UserLike = Partial<AppUser> & {
  id?: string;
  uuid?: string;
  email?: string;
  username?: string;
  first_name?: string;
  last_name?: string;
  display_name?: string;
  profile_picture_url?: string | null;
  online_status?: boolean;
  last_seen?: string | null;
  last_message_at?: string | null;
  last_message_preview?: string | null;
  last_message_sender_id?: string | null;
  unread_count?: number;
  bio?: string;
  website_url?: string | null;
  social_links?: {
    x?: string;
    instagram?: string;
    facebook?: string;
    linkedin?: string;
    github?: string;
    youtube?: string;
  } | null;
};

const SESSION_KEY = "chatSession";
const LEGACY_USER_KEY = "currentUser";
const LEGACY_TOKEN_KEY = "authToken";
const USERNAME_MAP_KEY = "chatUsernames";

const normalizeUsernamePart = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]/g, "");

const deriveUsername = (user: UserLike) => {
  const fromNames = normalizeUsernamePart(`${user.first_name || ""}${user.last_name || ""}`);
  if (fromNames) {
    return fromNames;
  }

  const fromUsername = normalizeUsernamePart(user.username || "");
  if (fromUsername) {
    return fromUsername;
  }

  const emailPrefix = (user.email || "").split("@")[0] || "";
  const fromEmail = normalizeUsernamePart(emailPrefix);
  if (fromEmail) {
    return fromEmail;
  }

  return "user";
};

const buildDisplayName = (user: Partial<AppUser>) => {
  const fullName = `${user.first_name || ""} ${user.last_name || ""}`.trim();
  return fullName || user.display_name || user.email || "Unknown User";
};

export const normalizeUser = (rawUser: unknown): AppUser => {
  const user: UserLike =
    rawUser && typeof rawUser === "object" ? (rawUser as UserLike) : {};

  const uuid = user.uuid || user.id || "";
  const email = user.email || user.username || "";
  const username = deriveUsername(user);

  return {
    id: uuid,
    uuid,
    username,
    email,
    first_name: user.first_name || "",
    last_name: user.last_name || "",
    display_name: buildDisplayName(user),
    profile_picture_url: user.profile_picture_url || null,
    online_status: user.online_status,
    last_seen: user.last_seen || null,
    last_message_at: user.last_message_at || null,
    last_message_preview: typeof user.last_message_preview === "string" ? user.last_message_preview : null,
    last_message_sender_id: typeof user.last_message_sender_id === "string" ? user.last_message_sender_id : null,
    last_message_status: typeof user.last_message_status === "string" ? user.last_message_status : null,
    last_message_read_at: typeof user.last_message_read_at === "string" ? user.last_message_read_at : null,
    unread_count: typeof user.unread_count === "number" && Number.isFinite(user.unread_count) ? Math.max(0, Math.floor(user.unread_count)) : 0,
    chat_pinned: Boolean(user.chat_pinned),
    chat_muted: Boolean(user.chat_muted),
    chat_archived: Boolean(user.chat_archived),
    chat_blocked: Boolean(user.chat_blocked),
    bio: typeof user.bio === "string" ? user.bio : "",
    website_url: typeof user.website_url === "string" ? user.website_url : null,
    social_links:
      user.social_links && typeof user.social_links === "object"
        ? {
            x: typeof user.social_links.x === "string" ? user.social_links.x : "",
            instagram: typeof user.social_links.instagram === "string" ? user.social_links.instagram : "",
            facebook: typeof user.social_links.facebook === "string" ? user.social_links.facebook : "",
            linkedin: typeof user.social_links.linkedin === "string" ? user.social_links.linkedin : "",
            github: typeof user.social_links.github === "string" ? user.social_links.github : "",
            youtube: typeof user.social_links.youtube === "string" ? user.social_links.youtube : "",
          }
        : { x: "", instagram: "", facebook: "", linkedin: "", github: "", youtube: "" },
  };
};

export const saveStoredUsername = (uuid: string, username: string) => {
  const trimmedUuid = (uuid || "").trim();
  const trimmedUsername = normalizeUsernamePart(username || "");
  if (!trimmedUuid || !trimmedUsername) {
    return;
  }

  try {
    const raw = localStorage.getItem(USERNAME_MAP_KEY);
    const parsed =
      raw && typeof raw === "string" ? (JSON.parse(raw) as Record<string, string>) : {};
    parsed[trimmedUuid] = trimmedUsername;
    localStorage.setItem(USERNAME_MAP_KEY, JSON.stringify(parsed));
  } catch {
    // ignore localStorage write errors
  }
};

export const getStoredUsername = (uuid: string) => {
  const trimmedUuid = (uuid || "").trim();
  if (!trimmedUuid) {
    return "";
  }

  try {
    const raw = localStorage.getItem(USERNAME_MAP_KEY);
    if (!raw) {
      return "";
    }
    const parsed = JSON.parse(raw) as Record<string, string>;
    const value = parsed[trimmedUuid];
    return typeof value === "string" ? value : "";
  } catch {
    return "";
  }
};

export const saveSession = (session: AppSession) => {
  const normalized = {
    token: session.token,
    user: normalizeUser(session.user),
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(normalized));
  localStorage.setItem(LEGACY_USER_KEY, JSON.stringify(normalized.user));
  localStorage.setItem(LEGACY_TOKEN_KEY, normalized.token);
  saveStoredUsername(normalized.user.uuid, normalized.user.username);
};

export const getSession = (): AppSession | null => {
  const raw = localStorage.getItem(SESSION_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.token && parsed?.user) {
        return {
          token: parsed.token,
          user: normalizeUser(parsed.user),
        };
      }
    } catch {
      return null;
    }
  }

  const legacyUserRaw = localStorage.getItem(LEGACY_USER_KEY);
  const legacyToken = localStorage.getItem(LEGACY_TOKEN_KEY);
  if (!legacyUserRaw || !legacyToken) {
    return null;
  }

  try {
    const legacyUser = normalizeUser(JSON.parse(legacyUserRaw));
    const session = {
      token: legacyToken,
      user: legacyUser,
    };
    saveSession(session);
    return session;
  } catch {
    return null;
  }
};

export const clearSession = () => {
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(LEGACY_USER_KEY);
  localStorage.removeItem(LEGACY_TOKEN_KEY);
};

export const getAuthToken = () => getSession()?.token || "";
export const getCurrentUser = () => getSession()?.user || null;
export const getCurrentUserUuid = () => getSession()?.user.uuid || "";
export const isLoggedIn = () => Boolean(getSession()?.token && getSession()?.user.uuid);
