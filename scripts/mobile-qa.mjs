import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import http from "node:http";
import express from "express";
import { Server as SocketIOServer } from "socket.io";
import { chromium, webkit, devices } from "playwright";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_DIR = path.resolve(__dirname, "..");
const ROOT_DIR = path.resolve(FRONTEND_DIR, "..");
const DIST_DIR = path.join(FRONTEND_DIR, "dist");
const ARTIFACT_DIR = path.join(FRONTEND_DIR, "qa-artifacts", "mobile");
const PORT = 4173;
const SOCKET_MIRROR_PORT = 3001;
const HOST = "127.0.0.1";
const BASE_URL = `http://${HOST}:${PORT}`;
const AXE_PATH = path.join(FRONTEND_DIR, "node_modules", "axe-core", "axe.min.js");
const ARGS = new Set(process.argv.slice(2));
const INCLUDE_DESKTOP = ARGS.has("--include-desktop");
const REPORT_PATH = path.join(
  ARTIFACT_DIR,
  INCLUDE_DESKTOP ? "final-e2e-report.json" : "mobile-qa-report.json",
);

const AI_UUID = "00000000-0000-4000-8000-000000000001";
const ME_UUID = "11111111-1111-4111-8111-111111111111";
const ADAM_UUID = "22222222-2222-4222-8222-222222222222";
const SARA_UUID = "33333333-3333-4333-8333-333333333333";
const MIKE_UUID = "44444444-4444-4444-8444-444444444444";
const QA_GROUP_UUID = "55555555-5555-4555-8555-555555555555";

const RESULTS = [];
const startTime = Date.now();
const now = Date.now();
const iso = (deltaMs = 0) => new Date(now + deltaMs).toISOString();
const clone = (value) => JSON.parse(JSON.stringify(value));

const svgData = (label, bg = "#1f2937", fg = "#ffffff", w = 160, h = 160) => {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'><rect width='100%' height='100%' rx='20' fill='${bg}'/><text x='50%' y='54%' dominant-baseline='middle' text-anchor='middle' font-family='Arial' font-size='${Math.min(w, h) / 3.2}' fill='${fg}'>${String(label || "?").replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
};

