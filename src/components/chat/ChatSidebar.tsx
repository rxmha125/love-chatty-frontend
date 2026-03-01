import { useState, useEffect } from "react";
import { Paintbrush2, Save, Trash2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { themes } from "@/config/themes";
import { settingsApi } from "@/lib/api";
import { AppUser, getStoredUsername } from "@/lib/session";

interface ChatSidebarProps {
  currentUser: AppUser | null;
  otherUser: AppUser | null;
  initialNickname: string;
  activeThemeId: string;
  onThemeChange: (themeId: string) => void;
  settingsPeerUuid?: string;
  onNicknameSaved: (nickname: string) => void;
  onClearAllChats: () => void;
  isClearingChats: boolean;
}

const ChatSidebar = ({
  currentUser,
  otherUser,
  initialNickname,
  activeThemeId,
  onThemeChange,
  settingsPeerUuid,
  onNicknameSaved,
  onClearAllChats,
  isClearingChats,
}: ChatSidebarProps) => {
  const [customNickname, setCustomNickname] = useState("");
  const { toast } = useToast();
  const myUsername =
    currentUser?.username || (currentUser?.uuid ? getStoredUsername(currentUser.uuid) : "") || "user";
  const contactUsername =
    otherUser?.username || (otherUser?.uuid ? getStoredUsername(otherUser.uuid) : "") || "user";

  useEffect(() => {
    setCustomNickname(initialNickname || "");
  }, [initialNickname]);

  const handleSave = async () => {
    const trimmedNickname = customNickname.trim();
    try {
      await settingsApi.save({
        theme: activeThemeId,
        custom_nickname: trimmedNickname,
      }, settingsPeerUuid);
      onNicknameSaved(trimmedNickname);
      toast({
        title: "Success",
        description: "Settings saved successfully",
      });
    } catch (error) {
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to save settings",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="h-full overflow-y-auto border-l border-border/60 bg-card/35 p-4 backdrop-blur-2xl">
      <div className="rounded-3xl border border-border/60 bg-card/60 p-4 shadow-2xl backdrop-blur-xl ring-1 ring-white/[0.02]">
        <h2 className="text-lg font-semibold text-foreground">Chat Details</h2>
        <p className="mt-1 text-xs text-muted-foreground">Theme, identity and quick controls.</p>
      </div>

      <div className="mt-4 space-y-4">
        <div className="rounded-3xl border border-border/60 bg-card/55 p-4 shadow-xl backdrop-blur-xl ring-1 ring-white/[0.02]">
          <Label className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            <Paintbrush2 className="h-3.5 w-3.5" />
            Theme
          </Label>
          <div className="grid grid-cols-2 gap-2.5">
            {themes.map((theme) => (
              <Button
                key={theme.id}
                type="button"
                variant="ghost"
                className={`h-14 rounded-2xl border transition-all duration-200 relative overflow-hidden px-2 ${
                  activeThemeId === theme.id
                    ? "border-primary/70 ring-2 ring-primary/40 bg-background/45"
                    : "border-border/60 bg-background/30 hover:bg-background/45"
                }`}
                onClick={() => onThemeChange(theme.id)}
              >
                <div className={`absolute inset-0 opacity-45 ${theme.background}`} />
                <span className="relative z-10 text-xs font-medium text-foreground">{theme.name}</span>
              </Button>
            ))}
          </div>
        </div>

        <div className="rounded-3xl border border-border/60 bg-card/55 p-4 shadow-xl backdrop-blur-xl ring-1 ring-white/[0.02]">
          <Label className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            <UserRound className="h-3.5 w-3.5" />
            Profiles
          </Label>

          <div className="space-y-2">
            <div className="rounded-2xl border border-border/60 bg-background/35 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">You</p>
              <p className="mt-1 text-sm font-semibold text-foreground">{currentUser?.display_name || "Unknown"}</p>
              <div className="mt-1.5 flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Username</span>
                <span className="font-medium text-foreground/90">@{myUsername}</span>
              </div>
            </div>

            <div className="rounded-2xl border border-border/60 bg-background/35 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Contact</p>
              <p className="mt-1 text-sm font-semibold text-foreground">{otherUser?.display_name || "Unknown"}</p>
              <div className="mt-1.5 flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Username</span>
                <span className="font-medium text-foreground/90">@{contactUsername}</span>
              </div>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            <Label htmlFor="nickname" className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Custom Nickname
            </Label>
            <Input
              id="nickname"
              value={customNickname}
              onChange={(event) => setCustomNickname(event.target.value)}
              placeholder={`Nickname for ${otherUser?.display_name || "contact"}`}
              className="h-11 rounded-xl border-border/60 bg-background/75 text-foreground shadow-xl backdrop-blur-xl placeholder:text-muted-foreground focus-visible:ring-1 focus-visible:ring-border/60"
            />
          </div>
        </div>

        <div className="rounded-3xl border border-border/60 bg-card/55 p-3 shadow-xl backdrop-blur-xl space-y-2.5 ring-1 ring-white/[0.02]">
          <Button
            type="button"
            onClick={handleSave}
            className="w-full h-11 rounded-xl bg-background/55 hover:bg-background/75 text-foreground border border-border/60"
          >
            <Save className="mr-2 h-4 w-4" />
            Save Settings
          </Button>

          <Button
            type="button"
            variant="destructive"
            onClick={onClearAllChats}
            disabled={!otherUser || isClearingChats}
            className="w-full h-11 rounded-xl bg-red-500/80 hover:bg-red-500 text-white"
          >
            <Trash2 className="mr-2 h-4 w-4" />
            {isClearingChats ? "Clearing..." : "Clear All Chats"}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default ChatSidebar;
