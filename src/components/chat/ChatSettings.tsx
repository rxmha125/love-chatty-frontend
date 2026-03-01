import { useState, useEffect } from "react";
import { Paintbrush2, Save, Trash2, UserRound } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { themes } from "@/config/themes";
import { settingsApi } from "@/lib/api";
import { AppUser, getStoredUsername } from "@/lib/session";

interface ChatSettingsProps {
  open: boolean;
  onClose: () => void;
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

const ChatSettings = ({
  open,
  onClose,
  currentUser,
  otherUser,
  initialNickname,
  activeThemeId,
  onThemeChange,
  settingsPeerUuid,
  onNicknameSaved,
  onClearAllChats,
  isClearingChats,
}: ChatSettingsProps) => {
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
      onClose();
    } catch (error) {
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to save settings",
        variant: "destructive",
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md border-white/15 bg-zinc-900/70 backdrop-blur-2xl">
        <DialogHeader>
          <DialogTitle className="text-zinc-100">Chat Settings</DialogTitle>
        </DialogHeader>

        <div className="space-y-6 py-4">
          <div className="rounded-3xl border border-white/10 bg-zinc-900/45 p-4 shadow-xl backdrop-blur-xl">
            <Label className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-300">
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
                      ? "border-primary/80 ring-2 ring-primary/60 bg-black/40"
                      : "border-white/10 bg-black/30 hover:bg-black/45"
                  }`}
                  onClick={() => onThemeChange(theme.id)}
                >
                  <div className={`absolute inset-0 opacity-45 ${theme.background}`} />
                  <span className="relative z-10 text-xs font-medium text-zinc-100">{theme.name}</span>
                </Button>
              ))}
            </div>
          </div>

          <div className="rounded-3xl border border-white/10 bg-zinc-900/45 p-4 shadow-xl backdrop-blur-xl">
            <Label className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-300">
              <UserRound className="h-3.5 w-3.5" />
              Profiles
            </Label>
            <div className="space-y-2">
              <div className="rounded-2xl border border-white/10 bg-black/35 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">You</p>
                <p className="mt-1 text-sm font-semibold text-zinc-100">{currentUser?.display_name || "Unknown"}</p>
                <div className="mt-1.5 flex items-center justify-between text-xs">
                  <span className="text-zinc-400">Username</span>
                  <span className="font-medium text-zinc-200">@{myUsername}</span>
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-black/35 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">Contact</p>
                <p className="mt-1 text-sm font-semibold text-zinc-100">{otherUser?.display_name || "Unknown"}</p>
                <div className="mt-1.5 flex items-center justify-between text-xs">
                  <span className="text-zinc-400">Username</span>
                  <span className="font-medium text-zinc-200">@{contactUsername}</span>
                </div>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              <Label htmlFor="nickname" className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-300">
                Custom Nickname
              </Label>
              <Input
                id="nickname"
                value={customNickname}
                onChange={(event) => setCustomNickname(event.target.value)}
                placeholder={`Enter nickname for ${otherUser?.display_name || "contact"}`}
                className="h-11 rounded-xl border-white/10 bg-zinc-900/95 text-zinc-100 shadow-2xl backdrop-blur-xl placeholder:text-zinc-400 focus-visible:ring-1 focus-visible:ring-white/25"
              />
            </div>
          </div>

          <div className="rounded-3xl border border-white/10 bg-zinc-900/45 p-3 shadow-xl backdrop-blur-xl space-y-2.5">
            <Button
              type="button"
              onClick={handleSave}
              className="w-full h-11 rounded-xl bg-white/10 hover:bg-white/15 text-zinc-100 border border-white/15"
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
      </DialogContent>
    </Dialog>
  );
};

export default ChatSettings;