const photoData = (title, c1 = "#0f172a", c2 = "#1d4ed8") => {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='900' height='520' viewBox='0 0 900 520'><defs><linearGradient id='g' x1='0' x2='1' y1='0' y2='1'><stop stop-color='${c1}'/><stop offset='1' stop-color='${c2}'/></linearGradient></defs><rect width='100%' height='100%' fill='url(#g)'/><circle cx='700' cy='120' r='90' fill='rgba(255,255,255,0.08)'/><circle cx='140' cy='420' r='120' fill='rgba(255,255,255,0.06)'/><rect x='120' y='140' width='660' height='240' rx='22' fill='rgba(255,255,255,0.06)' stroke='rgba(255,255,255,0.18)'/><text x='450' y='268' dominant-baseline='middle' text-anchor='middle' font-family='Arial' font-size='38' fill='#eef2ff'>${String(title).replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
};

const currentUser = {
  id: ME_UUID,
  uuid: ME_UUID,
  username: "rxmha",
  email: "qa-user@example.com",
  first_name: "Rx",
  last_name: "Mha",
  display_name: "Rx Mha",
  profile_picture_url: svgData("RX", "#111827"),
  online_status: true,
  last_seen: iso(-60_000),
  bio: "Building and testing a production-ready messaging app.",
  website_url: "https://example.com",
  social_links: {
    github: "github.com/rxmha",
    x: "x.com/rxmha",
    instagram: "",
    facebook: "",
    linkedin: "linkedin.com/in/rxmha",
    youtube: "",
  },
};

const contactsBase = [
  {
    id: ADAM_UUID,
    uuid: ADAM_UUID,
    username: "adamcruse",
    email: "adam@example.com",
    first_name: "Adam",
    last_name: "Cruse",
    display_name: "Adam Cruse",
    profile_picture_url: svgData("A", "#1f2937"),
    online_status: true,
    last_seen: iso(-20_000),
    bio: "Designer, coffee addict, and meme sender.",
    website_url: "https://adam.example.com",
    social_links: { github: "", x: "", instagram: "", facebook: "", linkedin: "", youtube: "" },
  },
  {
    id: SARA_UUID,
    uuid: SARA_UUID,
    username: "sarawrites",
    email: "sara@example.com",
    first_name: "Sara",
    last_name: "Khan",
    display_name: "Sara Khan",
    profile_picture_url: svgData("S", "#312e81"),
    online_status: false,
    last_seen: iso(-3_600_000),
    bio: "Writer and researcher.",
    website_url: "",
    social_links: { github: "", x: "", instagram: "", facebook: "", linkedin: "", youtube: "" },
  },
  {
    id: MIKE_UUID,
    uuid: MIKE_UUID,
    username: "mikebuilds",
    email: "mike@example.com",
    first_name: "Mike",
    last_name: "Builds",
    display_name: "Mike Builds",
    profile_picture_url: svgData("M", "#064e3b"),
    online_status: false,
    last_seen: iso(-9_600_000),
    bio: "Hardware guy.",
    website_url: "",
    social_links: { github: "github.com/mike", x: "", instagram: "", facebook: "", linkedin: "", youtube: "" },
  },
  {
    id: AI_UUID,
    uuid: AI_UUID,
    username: "txa1",
    email: "ai@local",
    first_name: "Txa",
    last_name: "1",
    display_name: "Txa 1",
    profile_picture_url: svgData("AI", "#000000"),
    online_status: true,
    last_seen: iso(-1_000),
    bio: "AI agent",
    website_url: "",
    social_links: { github: "", x: "", instagram: "", facebook: "", linkedin: "", youtube: "" },
  },
];

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

const makeMessage = (partial) => ({
  id: partial.id,
  client_id: partial.client_id || null,
  message_type: partial.message_type || "chat",
  content: partial.content || "",
  sender_id: partial.sender_id,
  receiver_id: partial.receiver_id || "",
  group_id: partial.group_id || null,
  created_at: partial.created_at,
  edited_at: partial.edited_at || null,
  read_at: partial.read_at ?? null,
  read_by_uuids: partial.read_by_uuids || [],
  status: partial.status || "sent",
  file_url: partial.file_url || null,
  file_type: partial.file_type || null,
  reactions: partial.reactions || [],
  pinned: Boolean(partial.pinned),
  pinned_at: partial.pinned_at || null,
  pinned_by: partial.pinned_by || null,
  reply_to_id: partial.reply_to_id || null,
  call_meta: partial.call_meta || null,
  ai_meta: partial.ai_meta || null,
});

const directImage1 = photoData("Shared Photo 1", "#0b1324", "#1d4ed8");
const directImage2 = photoData("Shared Photo 2", "#1f2937", "#0ea5e9");

const aiSearchPayload = {
  search: {
    mode: "text",
    query: "best trending videos on YouTube 2024",
    result_count: 6,
    strategy: "natural_language_auto_search",
    searched_at: iso(-30_000),
    web_searched: true,
    two_pass_search: true,
    items: [
      { title: "YouTube Trends", snippet: "Top trending videos and creators worldwide.", link: "https://trends.youtube.com/", source: "YouTube", image_url: photoData("YT", "#7f1d1d", "#ef4444"), published_at: "2026-02-26" },
      { title: "Creator News", snippet: "Latest changes in YouTube discoverability and ranking.", link: "https://www.theverge.com/tech", source: "The Verge", image_url: photoData("News", "#0f172a", "#334155"), published_at: "2026-02-25" },
      { title: "TubeBuddy Trends", snippet: "Keyword and trending topics for YouTube creators.", link: "https://www.tubebuddy.com/", source: "TubeBuddy", image_url: photoData("SEO", "#1e293b", "#3b82f6"), published_at: "2026-02-24" },
    ],
    sources: [
      "https://trends.youtube.com/",
      "https://www.theverge.com/tech",
      "https://www.tubebuddy.com/",
      "https://support.google.com/youtube",
      "https://www.socialblade.com/",
      "https://www.statista.com/",
      "https://blog.youtube/",
    ],
  },
};

const longParagraph = Array.from(
  { length: 20 },
  (_, i) =>
    `This is a long mobile rendering paragraph line ${i + 1} with enough text to wrap and test readability, spacing, and overflow behavior across narrow phone screens.`,
).join(" ");

const state = {
  currentUser: clone(currentUser),
  contacts: clone(contactsBase),
  groups: [
    {
      id: QA_GROUP_UUID,
      uuid: QA_GROUP_UUID,
      type: "group",
      name: "Weekend Team",
      profile_picture_url: null,
      created_by: ME_UUID,
      member_uuids: [ME_UUID, ADAM_UUID, SARA_UUID],
      members_count: 3,
      member_previews: [
        { uuid: ADAM_UUID, display_name: "Adam Cruse", profile_picture_url: contactsBase[0].profile_picture_url },
        { uuid: SARA_UUID, display_name: "Sara Khan", profile_picture_url: contactsBase[1].profile_picture_url },
        { uuid: ME_UUID, display_name: "Rx Mha", profile_picture_url: currentUser.profile_picture_url },
      ],
      members: [clone(currentUser), clone(contactsBase[0]), clone(contactsBase[1])],
      created_at: iso(-86_400_000),
      updated_at: iso(-120_000),
    },
  ],
  settingsByPeer: {
    [ADAM_UUID]: { theme: "default", custom_nickname: "Dog", peer_uuid: ADAM_UUID, muted: false, pinned: true, archived: false, blocked: false, draft_message: "", reported_at: null, report_reason: "" },
    [SARA_UUID]: { theme: "default", custom_nickname: "", peer_uuid: SARA_UUID, muted: false, pinned: false, archived: true, blocked: false, draft_message: "", reported_at: null, report_reason: "" },
    [MIKE_UUID]: { theme: "default", custom_nickname: "", peer_uuid: MIKE_UUID, muted: true, pinned: false, archived: false, blocked: false, draft_message: "", reported_at: null, report_reason: "" },
    [AI_UUID]: { theme: "default", custom_nickname: "", peer_uuid: AI_UUID, muted: false, pinned: false, archived: false, blocked: false, draft_message: "", reported_at: null, report_reason: "" },
    __self__: { theme: "default", custom_nickname: "", peer_uuid: null, muted: false, pinned: false, archived: false, blocked: false, draft_message: "", reported_at: null, report_reason: "" },
  },
  messagesByConversation: {
    [ADAM_UUID]: [
      makeMessage({ id: "m1", sender_id: ADAM_UUID, receiver_id: ME_UUID, content: "Hey, check these assets on mobile and tell me how it looks.", created_at: iso(-600_000), status: "read", read_at: iso(-590_000) }),
      makeMessage({ id: "m2", sender_id: ME_UUID, receiver_id: ADAM_UUID, content: "Looks good. I also improved the dropdown and right sidebar color.", created_at: iso(-550_000), status: "delivered" }),
      makeMessage({ id: "m3", sender_id: ADAM_UUID, receiver_id: ME_UUID, content: "Great. Here's a mock screenshot.", created_at: iso(-500_000), status: "sent" }),
      makeMessage({ id: "m4", sender_id: ADAM_UUID, receiver_id: ME_UUID, content: "", file_url: directImage1, file_type: "image", created_at: iso(-495_000), status: "sent" }),
      makeMessage({ id: "m5", sender_id: ME_UUID, receiver_id: ADAM_UUID, content: "And another sample from my side.", created_at: iso(-450_000), status: "read", read_at: iso(-440_000) }),
      makeMessage({ id: "m6", sender_id: ME_UUID, receiver_id: ADAM_UUID, content: "", file_url: directImage2, file_type: "image", created_at: iso(-448_000), status: "read", read_at: iso(-440_000) }),
      makeMessage({ id: "m7", sender_id: ADAM_UUID, receiver_id: ME_UUID, content: "Can you open the message menu on phone and test the image viewer + call UI too?", created_at: iso(-380_000), status: "sent", reactions: [{ user_uuid: ME_UUID, emoji: "👍" }] }),
      makeMessage({ id: "m8", sender_id: ADAM_UUID, receiver_id: ME_UUID, content: "This last one should show as unread preview in contacts.", created_at: iso(-120_000), status: "sent" }),
    ],
    [SARA_UUID]: [makeMessage({ id: "s1", sender_id: SARA_UUID, receiver_id: ME_UUID, content: "Draft is ready.", created_at: iso(-7_200_000), status: "sent" })],
    [MIKE_UUID]: [makeMessage({ id: "k1", sender_id: ME_UUID, receiver_id: MIKE_UUID, content: "Sent the PCB photos.", created_at: iso(-4_800_000), status: "delivered" })],
    [AI_UUID]: [
      makeMessage({ id: "ai-u-1", sender_id: ME_UUID, receiver_id: AI_UUID, content: "Search for youtube videos... find and show me youtube videos... about anything", created_at: iso(-300_000), status: "read", read_at: iso(-299_000) }),
      makeMessage({ id: "ai-1", sender_id: AI_UUID, receiver_id: ME_UUID, content: longParagraph, created_at: iso(-298_000), status: "sent", ai_meta: { metrics: { provider: "groq", model_preset: "balanced" } } }),
      makeMessage({ id: "ai-2", sender_id: AI_UUID, receiver_id: ME_UUID, content: "```python\ndef hello(name: str) -> str:\n    return f\\\"Hello, {name}!\\\"\n\nprint(hello('LoveChatty'))\n```", created_at: iso(-296_000), status: "sent", ai_meta: { metrics: { provider: "groq", model_preset: "balanced" } } }),
      makeMessage({ id: "ai-3", sender_id: AI_UUID, receiver_id: ME_UUID, content: "I searched the web and found a few sources and trend references for you.", created_at: iso(-294_000), status: "sent", ai_meta: { tool_payload: aiSearchPayload, metrics: { provider: "groq", model_preset: "balanced", web_searched: true, web_searched_at: iso(-294_000), two_pass_search: true, search_strategy: "natural_language_auto_search" } } }),
    ],
    [`group:${QA_GROUP_UUID}`]: [],
  },
  aiControl: {
    settings: { model_preset: "balanced", budget_guard_enabled: true, monthly_request_limit: 500, monthly_search_limit: 100, monthly_cost_usd_limit: 10, updated_at: iso(-86_400_000) },
    usage: { period_key: "2026-02", resets_at: iso(3 * 24 * 60 * 60 * 1000), requests_used: 42, search_requests_used: 8, tool_only_requests_used: 2, input_chars: 50000, output_chars: 72000, estimated_input_tokens: 12500, estimated_output_tokens: 18000, estimated_cost_usd: 0.28, last_request_at: iso(-120000), last_search_at: iso(-300000), last_model: "llama-3.3-70b-versatile", last_provider: "groq", last_model_preset: "balanced", limits: { requests: 500, search_requests: 100, estimated_cost_usd: 10 }, remaining: { requests: 458, search_requests: 92, estimated_cost_usd: 9.72 } },
    runtime: { provider: "groq", default_model: "llama-3.3-70b-versatile", default_preset: "balanced", presets: { fast: "llama-3.1-8b-instant", balanced: "llama-3.3-70b-versatile", best: "llama-3.3-70b-versatile" } },
  },
  otpCodeByEmail: new Map(),
  authUsersByEmail: new Map(),
  socketsByUserUuid: new Map(),
  socketConnectRevisionByUserUuid: new Map(),
};
state.authUsersByEmail.set(state.currentUser.email.toLowerCase(), { ...state.currentUser, password: "Password123!" });

function getConversationKeyFromPeer(rawPeer) {
  const peer = String(rawPeer || "").trim();
  if (!peer) return "";
  return peer.startsWith("group:") ? peer : peer;
}

function listMessagesForPeer(peer) {
  const key = getConversationKeyFromPeer(peer);
  return state.messagesByConversation[key] || [];
}

function updateContactSummaries() {
  for (const contact of state.contacts) {
    if (contact.uuid === ME_UUID) continue;
    const messages = listMessagesForPeer(contact.uuid);
    const last = [...messages].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0] || null;
    const settings = state.settingsByPeer[contact.uuid] || {};
    contact.chat_pinned = Boolean(settings.pinned);
    contact.chat_muted = Boolean(settings.muted);
    contact.chat_archived = Boolean(settings.archived);
    contact.chat_blocked = Boolean(settings.blocked);
    contact.last_message_at = last?.created_at || null;
    contact.last_message_preview = last ? (last.content?.trim() || (last.file_type === "image" ? "Photo" : last.file_type === "video" ? "Video" : last.file_type === "audio" ? "Voice note" : last.file_url ? "Attachment" : "")) : null;
    contact.last_message_sender_id = last?.sender_id || null;
    contact.last_message_status = last?.status || null;
    contact.last_message_read_at = last?.read_at || null;
    contact.unread_count = messages.filter((m) => m.sender_id === contact.uuid && !m.read_at && m.status !== "deleted").length;
  }
}
updateContactSummaries();

