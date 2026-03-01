import { AppUser, getSession, normalizeUser } from "./session";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api";
const AUTH_API_URL =
  import.meta.env.VITE_AUTH_API_URL || "https://rxcodexai.com/api/v1/users/users.php";
const OTP_GENERATE_API_URL = import.meta.env.VITE_OTP_GENERATE_API_URL || "";
const OTP_SEND_API_URL = import.meta.env.VITE_OTP_SEND_API_URL || "";
const OTP_VERIFY_API_URL = import.meta.env.VITE_OTP_VERIFY_API_URL || "";

interface RequestOptions extends RequestInit {
  authenticated?: boolean;
}

interface ApiEnvelope {
  success?: boolean;
  message?: string;
}

interface ExternalAuthUser {
  uuid: string;
  first_name: string;
  last_name: string;
  email: string;
  email_verified_at?: string | null;
  profile_picture_url?: string | null;
  created_at?: string;
}

interface ExternalAuthResponse extends ApiEnvelope {
  success: boolean;
  token?: string;
  user?: ExternalAuthUser;
}

const toApiUrl = (path: string) => `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;

const buildHeaders = (authenticated: boolean, headers?: HeadersInit) => {
  const built = new Headers(headers || {});
  if (!built.has("Content-Type")) {
    built.set("Content-Type", "application/json");
  }

  if (authenticated) {
    const session = getSession();
    if (session?.token) {
      built.set("Authorization", `Bearer ${session.token}`);
    }
    if (session?.user?.uuid) {
      built.set("x-user-uuid", session.user.uuid);
    }
  }

  return built;
};

const request = async <T>(path: string, options: RequestOptions = {}): Promise<T> => {
  const authenticated = options.authenticated ?? true;
  const headers = buildHeaders(authenticated, options.headers);
  let response: Response;
  try {
    response = await fetch(toApiUrl(path), {
      ...options,
      headers,
    });
  } catch {
    throw new Error("Could not reach app server. Make sure backend is running on port 3001.");
  }

  let payload: ApiEnvelope | null = null;
  try {
    payload = (await response.json()) as ApiEnvelope;
  } catch {
    payload = null;
  }

  if (!response.ok || payload?.success === false) {
    throw new Error(payload?.message || "Request failed");
  }

  return payload as T;
};

const callAuthProvider = async (
  action: "register" | "login",
  payload: Record<string, string>,
) => {
  let response: Response;
  try {
    response = await fetch(AUTH_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        ...payload,
      }),
    });
  } catch {
    throw new Error("Could not reach auth API endpoint");
  }

  let data: ExternalAuthResponse | null = null;
  try {
    data = (await response.json()) as ExternalAuthResponse;
  } catch {
    data = null;
  }

  if (!response.ok || !data?.success) {
    throw new Error(data?.message || `Auth ${action} failed`);
  }

  if (!data.user?.uuid) {
    throw new Error("Auth API returned invalid user payload");
  }

  return data;
};

interface OtpGenerateResponse extends ApiEnvelope {
  success: boolean;
  otp?: string | number;
}

interface OtpSendResponse extends ApiEnvelope {
  success: boolean;
  message?: string;
}

interface OtpVerifyResponse extends ApiEnvelope {
  success: boolean;
  message?: string;
}

const postExternalJson = async <T extends ApiEnvelope>(url: string, body: Record<string, unknown>, label: string) => {
  const endpoint = String(url || "").trim();
  if (!endpoint) {
    throw new Error(`${label} endpoint is not configured`);
  }

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error(`Could not reach ${label} endpoint`);
  }

  let payload: T | null = null;
  try {
    payload = (await response.json()) as T;
  } catch {
    payload = null;
  }

  if (!response.ok || payload?.success === false) {
    throw new Error(payload?.message || `${label} request failed`);
  }

  if (!payload) {
    throw new Error(`${label} returned invalid response`);
  }

  return payload;
};

export const otpApi = {
  generate: async (email: string) => {
    const payload = await postExternalJson<OtpGenerateResponse>(
      OTP_GENERATE_API_URL,
      { email },
      "OTP generate",
    );

    const otp = String(payload.otp || "").trim();
    if (!otp) {
      throw new Error("OTP generate API did not return an OTP code");
    }

    return {
      success: true,
      otp,
      message: payload.message || "OTP generated",
    };
  },
  send: async (input: { email: string; otp_code: string }) => {
    const payload = await postExternalJson<OtpSendResponse>(
      OTP_SEND_API_URL,
      {
        email: input.email,
        otp_code: input.otp_code,
      },
      "OTP mail send",
    );

    return {
      success: true,
      message: payload.message || "Code sent successfully",
    };
  },
  verify: async (input: { email: string; otp: string }) => {
    const payload = await postExternalJson<OtpVerifyResponse>(
      OTP_VERIFY_API_URL,
      {
        email: input.email,
        otp: input.otp,
      },
      "OTP verify",
    );

    return {
      success: true,
      message: payload.message || "OTP verified successfully",
    };
  },
};

export const authApi = {
  register: async (input: {
    email: string;
    first_name: string;
    last_name: string;
    password: string;
  }) => {
    const data = await callAuthProvider("register", {
      email: input.email,
      first_name: input.first_name,
      last_name: input.last_name,
      password: input.password,
    });

    return {
      success: true,
      message: data.message || "User created",
      user: normalizeUser(data.user),
    };
  },
  login: async (input: { email: string; password: string }) => {
    const data = await callAuthProvider("login", {
      email: input.email,
      password: input.password,
    });

    if (!data.token) {
      throw new Error("Auth API did not return a token");
    }

    return {
      success: true,
      message: data.message || "Login successful",
      token: data.token,
      user: normalizeUser(data.user),
    };
  },
};

export const usersApi = {
  syncFromAuth: async (input: { token: string; user: AppUser }) => {
    const headers = buildHeaders(false);
    headers.set("Authorization", `Bearer ${input.token}`);
    headers.set("x-user-uuid", input.user.uuid);

    const response = await request<{ success: boolean; user: AppUser }>("/users/sync", {
      method: "POST",
      authenticated: false,
      headers,
      body: JSON.stringify({ user: input.user }),
    });

    return normalizeUser(response.user);
  },
  me: async () => {
    const data = await request<{ success: boolean; user: AppUser }>("/users/me");
    return normalizeUser(data.user);
  },
  list: async () => {
    const data = await request<{ success: boolean; users: AppUser[] }>("/users");
    return data.users.map(normalizeUser);
  },
  byId: async (uuid: string) => {
    const data = await request<{ success: boolean; user: AppUser }>(`/users/${uuid}`);
    return normalizeUser(data.user);
  },
  updateProfile: async (input: {
      profile_picture_url?: string | null;
      first_name?: string;
      last_name?: string;
      bio?: string;
      website_url?: string | null;
      social_links?: {
        x?: string;
        instagram?: string;
        facebook?: string;
        linkedin?: string;
        github?: string;
        youtube?: string;
      };
    }) => {
    const data = await request<{ success: boolean; user: AppUser }>("/users/me/profile", {
      method: "PATCH",
      body: JSON.stringify(input),
    });
    return normalizeUser(data.user);
  },
  savePushSubscription: async (subscription: PushSubscriptionJSON) => {
    await request<{ success: boolean; subscriptions_count: number }>("/users/me/push-subscriptions", {
      method: "POST",
      body: JSON.stringify({ subscription }),
    });
  },
  removePushSubscription: async (endpoint: string) => {
    await request<{ success: boolean; removed: number }>("/users/me/push-subscriptions", {
      method: "DELETE",
      body: JSON.stringify({ endpoint }),
    });
  },
};

export interface AppGroup {
  id: string;
  uuid: string;
  type: "group";
  name: string;
  profile_picture_url: string | null;
  created_by: string;
  member_uuids: string[];
  members_count: number;
  member_previews: {
    uuid: string;
    display_name: string;
    profile_picture_url: string | null;
  }[];
  members?: AppUser[];
  created_at?: string | null;
  updated_at?: string | null;
}

export interface ChatMessage {
  id: string;
  client_id?: string | null;
  message_type?: "chat" | "system_call";
  content: string;
  sender_id: string;
  receiver_id: string;
  group_id?: string | null;
  created_at: string;
  edited_at?: string | null;
  read_at: string | null;
  read_by_uuids?: string[];
  status: string;
  file_url: string | null;
  file_type: string | null;
  reactions?: { user_uuid: string; emoji: string }[];
  pinned?: boolean;
  pinned_at?: string | null;
  pinned_by?: string | null;
  reply_to_id: string | null;
  call_meta?: {
    call_id: string | null;
    mode: "audio" | "video" | null;
    state: "ended" | "missed" | "declined" | null;
    caller_uuid: string | null;
    ended_by_uuid: string | null;
    ended_reason: string | null;
    started_at: string | null;
    ended_at: string | null;
    duration_sec: number;
  } | null;
  ai_meta?: {
    thinking?: string | null;
    model?: string | null;
    links?: string[];
    tools_used?: string[];
    tool_payload?: Record<string, unknown> | null;
    metrics?: {
      endpoint?: string | null;
      stream_mode?: string | null;
      total_duration_ms?: number | null;
      first_token_ms?: number | null;
      chunk_count?: number | null;
      output_chars?: number | null;
      thinking_chars?: number | null;
      eval_count?: number | null;
      prompt_eval_count?: number | null;
      eval_duration_ms?: number | null;
      prompt_eval_duration_ms?: number | null;
      load_duration_ms?: number | null;
      provider?: string | null;
      requested_model?: string | null;
      resolved_model?: string | null;
      model_preset?: string | null;
      fallback_model_used?: boolean | null;
      fallback_api_key_index?: number | null;
      fallback_api_key_rotated?: boolean | null;
      api_key_pool_size?: number | null;
      web_searched?: boolean | null;
      web_searched_at?: string | null;
      two_pass_search?: boolean | null;
      search_strategy?: string | null;
      search_query?: string | null;
      search_mode?: string | null;
      search_result_count?: number | null;
      search_sources_count?: number | null;
    } | null;
  } | null;
}

export const groupsApi = {
  list: async () => {
    const data = await request<{ success: boolean; groups: AppGroup[] }>("/groups");
    return Array.isArray(data.groups) ? data.groups : [];
  },
  byId: async (groupUuid: string) => {
    const data = await request<{ success: boolean; group: AppGroup }>(`/groups/${encodeURIComponent(groupUuid)}`);
    return data.group;
  },
  create: async (input: { name: string; member_uuids: string[]; profile_picture_url?: string | null }) => {
    const data = await request<{ success: boolean; group: AppGroup }>("/groups", {
      method: "POST",
      body: JSON.stringify(input),
    });
    return data.group;
  },
};

export interface MessageListPage {
  has_more: boolean;
  next_before: string | null;
  returned: number;
}

export interface MessageListResponse {
  messages: ChatMessage[];
  page?: MessageListPage | null;
}

export interface ConversationSettingsRecord {
  theme: string;
  custom_nickname: string;
  peer_uuid?: string | null;
  muted?: boolean;
  pinned?: boolean;
  archived?: boolean;
  blocked?: boolean;
  draft_message?: string;
  reported_at?: string | null;
  report_reason?: string;
}

const buildMessageListQueryString = (options?: {
  limit?: number;
  before?: string | null;
  q?: string;
  media_only?: boolean;
  pinned_only?: boolean;
  mark_read?: boolean;
}) => {
  const params = new URLSearchParams();
  if (!options) {
    return "";
  }
  if (typeof options.limit === "number" && Number.isFinite(options.limit) && options.limit > 0) {
    params.set("limit", String(Math.floor(options.limit)));
  }
  if (typeof options.before === "string" && options.before.trim()) {
    params.set("before", options.before.trim());
  }
  if (typeof options.q === "string" && options.q.trim()) {
    params.set("q", options.q.trim());
  }
  if (typeof options.media_only === "boolean") {
    params.set("media_only", options.media_only ? "1" : "0");
  }
  if (typeof options.pinned_only === "boolean") {
    params.set("pinned_only", options.pinned_only ? "1" : "0");
  }
  if (typeof options.mark_read === "boolean") {
    params.set("mark_read", options.mark_read ? "1" : "0");
  }
  const query = params.toString();
  return query ? `?${query}` : "";
};

export const messagesApi = {
  listByUserPage: async (
    otherUserUuid: string,
    options?: { limit?: number; before?: string | null; q?: string; media_only?: boolean; pinned_only?: boolean; mark_read?: boolean },
  ) => {
    const suffix = buildMessageListQueryString(options);
    const data = await request<{ success: boolean; messages: ChatMessage[]; page?: MessageListPage | null }>(`/messages/${otherUserUuid}${suffix}`);
    return {
      messages: Array.isArray(data.messages) ? data.messages : [],
      page: data.page || null,
    } satisfies MessageListResponse;
  },
  listByUser: async (otherUserUuid: string) => {
    const data = await request<{ success: boolean; messages: ChatMessage[] }>(`/messages/${otherUserUuid}`);
    return Array.isArray(data.messages) ? data.messages : [];
  },
  searchInConversation: async (otherUserUuid: string, query: string, limit = 40) => {
    const data = await messagesApi.listByUserPage(otherUserUuid, { q: query, limit, mark_read: false });
    return data;
  },
  listMedia: async (otherUserUuid: string, limit = 80, before?: string | null) => {
    const data = await messagesApi.listByUserPage(otherUserUuid, { media_only: true, limit, before: before || null, mark_read: false });
    return data;
  },
  send: async (input: {
    receiver_id: string;
    client_id?: string;
    content?: string;
    file_url?: string | null;
    file_type?: string | null;
    reply_to_id?: string | null;
  }) => {
    const data = await request<{ success: boolean; message: ChatMessage }>("/messages", {
      method: "POST",
      body: JSON.stringify(input),
    });
    return data.message;
  },
  markRead: async (otherUserUuid: string) => {
    await request<{ success: boolean; updated: number }>(`/messages/${otherUserUuid}/read`, {
      method: "POST",
      body: JSON.stringify({}),
    });
  },
  delete: async (messageId: string) => {
    const data = await request<{ success: boolean; message: ChatMessage }>(`/messages/${messageId}/delete`, { method: "PATCH", body: JSON.stringify({}) });
    return data.message;
  },
  edit: async (messageId: string, content: string) => {
    const data = await request<{ success: boolean; message: ChatMessage }>(`/messages/${messageId}/edit`, { method: "PATCH", body: JSON.stringify({ content }) });
    return data.message;
  },
  react: async (messageId: string, emoji: string) => {
    const data = await request<{ success: boolean; message: ChatMessage }>(`/messages/${messageId}/reaction`, { method: "PATCH", body: JSON.stringify({ emoji }) });
    return data.message;
  },
  pin: async (messageId: string, pinned?: boolean) => {
    const body = typeof pinned === "boolean" ? { pinned } : {};
    const data = await request<{ success: boolean; message: ChatMessage }>(`/messages/${messageId}/pin`, { method: "PATCH", body: JSON.stringify(body) });
    return data.message;
  },
  clearConversation: async (otherUserUuid: string) => {
    const data = await request<{ success: boolean; deletedCount: number }>(`/messages/${otherUserUuid}`, { method: "DELETE", body: JSON.stringify({}) });
    return data.deletedCount;
  },
};

export const settingsApi = {
  get: async (peerUuid?: string) => {
    const normalizedPeerUuid = (peerUuid || "").trim();
    const path = normalizedPeerUuid ? `/settings?peer_uuid=${encodeURIComponent(normalizedPeerUuid)}` : "/settings";
    const data = await request<{ success: boolean; settings: ConversationSettingsRecord }>(path);
    return data.settings;
  },
  listConversationSettings: async () => {
    const data = await request<{ success: boolean; conversation_settings: ConversationSettingsRecord[] }>("/settings/conversations");
    return Array.isArray(data.conversation_settings) ? data.conversation_settings : [];
  },
  save: async (
    input: {
      theme?: string;
      custom_nickname?: string;
      muted?: boolean;
      pinned?: boolean;
      archived?: boolean;
      blocked?: boolean;
      draft_message?: string;
      clear_draft?: boolean;
      report_contact?: boolean;
      report_reason?: string;
    },
    peerUuid?: string,
  ) => {
    const normalizedPeerUuid = (peerUuid || "").trim();
    const path = normalizedPeerUuid ? `/settings?peer_uuid=${encodeURIComponent(normalizedPeerUuid)}` : "/settings";
    const data = await request<{ success: boolean; settings: ConversationSettingsRecord }>(path, {
      method: "PUT",
      body: JSON.stringify(input),
    });
    return data.settings;
  },
};
export interface AiControlSettings {
  model_preset: "fast" | "balanced" | "best";
  budget_guard_enabled: boolean;
  monthly_request_limit: number;
  monthly_search_limit: number;
  monthly_cost_usd_limit: number;
  updated_at?: string | null;
}

export interface AiUsageSnapshot {
  period_key: string;
  resets_at: string | null;
  requests_used: number;
  search_requests_used: number;
  tool_only_requests_used: number;
  input_chars: number;
  output_chars: number;
  estimated_input_tokens: number;
  estimated_output_tokens: number;
  estimated_cost_usd: number;
  last_request_at: string | null;
  last_search_at: string | null;
  last_model: string | null;
  last_provider: string | null;
  last_model_preset: string | null;
  limits: {
    requests: number;
    search_requests: number;
    estimated_cost_usd: number;
  };
  remaining: {
    requests: number;
    search_requests: number;
    estimated_cost_usd: number;
  };
}

export interface AiRuntimeInfo {
  provider: string;
  default_model: string;
  default_preset: "fast" | "balanced" | "best";
  presets: {
    fast: string | null;
    balanced: string | null;
    best: string | null;
  };
}

export interface AiControlSnapshot {
  settings: AiControlSettings;
  usage: AiUsageSnapshot;
  runtime: AiRuntimeInfo;
}

export const aiApi = {
  getSettings: async () => {
    return request<AiControlSnapshot>("/ai/settings");
  },
  saveSettings: async (input: Partial<AiControlSettings>) => {
    return request<AiControlSnapshot>("/ai/settings", {
      method: "PUT",
      body: JSON.stringify(input),
    });
  },
  getUsage: async () => {
    return request<{ success?: boolean; usage: AiUsageSnapshot; runtime: AiRuntimeInfo; settings: AiControlSettings }>("/ai/usage");
  },
};

export const uploadApi = {
  upload: async (file: File) => {
    const session = getSession();
    if (!session?.token || !session.user.uuid) {
      throw new Error("Unauthorized");
    }

    const formData = new FormData();
    formData.append("file", file);

    const response = await fetch(toApiUrl("/uploads"), {
      method: "POST",
      body: formData,
      headers: {
        Authorization: `Bearer ${session.token}`,
        "x-user-uuid": session.user.uuid,
      },
    });

    const payload = (await response.json()) as
      | { success?: boolean; message?: string; file_url?: string; file_type?: string }
      | null;
    if (!response.ok || payload?.success === false || !payload?.file_url) {
      throw new Error(payload?.message || "Upload failed");
    }

    return {
      success: true,
      file_url: payload.file_url,
      file_type: payload.file_type || "",
    };
  },
};


