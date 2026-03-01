import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  Camera,
  ExternalLink,
  Globe,
  Link2,
  Mail,
  Save,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AppUser } from "@/lib/session";

interface ProfilePanelProps {
  profileUser: AppUser | null;
  isOwnProfile: boolean;
  isUploading?: boolean;
  isSaving?: boolean;
  onUploadProfileImage?: (file: File) => Promise<void>;
  onSaveProfileDetails?: (input: {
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
  }) => Promise<void>;
}

const EMPTY_SOCIAL_LINKS = {
  x: "",
  instagram: "",
  facebook: "",
  linkedin: "",
  github: "",
  youtube: "",
};

const SOCIAL_FIELDS: Array<{ key: keyof typeof EMPTY_SOCIAL_LINKS; label: string; placeholder: string }> = [
  { key: "x", label: "X / Twitter", placeholder: "https://x.com/username" },
  { key: "instagram", label: "Instagram", placeholder: "https://instagram.com/username" },
  { key: "facebook", label: "Facebook", placeholder: "https://facebook.com/username" },
  { key: "linkedin", label: "LinkedIn", placeholder: "https://linkedin.com/in/username" },
  { key: "github", label: "GitHub", placeholder: "https://github.com/username" },
  { key: "youtube", label: "YouTube", placeholder: "https://youtube.com/@channel" },
];

const normalizeUrl = (value?: string | null) => String(value || "").trim();