function buildUserListPayload() {
  updateContactSummaries();
  return state.contacts.map((u) => ({ ...u }));
}

function getUserByUuid(uuid) {
  if (uuid === state.currentUser.uuid) return state.currentUser;
  return state.contacts.find((u) => u.uuid === uuid) || null;
}

function makeMessageListResponse(peer, query) {
  const params = query || {};
  let messages = [...listMessagesForPeer(peer)];
  const before = String(params.before || "").trim();
  if (before) {
    const beforeTs = new Date(before).getTime();
    if (!Number.isNaN(beforeTs)) messages = messages.filter((m) => new Date(m.created_at).getTime() < beforeTs);
  }
  const q = String(params.q || "").trim().toLowerCase();
  if (q) messages = messages.filter((m) => String(m.content || "").toLowerCase().includes(q));
  if (String(params.media_only || "0") === "1") messages = messages.filter((m) => Boolean(m.file_url));
  if (String(params.pinned_only || "0") === "1") messages = messages.filter((m) => Boolean(m.pinned));
  messages.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const limit = Math.max(1, Math.min(200, Number.parseInt(String(params.limit || "0"), 10) || messages.length || 50));
  const sliced = messages.slice(-limit);
  const hasMore = sliced.length < messages.length;
  const nextBefore = hasMore && sliced.length > 0 ? sliced[0].created_at : null;
  if (String(params.mark_read || "1") !== "0") {
    for (const msg of listMessagesForPeer(peer)) {
      if (msg.sender_id !== ME_UUID && !msg.read_at) {
        msg.read_at = iso(-1000);
        if (msg.status !== "deleted") msg.status = "read";
      }
    }
    updateContactSummaries();
  }
  return { success: true, messages: clone(sliced), page: { has_more: hasMore, next_before: nextBefore, returned: sliced.length } };
}

