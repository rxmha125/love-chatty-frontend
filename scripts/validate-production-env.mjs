import fs from "fs";
import path from "path";

const args = process.argv.slice(2);
const getArg = (name, fallback = "") => {
  const prefix = `${name}=`;
  const found = args.find((arg) => arg.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallback;
};
const hasFlag = (flag) => args.includes(flag);

const fileArg = String(getArg("--file", ".env.production")).trim() || ".env.production";
const targetPath = path.resolve(process.cwd(), fileArg);
const allowPlaceholders = hasFlag("--allow-placeholders");

const report = {
  file: targetPath,
  ok: true,
  errors: [],
  warnings: [],
  info: {},
};

const fail = (message) => {
  report.ok = false;
  report.errors.push(message);
};
const warn = (message) => report.warnings.push(message);

const parseEnvFile = (raw) => {
  const env = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }
    const idx = line.indexOf("=");
    if (idx <= 0) {
      continue;
    }
    const key = line.slice(0, idx).trim();
    let value = line.slice(idx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
};

const isPlaceholder = (value) => {
  const normalized = String(value || "").trim();
  if (!normalized) {
    return true;
  }
  return [
    /your-[a-z0-9-]+/i,
    /your_[a-z0-9_]+/i,
    /example\.com/i,
    /^\.{3,}$/,
    /<.+>/,
  ].some((pattern) => pattern.test(normalized));
};

const mustBeUrl = (name, value, { requireHttps = true } = {}) => {
  try {
    const url = new URL(String(value || ""));
    if (requireHttps && url.protocol !== "https:") {
      fail(`${name} must use https in production`);
    }
    return url;
  } catch {
    fail(`${name} must be a valid URL`);
    return null;
  }
};

if (!fs.existsSync(targetPath)) {
  fail(`Env file not found: ${targetPath}`);
  console.log(JSON.stringify(report, null, 2));
  process.exit(1);
}

const env = parseEnvFile(fs.readFileSync(targetPath, "utf8"));

const requiredKeys = [
  "VITE_API_BASE_URL",
  "VITE_SOCKET_URL",
  "VITE_AUTH_API_URL",
  "VITE_OTP_GENERATE_API_URL",
  "VITE_OTP_SEND_API_URL",
  "VITE_OTP_VERIFY_API_URL",
  "VITE_CLIENT_ERROR_ENDPOINT",
  "VITE_ENABLE_CLIENT_ERROR_REPORTING",
];
for (const key of requiredKeys) {
  if (!(key in env)) {
    fail(`Missing required key: ${key}`);
  }
}

const apiUrl = mustBeUrl("VITE_API_BASE_URL", env.VITE_API_BASE_URL);
const socketUrl = mustBeUrl("VITE_SOCKET_URL", env.VITE_SOCKET_URL, { requireHttps: true });
mustBeUrl("VITE_AUTH_API_URL", env.VITE_AUTH_API_URL);
mustBeUrl("VITE_OTP_GENERATE_API_URL", env.VITE_OTP_GENERATE_API_URL);
mustBeUrl("VITE_OTP_SEND_API_URL", env.VITE_OTP_SEND_API_URL);
mustBeUrl("VITE_OTP_VERIFY_API_URL", env.VITE_OTP_VERIFY_API_URL);
const clientErrorUrl = mustBeUrl("VITE_CLIENT_ERROR_ENDPOINT", env.VITE_CLIENT_ERROR_ENDPOINT);

if (apiUrl && !apiUrl.pathname.endsWith("/api")) {
  warn("VITE_API_BASE_URL usually should end with '/api'");
}
if (socketUrl && /\/api\/?$/i.test(socketUrl.pathname)) {
  fail("VITE_SOCKET_URL should be the backend origin only (no /api)");
}
if (clientErrorUrl && !/\/api\/telemetry\/client-error$/i.test(clientErrorUrl.pathname)) {
  warn("VITE_CLIENT_ERROR_ENDPOINT usually should end with /api/telemetry/client-error");
}

const reportingFlag = String(env.VITE_ENABLE_CLIENT_ERROR_REPORTING || "").trim().toLowerCase();
if (!["true", "false"].includes(reportingFlag)) {
  fail("VITE_ENABLE_CLIENT_ERROR_REPORTING must be 'true' or 'false'");
}

if (!allowPlaceholders) {
  for (const [key, value] of Object.entries(env)) {
    if (isPlaceholder(value)) {
      fail(`Placeholder/empty value detected for ${key}`);
    }
  }
} else {
  for (const [key, value] of Object.entries(env)) {
    if (isPlaceholder(value)) {
      warn(`Placeholder/empty value detected for ${key} (allowed in template mode)`);
    }
  }
}

report.info = {
  api_base: env.VITE_API_BASE_URL || null,
  socket_url: env.VITE_SOCKET_URL || null,
  client_error_reporting: env.VITE_ENABLE_CLIENT_ERROR_REPORTING || null,
};

console.log(JSON.stringify(report, null, 2));
process.exit(report.ok ? 0 : 1);