const ProfilePanel = ({
  profileUser,
  isOwnProfile,
  isUploading = false,
  isSaving = false,
  onUploadProfileImage,
  onSaveProfileDetails,
}: ProfilePanelProps) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [bio, setBio] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [socialLinks, setSocialLinks] = useState(EMPTY_SOCIAL_LINKS);

  const displayName = profileUser?.display_name || (isOwnProfile ? "Your Profile" : "Profile");
  const username = profileUser?.username || "user";
  const email = profileUser?.email || "";

  useEffect(() => {
    setBio(String(profileUser?.bio || ""));
    setWebsiteUrl(String(profileUser?.website_url || ""));
    setSocialLinks({
      ...EMPTY_SOCIAL_LINKS,
      ...(profileUser?.social_links || {}),
    });
  }, [profileUser]);

  const handleFileSelect = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !isOwnProfile || !onUploadProfileImage) {
      return;
    }
    await onUploadProfileImage(file);
    event.target.value = "";
  };

  const handleSave = async () => {
    if (!isOwnProfile || !onSaveProfileDetails) {
      return;
    }
    await onSaveProfileDetails({
      bio: bio.trim(),
      website_url: websiteUrl.trim(),
      social_links: Object.fromEntries(
        Object.entries(socialLinks).map(([key, value]) => [key, String(value || "").trim()]),
      ) as typeof EMPTY_SOCIAL_LINKS,
    });
  };

  const publicWebsite = normalizeUrl(profileUser?.website_url);
  const publicSocialLinks = {
    ...EMPTY_SOCIAL_LINKS,
    ...(profileUser?.social_links || {}),
  };
  const hasPublicLinks = Boolean(
    publicWebsite || Object.values(publicSocialLinks).some((value) => String(value || "").trim()),
  );
  const hasBio = Boolean(String(profileUser?.bio || "").trim());

  return (
    <div className="mx-auto w-full max-w-3xl p-1">
      <div className="rounded-3xl border border-white/10 bg-zinc-900/55 p-5 shadow-2xl backdrop-blur-xl md:p-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-center">
          <div className="relative mx-auto md:mx-0">
            {profileUser?.profile_picture_url ? (
              <img
                src={profileUser.profile_picture_url}
                alt={displayName}
                className="h-36 w-36 rounded-full border border-white/15 object-cover shadow-2xl md:h-40 md:w-40"
              />
            ) : (
              <div className="flex h-36 w-36 items-center justify-center rounded-full border border-white/15 bg-zinc-700 text-5xl font-semibold text-zinc-100 shadow-2xl md:h-40 md:w-40">
                {(displayName || "P")[0]}
              </div>
            )}

            {isOwnProfile && onUploadProfileImage && (
              <>
                <Button
                  type="button"
                  size="icon"
                  disabled={isUploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="absolute bottom-2 right-2 h-10 w-10 rounded-full border border-white/20 bg-black/70 text-zinc-100 shadow-xl hover:bg-black/85"
                  title="Change profile picture"
                >
                  <Camera className="h-4 w-4" />
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleFileSelect}
                />
              </>
            )}
          </div>

          <div className="min-w-0 flex-1 text-center md:text-left">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-400">
              {isOwnProfile ? "Your Profile" : "Contact Profile"}
            </p>
            <h2 className="mt-1 truncate text-3xl font-semibold text-zinc-100">{displayName}</h2>
            <p className="mt-1 text-sm text-zinc-300">@{username}</p>
            <p className="mt-3 text-xs text-zinc-400">
              {isOwnProfile
                ? isUploading
                  ? "Uploading image..."
                  : "Manage your public profile details shown to other users."
                : "Public profile details visible in this chat."}
            </p>
          </div>
        </div>

        <div className="mt-7 grid gap-3 md:grid-cols-2">
          <div className="rounded-2xl border border-white/10 bg-black/35 p-4 backdrop-blur-xl">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-zinc-400">
              <UserRound className="h-3.5 w-3.5" />
              Username
            </p>
            <p className="mt-2 text-sm font-medium text-zinc-100 break-all">@{username}</p>
          </div>

          {isOwnProfile && (
            <div className="rounded-2xl border border-white/10 bg-black/35 p-4 backdrop-blur-xl">
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-zinc-400">
                <Mail className="h-3.5 w-3.5" />
                Email
              </p>
              <p className="mt-2 break-all text-sm font-medium text-zinc-100">{email || "No email"}</p>
            </div>
          )}

          <div className={`rounded-2xl border border-white/10 bg-black/35 p-4 backdrop-blur-xl ${isOwnProfile ? "md:col-span-2" : "md:col-span-2"}`}>
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-zinc-400">
              <Globe className="h-3.5 w-3.5" />
              Bio
            </p>
            {isOwnProfile ? (
              <div className="mt-2 space-y-2">
                <Textarea
                  value={bio}
                  onChange={(event) => setBio(event.target.value)}
                  maxLength={500}
                  placeholder="Add a short bio..."
                  className="min-h-[96px] rounded-xl border-white/10 bg-zinc-900/90 text-zinc-100 placeholder:text-zinc-400 focus-visible:ring-1 focus-visible:ring-white/25"
                />
                <p className="text-right text-[11px] text-zinc-500">{bio.trim().length}/500</p>
              </div>
            ) : (
              <p className="mt-2 text-sm leading-6 text-zinc-100/90 whitespace-pre-wrap break-words">
                {hasBio ? String(profileUser?.bio || "") : "No bio added yet."}
              </p>
            )}
          </div>
        </div>

        <div className="mt-4 rounded-2xl border border-white/10 bg-black/35 p-4 backdrop-blur-xl">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-zinc-400">
            <Link2 className="h-3.5 w-3.5" />
            Links & Socials
          </p>

          {isOwnProfile ? (
            <div className="mt-3 space-y-3">
              <div className="space-y-2">
                <Label htmlFor="profile-website" className="text-xs font-medium text-zinc-300">Website</Label>
                <Input
                  id="profile-website"
                  value={websiteUrl}
                  onChange={(event) => setWebsiteUrl(event.target.value)}
                  placeholder="https://yourwebsite.com"
                  className="h-11 rounded-xl border-white/10 bg-zinc-900/95 text-zinc-100 shadow-2xl backdrop-blur-xl placeholder:text-zinc-400 focus-visible:ring-1 focus-visible:ring-white/25"
                />
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                {SOCIAL_FIELDS.map((field) => (
                  <div key={field.key} className="space-y-2">
                    <Label className="text-xs font-medium text-zinc-300">{field.label}</Label>
                    <Input
                      value={socialLinks[field.key]}
                      onChange={(event) =>
                        setSocialLinks((previous) => ({
                          ...previous,
                          [field.key]: event.target.value,
                        }))
                      }
                      placeholder={field.placeholder}
                      className="h-11 rounded-xl border-white/10 bg-zinc-900/95 text-zinc-100 shadow-2xl backdrop-blur-xl placeholder:text-zinc-400 focus-visible:ring-1 focus-visible:ring-white/25"
                    />
                  </div>
                ))}
              </div>

              {onSaveProfileDetails && (
                <div className="flex justify-end">
                  <Button
                    type="button"
                    onClick={() => {
                      void handleSave();
                    }}
                    disabled={isSaving}
                    className="h-10 rounded-xl border border-white/15 bg-white/10 px-4 text-zinc-100 hover:bg-white/15"
                  >
                    <Save className="mr-2 h-4 w-4" />
                    {isSaving ? "Saving..." : "Save Public Profile"}
                  </Button>
                </div>
              )}
            </div>
          ) : hasPublicLinks ? (
            <div className="mt-3 space-y-2">
              {publicWebsite && (
                <a
                  href={publicWebsite}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-zinc-900/70 px-3 py-2 text-sm text-zinc-100 transition-colors hover:bg-zinc-800/80"
                >
                  <span className="truncate pr-3">{publicWebsite}</span>
                  <ExternalLink className="h-4 w-4 text-zinc-400" />
                </a>
              )}
              <div className="grid gap-2 md:grid-cols-2">
                {SOCIAL_FIELDS.map((field) => {
                  const url = normalizeUrl(publicSocialLinks[field.key]);
                  if (!url) {
                    return null;
                  }
                  return (
                    <a
                      key={field.key}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between rounded-xl border border-white/10 bg-zinc-900/70 px-3 py-2 text-sm text-zinc-100 transition-colors hover:bg-zinc-800/80"
                    >
                      <span className="truncate pr-3">{field.label}</span>
                      <ExternalLink className="h-4 w-4 text-zinc-400" />
                    </a>
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="mt-3 text-sm text-zinc-400">No links added yet.</p>
          )}
        </div>
      </div>
    </div>
  );
};

export default ProfilePanel;