function createQaServer() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true }));

  app.get("/__qa__/ping", (_req, res) => res.json({ ok: true }));
  app.post("/__qa__/emit/incoming-call", (req, res) => {
    const toUserUuid = String(req.body?.toUserUuid || req.query.toUserUuid || ME_UUID);
    const fromUserUuid = String(req.body?.fromUserUuid || req.query.fromUserUuid || ADAM_UUID);
    const mode = String(req.body?.mode || req.query.mode || "audio") === "video" ? "video" : "audio";
    const sockets = state.socketsByUserUuid.get(toUserUuid) || [];
    const fromUser = getUserByUuid(fromUserUuid) || contactsBase[0];
    const payload = {
      callId: `qa-call-${Date.now()}`,
      mode,
      fromUserUuid,
      toUserUuid,
      fromDisplayName: fromUser?.display_name || "Incoming call",
      fromProfilePictureUrl: fromUser?.profile_picture_url || null,
      createdAt: new Date().toISOString(),
    };
    for (const s of sockets) s.emit("call:incoming", payload);
    res.json({ success: true, emitted: sockets.length, payload });
  });

  app.post("/api/telemetry/client-error", (_req, res) => res.json({ success: true }));
  app.get("/api/health", (_req, res) => res.json({ success: true, ai_runtime: { provider: "groq" } }));

  app.post("/api/users/sync", (req, res) => {
    state.currentUser = { ...state.currentUser, ...(req.body?.user || {}) };
    res.json({ success: true, user: state.currentUser });
  });
  app.get("/api/users/me", (_req, res) => res.json({ success: true, user: state.currentUser }));
  app.patch("/api/users/me/profile", (req, res) => {
    state.currentUser = {
      ...state.currentUser,
      ...(typeof req.body?.first_name === "string" ? { first_name: req.body.first_name } : {}),
      ...(typeof req.body?.last_name === "string" ? { last_name: req.body.last_name } : {}),
      ...(typeof req.body?.profile_picture_url !== "undefined" ? { profile_picture_url: req.body.profile_picture_url || null } : {}),
      ...(typeof req.body?.bio !== "undefined" ? { bio: String(req.body.bio || "") } : {}),
      ...(typeof req.body?.website_url !== "undefined" ? { website_url: req.body.website_url ? String(req.body.website_url) : null } : {}),
      ...(req.body?.social_links && typeof req.body.social_links === "object" ? { social_links: { ...(state.currentUser.social_links || {}), ...req.body.social_links } } : {}),
    };
    state.currentUser.display_name = `${state.currentUser.first_name || ""} ${state.currentUser.last_name || ""}`.trim() || state.currentUser.display_name;
    res.json({ success: true, user: state.currentUser });
  });
  app.post("/api/users/me/push-subscriptions", (_req, res) => res.json({ success: true, subscriptions_count: 1 }));
  app.delete("/api/users/me/push-subscriptions", (_req, res) => res.json({ success: true, removed: 1 }));
  app.get("/api/users", (_req, res) => res.json({ success: true, users: buildUserListPayload() }));
  app.get("/api/users/:uuid", (req, res) => {
    const user = getUserByUuid(req.params.uuid);
    if (!user) return res.status(404).json({ success: false, message: "User not found" });
    res.json({ success: true, user });
  });

  app.get("/api/groups", (_req, res) => res.json({ success: true, groups: state.groups }));
  app.get("/api/groups/:uuid", (req, res) => {
    const group = state.groups.find((g) => g.uuid === req.params.uuid);
    if (!group) return res.status(404).json({ success: false, message: "Group not found" });
    res.json({ success: true, group });
  });
  app.post("/api/groups", (req, res) => {
    const name = String(req.body?.name || "").trim() || "Untitled Group";
    const members = Array.isArray(req.body?.member_uuids) ? req.body.member_uuids.map(String) : [];
    const uuid = `66666666-6666-4666-8666-${String(Date.now()).slice(-12).padStart(12, "0")}`;
    const previews = members.slice(0, 4).map((id) => {
      const u = getUserByUuid(id);
      return { uuid: id, display_name: u?.display_name || id, profile_picture_url: u?.profile_picture_url || null };
    });
    const group = {
      id: uuid,
      uuid,
      type: "group",
      name,
      profile_picture_url: req.body?.profile_picture_url || null,
      created_by: ME_UUID,
      member_uuids: [ME_UUID, ...members.filter((m) => m !== ME_UUID)],
      members_count: 1 + members.filter((m) => m !== ME_UUID).length,
      member_previews: previews,
      members: [state.currentUser, ...members.map((id) => getUserByUuid(id)).filter(Boolean)],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    state.groups.unshift(group);
    state.messagesByConversation[`group:${uuid}`] = [];
    res.json({ success: true, group });
  });

  app.get("/api/settings/conversations", (_req, res) => {
    res.json({ success: true, conversation_settings: Object.values(state.settingsByPeer).filter((v) => v && v.peer_uuid) });
  });
  app.get("/api/settings", (req, res) => {
    const key = String(req.query.peer_uuid || "").trim() || "__self__";
    const fallback = { theme: "default", custom_nickname: "", peer_uuid: key === "__self__" ? null : key, muted: false, pinned: false, archived: false, blocked: false, draft_message: "", reported_at: null, report_reason: "" };
    res.json({ success: true, settings: state.settingsByPeer[key] || fallback });
  });
  app.put("/api/settings", (req, res) => {
    const key = String(req.query.peer_uuid || "").trim() || "__self__";
    const prev = state.settingsByPeer[key] || { theme: "default", custom_nickname: "", peer_uuid: key === "__self__" ? null : key, muted: false, pinned: false, archived: false, blocked: false, draft_message: "", reported_at: null, report_reason: "" };
    const patch = { ...req.body };
    if (patch.clear_draft) patch.draft_message = "";
    if (patch.report_contact) patch.reported_at = new Date().toISOString();
    delete patch.clear_draft;
    delete patch.report_contact;
    state.settingsByPeer[key] = { ...prev, ...patch, peer_uuid: key === "__self__" ? null : key };
    updateContactSummaries();
    res.json({ success: true, settings: state.settingsByPeer[key] });
  });

  app.get("/api/ai/settings", (_req, res) => res.json(clone(state.aiControl)));
  app.put("/api/ai/settings", (req, res) => {
    state.aiControl.settings = { ...state.aiControl.settings, ...req.body, updated_at: new Date().toISOString() };
    res.json(clone(state.aiControl));
  });
  app.get("/api/ai/usage", (_req, res) => {
    res.json({ success: true, usage: state.aiControl.usage, runtime: state.aiControl.runtime, settings: state.aiControl.settings });
  });
  app.post("/api/uploads", (_req, res) => {
    res.json({ success: true, file_url: photoData("Upload", "#0f172a", "#06b6d4"), file_type: "image" });
  });

  app.post("/api/messages/:peerUuid/read", (req, res) => {
    const peer = req.params.peerUuid;
    let updated = 0;
    for (const msg of listMessagesForPeer(peer)) {
      if (msg.sender_id !== ME_UUID && !msg.read_at) {
        msg.read_at = new Date().toISOString();
        if (msg.status !== "deleted") msg.status = "read";
        updated += 1;
      }
    }
    updateContactSummaries();
    res.json({ success: true, updated });
  });
  app.patch("/api/messages/:messageId/delete", (req, res) => {
    const messageId = req.params.messageId;
    for (const key of Object.keys(state.messagesByConversation)) {
      const msg = state.messagesByConversation[key].find((m) => m.id === messageId);
      if (msg) {
        msg.status = "deleted";
        msg.content = "This message was removed.";
        msg.file_url = null;
        msg.file_type = null;
        return res.json({ success: true, message: clone(msg) });
      }
    }
    return res.status(404).json({ success: false, message: "Message not found" });
  });
  app.patch("/api/messages/:messageId/edit", (req, res) => {
    const messageId = req.params.messageId;
    for (const key of Object.keys(state.messagesByConversation)) {
      const msg = state.messagesByConversation[key].find((m) => m.id === messageId);
      if (msg) {
        msg.content = String(req.body?.content || msg.content);
        msg.edited_at = new Date().toISOString();
        return res.json({ success: true, message: clone(msg) });
      }
    }
    return res.status(404).json({ success: false, message: "Message not found" });
  });
  app.patch("/api/messages/:messageId/reaction", (req, res) => {
    const messageId = req.params.messageId;
    const emoji = String(req.body?.emoji || "👍");
    for (const key of Object.keys(state.messagesByConversation)) {
      const msg = state.messagesByConversation[key].find((m) => m.id === messageId);
      if (msg) {
        const rest = (msg.reactions || []).filter((r) => r.user_uuid !== ME_UUID);
        msg.reactions = [...rest, { user_uuid: ME_UUID, emoji }];
        return res.json({ success: true, message: clone(msg) });
      }
    }
    return res.status(404).json({ success: false, message: "Message not found" });
  });
  app.patch("/api/messages/:messageId/pin", (req, res) => {
    const messageId = req.params.messageId;
    const nextPinned = typeof req.body?.pinned === "boolean" ? req.body.pinned : true;
    for (const key of Object.keys(state.messagesByConversation)) {
      const msg = state.messagesByConversation[key].find((m) => m.id === messageId);
      if (msg) {
        msg.pinned = nextPinned;
        msg.pinned_at = nextPinned ? new Date().toISOString() : null;
        msg.pinned_by = nextPinned ? ME_UUID : null;
        return res.json({ success: true, message: clone(msg) });
      }
    }
    return res.status(404).json({ success: false, message: "Message not found" });
  });
  app.delete("/api/messages/:peerUuid", (req, res) => {
    const peer = req.params.peerUuid;
    const deletedCount = listMessagesForPeer(peer).length;
    state.messagesByConversation[getConversationKeyFromPeer(peer)] = [];
    updateContactSummaries();
    res.json({ success: true, deletedCount });
  });
  app.post("/api/messages", (req, res) => {
    const receiver_id = String(req.body?.receiver_id || "").trim();
    const key = getConversationKeyFromPeer(receiver_id);
    if (!state.messagesByConversation[key]) state.messagesByConversation[key] = [];
    const msg = makeMessage({
      id: `m-${Date.now()}`,
      client_id: req.body?.client_id || null,
      sender_id: ME_UUID,
      receiver_id,
      content: String(req.body?.content || ""),
      file_url: req.body?.file_url || null,
      file_type: req.body?.file_type || null,
      reply_to_id: req.body?.reply_to_id || null,
      created_at: new Date().toISOString(),
      status: "sent",
    });
    state.messagesByConversation[key].push(msg);
    updateContactSummaries();
    const sockets = state.socketsByUserUuid.get(ME_UUID) || [];
    for (const s of sockets) s.emit("message:new", clone(msg));
    res.json({ success: true, message: clone(msg) });
  });
  app.get("/api/messages/:peerUuid", (req, res) => res.json(makeMessageListResponse(req.params.peerUuid, req.query)));
  app.get("/favicon.ico", (_req, res) => res.status(204).end());
  app.get("/sw.js", (_req, res) => res.status(204).end());

  app.use(express.static(DIST_DIR, { index: false }));
  app.get(/^(?!\/api\/|\/socket\.io\/|\/__qa__\/).*/, (_req, res) => {
    res.sendFile(path.join(DIST_DIR, "index.html"));
  });

  const bindSocketHandlers = (io) => {
    io.on("connection", (socket) => {
    const userUuid = String(socket.handshake.auth?.userUuid || socket.handshake.query?.userUuid || "").trim();
    if (userUuid) {
      const list = state.socketsByUserUuid.get(userUuid) || [];
      list.push(socket);
      state.socketsByUserUuid.set(userUuid, list);
      state.socketConnectRevisionByUserUuid.set(
        userUuid,
        (state.socketConnectRevisionByUserUuid.get(userUuid) || 0) + 1,
      );
    }
    socket.on("disconnect", () => {
      if (!userUuid) return;
      const list = (state.socketsByUserUuid.get(userUuid) || []).filter((s) => s.id !== socket.id);
      if (list.length > 0) state.socketsByUserUuid.set(userUuid, list);
      else state.socketsByUserUuid.delete(userUuid);
    });
    socket.on("typing:start", () => {});
    socket.on("typing:stop", () => {});
    socket.on("call:invite", () => {});
    socket.on("call:accept", () => {});
    socket.on("call:decline", (payload) => {
      const callId = String(payload?.callId || "").trim();
      if (!callId) return;
      socket.emit("call:declined", { callId });
    });
    socket.on("call:end", (payload) => {
      const callId = String(payload?.callId || "").trim();
      if (!callId) return;
      socket.emit("call:ended", { callId });
    });
    socket.on("call:signal", () => {});
    });
  };

  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    path: "/socket.io",
    cors: { origin: true, credentials: true },
  });
  bindSocketHandlers(io);

  let mirrorServer = null;
  let mirrorIo = null;
  if (SOCKET_MIRROR_PORT !== PORT) {
    mirrorServer = http.createServer((_req, res) => {
      res.statusCode = 404;
      res.end();
    });
    mirrorIo = new SocketIOServer(mirrorServer, {
      path: "/socket.io",
      cors: { origin: true, credentials: true },
    });
    bindSocketHandlers(mirrorIo);
  }

  return {
    start: () =>
      new Promise((resolve, reject) => {
        let pending = 1 + (mirrorServer ? 1 : 0);
        let failed = false;
        const done = (err) => {
          if (failed) return;
          if (err) {
            failed = true;
            reject(err);
            return;
          }
          pending -= 1;
          if (pending === 0) resolve();
        };

        server.once("error", done);
        server.listen(PORT, HOST, () => done());

        if (mirrorServer) {
          mirrorServer.once("error", done);
          mirrorServer.listen(SOCKET_MIRROR_PORT, HOST, () => done());
        }
      }),
    stop: () =>
      new Promise((resolve) => {
        const closers = [];
        if (mirrorIo && mirrorServer) {
          closers.push(
            new Promise((r) => mirrorIo.close(() => mirrorServer.close(() => r()))),
          );
        }
        closers.push(new Promise((r) => io.close(() => server.close(() => r()))));
        Promise.allSettled(closers).then(() => resolve());
      }),
  };
}

