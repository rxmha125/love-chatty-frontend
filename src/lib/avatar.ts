export const PROFILE_PLACEHOLDER_SRC =
  "/placeholders/profile-default.svg";
export const PROFILE_PLACEHOLDER_FALLBACK_SRC =
  "https://api.iconify.design/mdi/account-circle-outline.svg?color=%23ffffff";

export const resolveAvatarSrc = (profilePictureUrl?: string | null) => {
  const normalized = typeof profilePictureUrl === "string" ? profilePictureUrl.trim() : "";
  return normalized || PROFILE_PLACEHOLDER_SRC || PROFILE_PLACEHOLDER_FALLBACK_SRC;
};