async function waitForServer() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const r = await fetch(`${BASE_URL}/__qa__/ping`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("QA server failed to start");
}

function sessionSeedScript() {
  return (input) => {
    localStorage.setItem("chatSession", JSON.stringify(input));
    localStorage.setItem("currentUser", JSON.stringify(input.user));
    localStorage.setItem("authToken", input.token);
    localStorage.setItem("chatUsernames", JSON.stringify({ [input.user.uuid]: input.user.username }));
  };
}

function browserStubScript() {
  return () => {
    try {
      if (!("AudioContext" in window)) {
        class FakeAudioContext {
          constructor() { this.state = "running"; this.currentTime = 0; this.destination = {}; }
          createOscillator() { return { type: "sine", frequency: { value: 0 }, connect() {}, start() {}, stop() {} }; }
          createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
          resume() { return Promise.resolve(); }
          close() { return Promise.resolve(); }
        }
        window.AudioContext = FakeAudioContext;
      }
      if (!navigator.mediaDevices) navigator.mediaDevices = {};
      if (!navigator.mediaDevices.getUserMedia) {
        navigator.mediaDevices.getUserMedia = async () => {
          throw new Error("QA getUserMedia blocked");
        };
      }
      if (!("serviceWorker" in navigator)) {
        const sw = {
          addEventListener() {},
          removeEventListener() {},
          register: async () => ({
            pushManager: {
              getSubscription: async () => null,
              subscribe: async () => ({ toJSON: () => ({ endpoint: "https://example.com/sub" }) }),
            },
          }),
        };
        Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: sw });
      }
      if (!("Notification" in window)) {
        class FakeNotification {
          static permission = "denied";
          static async requestPermission() { return "denied"; }
          constructor() {}
        }
        window.Notification = FakeNotification;
      }
    } catch {}
  };
}

async function attachExternalApiMocks(page) {
  await page.route("**/OTP_API/generate_otp.php", async (route) => {
    const body = route.request().postDataJSON?.() || {};
    const email = String(body.email || "").trim().toLowerCase();
    const code = "1234";
    state.otpCodeByEmail.set(email, code);
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, otp: code }) });
  });
  await page.route("**/Mail_API/send_otp.php", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, message: "Code sent successfully" }) });
  });
  await page.route("**/OTP_API/verify_otp.php", async (route) => {
    const body = route.request().postDataJSON?.() || {};
    const email = String(body.email || "").trim().toLowerCase();
    const otp = String(body.otp || "").trim();
    const valid = state.otpCodeByEmail.get(email) === otp;
    await route.fulfill({
      status: valid ? 200 : 400,
      contentType: "application/json",
      body: JSON.stringify(valid ? { success: true, message: "OTP verified successfully" } : { success: false, message: "Invalid OTP" }),
    });
  });
  await page.route("**/api/v1/users/users.php", async (route) => {
    const body = route.request().postDataJSON?.() || {};
    const action = String(body.action || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const firstName = String(body.first_name || "").trim() || "New";
    const lastName = String(body.last_name || "").trim() || "User";
    const password = String(body.password || "");
    if (action === "register") {
      const uuid = `77777777-7777-4777-8777-${String(Date.now()).slice(-12).padStart(12, "0")}`;
      const user = { uuid, first_name: firstName, last_name: lastName, email, profile_picture_url: null };
      state.authUsersByEmail.set(email, { ...user, password });
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, user }) });
      return;
    }
    if (action === "login") {
      const user = state.authUsersByEmail.get(email) || { uuid: ME_UUID, first_name: state.currentUser.first_name, last_name: state.currentUser.last_name, email, profile_picture_url: state.currentUser.profile_picture_url };
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, token: "qa-token", user }) });
      return;
    }
    await route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ success: false, message: "Unsupported action" }) });
  });
}

async function newContext(browser, options = {}) {
  const contextOptions = options.device ? { ...options.device } : { viewport: options.viewport || { width: 390, height: 844 } };
  if (options.reducedMotion) {
    contextOptions.reducedMotion = "reduce";
  }
  const context = await browser.newContext(contextOptions);
  await context.addInitScript(browserStubScript());
  if (options.session !== false) {
    const session = { token: "qa-token", user: clone(state.currentUser) };
    await context.addInitScript(sessionSeedScript(), session);
  }
  return context;
}

async function preparePage(page) {
  await attachExternalApiMocks(page);
  const consoleErrors = [];
  page.on("console", (msg) => {
    const type = msg.type();
    const text = msg.text();
    if ((type === "error" || type === "warning") && !/React Router Future Flag Warning|Download the React DevTools/i.test(text)) {
      consoleErrors.push({ type, text });
    }
  });
  page.on("pageerror", (err) => {
    consoleErrors.push({ type: "pageerror", text: String(err) });
  });
  return { consoleErrors };
}

async function gotoChat(page, routeId) {
  await page.goto(`${BASE_URL}/chat/${routeId}`, { waitUntil: "networkidle" });
  try {
    await page.getByRole("textbox").first().waitFor({ state: "visible", timeout: 15000 });
    await page.evaluate(() => {
      const banners = Array.from(document.querySelectorAll("div.fixed"));
      for (const el of banners) {
        const text = (el.textContent || "").toLowerCase();
        if (text.includes("realtime chat updates may be delayed") || text.includes("reconnecting to realtime") || text.includes("connecting to realtime")) {
          el.style.display = "none";
        }
      }
    });
  } catch (error) {
    const debug = {
      url: page.url(),
      title: await page.title().catch(() => ""),
      bodyText: await page.locator("body").innerText().catch(() => ""),
    };
    throw new Error(`gotoChat failed for ${routeId}: ${JSON.stringify(debug).slice(0, 1200)}\n${String(error)}`);
  }
}

async function ensureNoHorizontalOverflow(page, label) {
  const overflow = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    body: (document.body?.scrollWidth || 0) - (document.body?.clientWidth || 0),
  }));
  expect(overflow.doc <= 2 && overflow.body <= 2, `${label}: horizontal overflow detected ${JSON.stringify(overflow)}`);
}

async function saveShot(page, name) {
  const file = path.join(ARTIFACT_DIR, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  return file;
}

async function runAxeColorContrast(page, label, axeSource) {
  await page.addScriptTag({ content: axeSource });
  const results = await page.evaluate(async () => {
    const axe = window.axe;
    return axe.run(document, { runOnly: { type: "rule", values: ["color-contrast"] } });
  });
  const serious = (results.violations || []).filter((v) => ["serious", "critical"].includes(v.impact || ""));
  expect(serious.length === 0, `${label}: color contrast violations: ${serious.map((v) => v.id).join(", ")}`);
}

async function postJson(url, body) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });
  if (!r.ok) throw new Error(`POST ${url} failed: ${r.status}`);
  return r.json();
}

async function step(name, fn) {
  const started = Date.now();
  try {
    const details = await fn();
    RESULTS.push({ name, status: "passed", ms: Date.now() - started, ...(details ? { details } : {}) });
    console.log(`PASS: ${name}`);
  } catch (error) {
    RESULTS.push({ name, status: "failed", ms: Date.now() - started, error: String(error?.stack || error) });
    console.error(`FAIL: ${name}\n${error?.stack || error}`);
    throw error;
  }
}

async function waitForSocketUser(userUuid, timeoutMs = 5000, minCount = 1) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const list = state.socketsByUserUuid.get(userUuid) || [];
    if (list.length >= minCount) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Socket client did not connect for user ${userUuid} (minCount=${minCount})`);
}

async function waitForSocketUserRevision(userUuid, minRevision, timeoutMs = 5000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const revision = state.socketConnectRevisionByUserUuid.get(userUuid) || 0;
    if (revision >= minRevision) return revision;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Socket client did not reconnect for user ${userUuid} (minRevision=${minRevision})`);
}

async function runViewportChecks(chromiumBrowser) {
  const sizes = [
    { width: 360, height: 640, key: "360x640" },
    { width: 375, height: 812, key: "375x812" },
    { width: 390, height: 844, key: "390x844" },
    { width: 414, height: 896, key: "414x896" },
  ];
  for (const size of sizes) {
    await step(`##5 chat UI viewport ${size.key}`, async () => {
      const context = await newContext(chromiumBrowser, {
        viewport: { width: size.width, height: size.height },
      });
      const page = await context.newPage();
      const meta = await preparePage(page);
      await gotoChat(page, ADAM_UUID);
      await page.getByRole("textbox").first().waitFor();
      await page.getByRole("button", { name: "Open contacts" }).waitFor();
      await ensureNoHorizontalOverflow(page, size.key);
      const textarea = page.getByRole("textbox").first();
      const box = await textarea.boundingBox();
      expect(Boolean(box) && box.height > 20, `${size.key}: composer textarea not visible`);
      const shot = await saveShot(page, `chat-${size.key}`);
      const severeConsole = meta.consoleErrors.filter(
        (e) => !/favicon|ERR_CONNECTION_REFUSED|does not have a MIME type/i.test(e.text),
      );
      expect(severeConsole.length === 0, `${size.key}: console errors ${severeConsole.map((e) => e.text).join(" | ")}`);
      await context.close();
      return { screenshot: shot };
    });
  }
}

async function runKeyboardChecks(chromiumBrowser, webkitBrowser) {
  await step("##5 keyboard composer focus on Android (Pixel 7 emulation)", async () => {
    const context = await newContext(chromiumBrowser, { device: devices["Pixel 7"] });
    const page = await context.newPage();
    await preparePage(page);
    await gotoChat(page, ADAM_UUID);
    const textarea = page.getByRole("textbox").first();
    await textarea.click();
    await textarea.fill("Testing mobile composer keyboard behavior");
    const box = await textarea.boundingBox();
    const vp = page.viewportSize();
    expect(Boolean(box), "Android composer box missing");
    expect(box.y + box.height <= vp.height + 2, `Android composer not visible in viewport (${box.y + box.height} > ${vp.height})`);
    await saveShot(page, "keyboard-android-pixel7");
    await context.close();
  });

  await step("##5 keyboard composer focus on iPhone (WebKit emulation)", async () => {
    const context = await newContext(webkitBrowser, { device: devices["iPhone 14"] });
    const page = await context.newPage();
    await preparePage(page);
    await gotoChat(page, ADAM_UUID);
    const textarea = page.getByRole("textbox").first();
    await textarea.click();
    await textarea.fill("Testing iPhone composer focus");
    const box = await textarea.boundingBox();
    const vp = page.viewportSize();
    expect(Boolean(box), "iPhone composer box missing");
    expect(box.y + box.height <= vp.height + 2, `iPhone composer not visible in viewport (${box.y + box.height} > ${vp.height})`);
    await saveShot(page, "keyboard-iphone14-webkit");
    await context.close();
  });
}

async function runAiLongResponseCheck(chromiumBrowser) {
  await step("##5 long AI responses (code blocks + web cards + long paragraphs) on mobile", async () => {
    const context = await newContext(chromiumBrowser, { viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await preparePage(page);
    await gotoChat(page, AI_UUID);
    await page.getByText("Web searched").first().waitFor();
    await page.getByText(/Web results/i).first().waitFor();
    await page.getByText(/Copy/i).first().waitFor();
    await ensureNoHorizontalOverflow(page, "AI long response mobile");
    const shot = await saveShot(page, "ai-long-mobile");
    await context.close();
    return { screenshot: shot };
  });
}

async function runDialogsOtpProfileChecks(chromiumBrowser) {
  await step("##5 dialogs/dropdowns/OTP/profile forms on mobile", async () => {
    const context = await newContext(chromiumBrowser, { viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await preparePage(page);

    await page.goto(`${BASE_URL}/chat/profile`, { waitUntil: "networkidle" });
    await page.getByText("Bio").first().waitFor();
    await page.getByText("Links & Socials").first().waitFor();
    await page.getByRole("button", { name: /Save Public Profile/i }).waitFor();
    await saveShot(page, "profile-form-mobile");

    await gotoChat(page, ADAM_UUID);
    await page.getByRole("button", { name: "More chat actions" }).click();
    await page.getByRole("menuitem", { name: /View Profile/i }).waitFor();
    await page.getByRole("menuitem", { name: /View Profile/i }).click();
    await page.getByRole("button", { name: /Back to chat/i }).waitFor();
    await page.getByRole("button", { name: /Back to chat/i }).click();
    await page.getByRole("textbox").first().waitFor();

    await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Sign Up" }).click();
    await page.getByPlaceholder("First name").fill("Test");
    await page.getByPlaceholder("Last name").fill("Mobile");
    await page.getByPlaceholder("Email address").fill("mobile.qa@example.com");
    await page.getByPlaceholder("Create a password").fill("Password123!");
    await page.getByRole("button", { name: /Send Verification Code/i }).click();
    await page.getByText(/Verification code sent/i).first().waitFor({ timeout: 15000 });
    await page.getByText(/OTP expires within 15 minutes/i).waitFor();
    const otpInputs = page.locator('input[inputmode="numeric"]');
    expect((await otpInputs.count()) === 4, "OTP 4-digit inputs not rendered");
    await otpInputs.nth(0).fill("1");
    await otpInputs.nth(1).fill("2");
    await otpInputs.nth(2).fill("3");
    await otpInputs.nth(3).fill("4");
    await saveShot(page, "otp-screen-mobile");
    await context.close();
  });
}

async function runDialogsDropdownSpecificChecks(chromiumBrowser) {
  await step("##5 mobile dialogs/dropdowns additional checks (search/media panels)", async () => {
    const context = await newContext(chromiumBrowser, { viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await preparePage(page);
    await gotoChat(page, ADAM_UUID);

    await page.getByRole("button", { name: "More chat actions" }).click();
    await page.getByRole("menuitem", { name: /Search messages/i }).click();
    await page.getByPlaceholder("Search inside this chat...").waitFor();
    await page.getByPlaceholder("Search inside this chat...").fill("mobile");
    await page.waitForTimeout(300);

    await page.getByRole("button", { name: "More chat actions" }).click();
    await page.getByRole("menuitem", { name: /Media gallery/i }).click();
    await page.getByText(/Media gallery/i).first().waitFor();
    await saveShot(page, "search-and-media-panels-mobile");
    await context.close();
  });
}

async function runGroupCreateDialogCheck(chromiumBrowser) {
  await step("##5 group create dialog on mobile", async () => {
    const context = await newContext(chromiumBrowser, { viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await preparePage(page);
    await gotoChat(page, ADAM_UUID);
    await page.getByRole("button", { name: "Open contacts" }).click();
    const sheet = page.locator('[role="dialog"]').last();
    await sheet.getByPlaceholder("Search contacts...").waitFor();

    await sheet.locator("button:has(svg.lucide-plus)").first().click();
    await page.getByRole("menuitem", { name: /Create Group/i }).click();
    await page.getByRole("heading", { name: "Create Group" }).waitFor();
    await page.getByPlaceholder("e.g. Weekend Team").fill("QA Mobile Group");
    await page.getByRole("button", { name: /Dog|Adam Cruse/i }).click();
    await page.getByRole("button", { name: /Sara Khan/i }).click();
    await page.getByRole("button", { name: /^Create Group$/i }).last().click();
    await page.getByText("QA Mobile Group").first().waitFor({ timeout: 10000 });
    await saveShot(page, "group-create-mobile");
    await context.close();
  });
}

async function runImageAndCallOverlayCheck(chromiumBrowser) {
  await step("##5 image viewer and call overlays on mobile", async () => {
    const baselineSocketRevision = state.socketConnectRevisionByUserUuid.get(ME_UUID) || 0;
    const context = await newContext(chromiumBrowser, { viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await preparePage(page);
    await gotoChat(page, ADAM_UUID);

    await page.locator('img[alt="Shared"]').first().click();
    await page.locator("button:has(svg.lucide-x)").first().waitFor();
    await page.locator("button:has(svg.lucide-download)").first().waitFor();
    await saveShot(page, "image-viewer-mobile");
    await page.locator("button:has(svg.lucide-x)").first().click();

    await waitForSocketUserRevision(ME_UUID, baselineSocketRevision + 1, 8000);
    await waitForSocketUser(ME_UUID, 2000, 1);
    await postJson(`${BASE_URL}/__qa__/emit/incoming-call`, {
      toUserUuid: ME_UUID,
      fromUserUuid: ADAM_UUID,
      mode: "audio",
    });
    await page.getByText(/Incoming call/i).first().waitFor({ timeout: 10000 });
    await page.getByRole("button", { name: /Decline/i }).first().waitFor();
    await saveShot(page, "call-overlay-mobile");
    await page.getByRole("button", { name: /Decline/i }).first().click();
    await context.close();
  });
}

async function runTouchTargetCheck(chromiumBrowser) {
  await step("##5 touch target sizes and spacing (buttons, menus, inputs)", async () => {
    const context = await newContext(chromiumBrowser, { viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await preparePage(page);
    await gotoChat(page, ADAM_UUID);

    const targets = [
      { name: "openContacts", locator: page.getByRole("button", { name: "Open contacts" }), minW: 44, minH: 44 },
      { name: "voiceCall", locator: page.getByRole("button", { name: "Start voice call" }), minW: 44, minH: 44 },
      { name: "moreActions", locator: page.getByRole("button", { name: "More chat actions" }), minW: 44, minH: 44 },
      { name: "composerSend", locator: page.locator("button:has(svg.lucide-thumbs-up), button:has(svg.lucide-send)").first(), minW: 44, minH: 44 },
      { name: "composerInput", locator: page.getByRole("textbox").first(), minW: 140, minH: 24 },
    ];

    const measured = [];
    for (const item of targets) {
      await item.locator.waitFor();
      const box = await item.locator.boundingBox();
      expect(Boolean(box), `${item.name} missing`);
      expect(box.width >= item.minW - 0.5, `${item.name} width too small (${box.width})`);
      expect(box.height >= item.minH - 0.5, `${item.name} height too small (${box.height})`);
      measured.push({ name: item.name, width: Math.round(box.width), height: Math.round(box.height) });
    }

    await page.getByRole("button", { name: "More chat actions" }).click();
    const menuItems = page.getByRole("menuitem");
    await menuItems.first().waitFor();
    const menuHeights = [];
    const count = Math.min(await menuItems.count(), 5);
    for (let i = 0; i < count; i += 1) {
      const box = await menuItems.nth(i).boundingBox();
      if (!box) continue;
      expect(box.height >= 40 - 0.5, `menuitem ${i} height too small (${box.height})`);
      menuHeights.push(Math.round(box.height));
    }

    await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Sign Up" }).click();
    await page.getByPlaceholder("Email address").waitFor();
    const emailBox = await page.getByPlaceholder("Email address").boundingBox();
    expect(Boolean(emailBox) && emailBox.height >= 44 - 0.5, `login email input too small (${emailBox?.height})`);

    await context.close();
    return { measured, menuHeights };
  });
}

async function runSafeAreaCheck(webkitBrowser) {
  await step("##5 safe-area padding (notch devices) behavior", async () => {
    const context = await newContext(webkitBrowser, { device: devices["iPhone 14"] });
    const page = await context.newPage();
    await preparePage(page);
    await gotoChat(page, ADAM_UUID);
    await gotoChat(page, `${ADAM_UUID}?incomingCallId=qa-safe-area-call&fromUserUuid=${ADAM_UUID}&mode=video`);

    const beforePadding = await page.evaluate(() =>
      getComputedStyle(document.querySelector(".safe-top")).paddingTop,
    );
    await page.evaluate(() => {
      const root = document.documentElement;
      root.style.setProperty("--safe-area-top", "24px");
      root.style.setProperty("--safe-area-bottom", "20px");
      root.style.setProperty("--safe-area-left", "8px");
      root.style.setProperty("--safe-area-right", "8px");
    });
    const afterPadding = await page.evaluate(() =>
      getComputedStyle(document.querySelector(".safe-top")).paddingTop,
    );
    const beforePx = Number.parseFloat(beforePadding);
    const afterPx = Number.parseFloat(afterPadding);
    expect(afterPx >= beforePx + 20, `safe-top padding did not increase enough (${beforePadding} -> ${afterPadding})`);

    const callOverlay = page.locator("div.fixed", { hasText: /Incoming call/i }).first();
    await callOverlay.waitFor({ timeout: 10000 });
    const overlayTop1 = await callOverlay.evaluate((el) => el.getBoundingClientRect().top ?? -1);
    await page.evaluate(() => document.documentElement.style.setProperty("--safe-area-top", "40px"));
    await page.waitForTimeout(100);
    const overlayTop2 = await callOverlay.evaluate((el) => el.getBoundingClientRect().top ?? -1);
    expect(overlayTop2 >= overlayTop1 + 10, `incoming call overlay top did not react to safe area var (${overlayTop1} -> ${overlayTop2})`);
    await saveShot(page, "safe-area-notch-mobile");
    await context.close();
    return { beforePadding, afterPadding, overlayTop1, overlayTop2 };
  });
}

async function runLowEndAnimationCheck(chromiumBrowser) {
  await step("##5 animation smoothness low-end simulation", async () => {
    const context = await newContext(chromiumBrowser, { viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const client = await context.newCDPSession(page);
    await client.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await preparePage(page);
    await gotoChat(page, ADAM_UUID);

    const rafCount = await page.evaluate(async () => new Promise((resolve) => {
      let frames = 0;
      const started = performance.now();
      const tick = () => {
        frames += 1;
        if (performance.now() - started >= 1000) {
          resolve(frames);
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }));
    expect(Number(rafCount) >= 15, `RAF count too low under 4x throttle: ${rafCount}`);

    const t0 = Date.now();
    await page.getByRole("button", { name: "Open contacts" }).click();
    const contactsSheet = page.locator('[role="dialog"]').last();
    await contactsSheet.getByPlaceholder("Search contacts...").waitFor({ timeout: 3000 });
    const openSheetMs = Date.now() - t0;
    expect(openSheetMs < 2500, `contacts sheet interaction too slow under throttle (${openSheetMs}ms)`);
    await page.keyboard.press("Escape").catch(() => {});
    await contactsSheet.waitFor({ state: "hidden", timeout: 3000 }).catch(async () => {
      await page.getByRole("button", { name: "Open contacts" }).click().catch(() => {});
      await contactsSheet.waitFor({ state: "hidden", timeout: 3000 });
    });

    await page.locator('img[alt="Shared"]').first().click();
    await page.locator("button:has(svg.lucide-x)").first().waitFor({ timeout: 3000 });
    await page.locator("button:has(svg.lucide-x)").first().click();
    await client.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    await context.close();
    return { rafCount, openSheetMs };
  });
}

async function runReducedMotionCheck(chromiumBrowser) {
  await step("##5 reduced motion support", async () => {
    const context = await newContext(chromiumBrowser, { viewport: { width: 390, height: 844 }, reducedMotion: true });
    const page = await context.newPage();
    await preparePage(page);
    await gotoChat(page, ADAM_UUID);
    await gotoChat(page, `${ADAM_UUID}?incomingCallId=qa-reduced-motion-call&fromUserUuid=${ADAM_UUID}&mode=audio`);
    await page.getByRole("button", { name: /Decline/i }).first().waitFor({ timeout: 10000 });
    const animationInfo = await page.evaluate(() => {
      const el = document.querySelector(".animate-slide-up");
      if (!el) return null;
      const s = getComputedStyle(el);
      return {
        animationDuration: s.animationDuration,
        transitionDuration: s.transitionDuration,
        scrollBehavior: getComputedStyle(document.documentElement).scrollBehavior,
      };
    });
    expect(Boolean(animationInfo), "No animated element found for reduced motion check");
    const dur = String(animationInfo.animationDuration || "");
    const durValue = Number.parseFloat(dur);
    const durIsNearZero =
      dur === "0s" ||
      dur.includes("0.01ms") ||
      dur.includes("0ms") ||
      (Number.isFinite(durValue) && ((dur.endsWith("ms") && durValue <= 0.05) || (dur.endsWith("s") && durValue <= 0.001)));
    expect(durIsNearZero, `Unexpected reduced-motion animation duration: ${dur}`);

    await page.locator('img[alt="Shared"]').first().click();
    await page.locator("button:has(svg.lucide-x)").first().waitFor();
    const thumbStripBehavior = await page.evaluate(() => {
      const strip = document.querySelector("[style*='scroll-behavior']");
      return strip ? getComputedStyle(strip).scrollBehavior : null;
    });
    expect(thumbStripBehavior === null || thumbStripBehavior === "auto", `ImageViewer thumbnail strip should use auto scroll in reduced motion (got ${thumbStripBehavior})`);
    await context.close();
    return { animationInfo, thumbStripBehavior };
  });
}

async function runContrastChecks(chromiumBrowser, axeSource) {
  await step("##5 color contrast/readability across app panels", async () => {
    const context = await newContext(chromiumBrowser, { viewport: { width: 390, height: 844 } });

    let page = await context.newPage();
    await preparePage(page);
    await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
    await runAxeColorContrast(page, "login mobile", axeSource);

    page = await context.newPage();
    await preparePage(page);
    await gotoChat(page, ADAM_UUID);
    await runAxeColorContrast(page, "chat mobile direct", axeSource);

    page = await context.newPage();
    await preparePage(page);
    await gotoChat(page, AI_UUID);
    await runAxeColorContrast(page, "chat mobile ai", axeSource);

    await context.close();
  });
}

async function runDesktopChecks(chromiumBrowser, axeSource) {
  await step("##6 desktop login and auth layout", async () => {
    const context = await newContext(chromiumBrowser, { viewport: { width: 1440, height: 900 }, session: false });
    const page = await context.newPage();
    await preparePage(page);
    await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
    await page.getByText(/Secure Auth/i).first().waitFor({ timeout: 10000 });
    await page.getByRole("button", { name: /^Login$/i }).first().waitFor({ timeout: 10000 });
    await page.getByRole("button", { name: /^Sign Up$/i }).first().waitFor({ timeout: 10000 });
    await saveShot(page, "desktop-login");
    await runAxeColorContrast(page, "login desktop", axeSource);
    await context.close();
  });

  await step("##6 desktop direct chat flow", async () => {
    const context = await newContext(chromiumBrowser, { viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await preparePage(page);
    await gotoChat(page, ADAM_UUID);

    await page.getByRole("textbox").first().waitFor({ timeout: 10000 });
    await page.getByText(/This last one should show as unread preview in contacts/i).first().waitFor({ timeout: 10000 });

    await page.getByRole("button", { name: "More chat actions" }).click();
    await page.getByRole("menuitem", { name: /Search messages|Hide search/i }).waitFor({ timeout: 10000 });
    await page.keyboard.press("Escape").catch(() => {});

    await saveShot(page, "desktop-chat");
    await runAxeColorContrast(page, "chat desktop direct", axeSource);
    await context.close();
  });

  await step("##6 desktop AI and profile panel flow", async () => {
    const context = await newContext(chromiumBrowser, { viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await preparePage(page);
    await gotoChat(page, AI_UUID);

    await page.locator(".ai-markdown pre").first().waitFor({ timeout: 10000 });
    await page.getByText(/Web results/i).first().waitFor({ timeout: 10000 });
    await saveShot(page, "desktop-ai");

    await gotoChat(page, ADAM_UUID);
    await page.getByRole("button", { name: "More chat actions" }).click();
    await page.getByRole("menuitem", { name: /View Profile/i }).click();
    await page.getByRole("button", { name: /Back to chat/i }).waitFor({ timeout: 10000 });
    await page.getByRole("button", { name: /Back to chat/i }).click();
    await page.getByRole("textbox").first().waitFor({ timeout: 10000 });

    await runAxeColorContrast(page, "chat desktop ai-profile-flow", axeSource);
    await context.close();
  });
}

async function updateChecklist() {
  const romaningPath = path.join(ROOT_DIR, "romaning.md");
  let text = await fsp.readFile(romaningPath, "utf8");
  const items = [
    "Test chat UI on 360x640",
    "Test chat UI on 375x812",
    "Test chat UI on 390x844",
    "Test chat UI on 414x896",
    "Verify keyboard open behavior in composer (Android + iPhone)",
    "Test long AI responses (code blocks, web cards, long paragraphs)",
    "Test dialogs/dropdowns/OTP/profile forms on mobile",
    "Test group create dialog on mobile",
    "Test image viewer and call overlays on mobile",
    "Verify touch target sizes and spacing (buttons, menus, inputs)",
    "Check safe-area padding (notch devices)",
    "Check animation smoothness on low-end devices",
    "Add/verify reduced motion support (`prefers-reduced-motion`)",
    "Check color contrast/readability across app panels",
  ];
  for (const item of items) {
    text = text.replace(`- [ ] ${item}`, `- [x] ${item}`);
  }
  const marker = "## 6. Final Launch Checklist";
  if (!text.includes("Mobile QA automated report + screenshots generated")) {
    text = text.replace(marker, `- [x] Mobile QA automated report + screenshots generated (\`frontend/qa-artifacts/mobile\`)\n\n${marker}`);
  }
  await fsp.writeFile(romaningPath, text, "utf8");
}

async function main() {
  await fsp.mkdir(ARTIFACT_DIR, { recursive: true });
  if (!fs.existsSync(path.join(DIST_DIR, "index.html"))) {
    throw new Error("frontend/dist/index.html not found. Run `npm run build --prefix frontend` first.");
  }
  const axeSource = await fsp.readFile(AXE_PATH, "utf8");

  const qaServer = createQaServer();
  await qaServer.start();
  await waitForServer();

  let chromiumBrowser;
  let webkitBrowser;
  try {
    chromiumBrowser = await chromium.launch({ headless: true });
    webkitBrowser = await webkit.launch({ headless: true });

    await runViewportChecks(chromiumBrowser);
    await runKeyboardChecks(chromiumBrowser, webkitBrowser);
    await runAiLongResponseCheck(chromiumBrowser);
    await runDialogsOtpProfileChecks(chromiumBrowser);
    await runDialogsDropdownSpecificChecks(chromiumBrowser);
    await runGroupCreateDialogCheck(chromiumBrowser);
    await runImageAndCallOverlayCheck(chromiumBrowser);
    await runTouchTargetCheck(chromiumBrowser);
    await runSafeAreaCheck(webkitBrowser);
    await runLowEndAnimationCheck(chromiumBrowser);
    await runReducedMotionCheck(chromiumBrowser);
    await runContrastChecks(chromiumBrowser, axeSource);
    if (INCLUDE_DESKTOP) {
      await runDesktopChecks(chromiumBrowser, axeSource);
    }

    await updateChecklist();

    const report = {
      generated_at: new Date().toISOString(),
      duration_ms: Date.now() - startTime,
      base_url: BASE_URL,
      artifact_dir: path.relative(ROOT_DIR, ARTIFACT_DIR).replace(/\\/g, "/"),
      summary: {
        passed: RESULTS.filter((r) => r.status === "passed").length,
        failed: RESULTS.filter((r) => r.status === "failed").length,
      },
      results: RESULTS,
    };
    await fsp.writeFile(REPORT_PATH, JSON.stringify(report, null, 2), "utf8");
    console.log(`${INCLUDE_DESKTOP ? "Final E2E" : "Mobile QA"} report written to ${REPORT_PATH}`);
  } finally {
    await Promise.allSettled([
      chromiumBrowser?.close(),
      webkitBrowser?.close(),
    ]);
    await qaServer.stop();
  }
}

main().catch(async (error) => {
  try {
    await fsp.mkdir(ARTIFACT_DIR, { recursive: true });
    await fsp.writeFile(
      REPORT_PATH,
      JSON.stringify(
        {
          generated_at: new Date().toISOString(),
          failed: true,
          error: String(error?.stack || error),
          results: RESULTS,
        },
        null,
        2,
      ),
      "utf8",
    );
  } catch {}
  console.error(error);
  process.exitCode = 1;
});
