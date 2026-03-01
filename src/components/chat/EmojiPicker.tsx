import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import Picker, { EmojiClickData, SuggestionMode, Theme } from "emoji-picker-react";
import { cn } from "@/lib/utils";

interface EmojiPickerProps {
  mode?: "full" | "reactions";
  onSelect: (emoji: string) => void;
  selectedEmoji?: string | null;
}

const QUICK_REACTIONS = [
  "\u{1F44D}",
  "\u{2764}\u{FE0F}",
  "\u{1F602}",
  "\u{1F62E}",
  "\u{1F622}",
  "\u{1F64F}",
];

const EmojiPicker = ({ mode = "full", onSelect, selectedEmoji }: EmojiPickerProps) => {
  const isReactionMode = mode === "reactions";
  const [showExpanded, setShowExpanded] = useState(false);
  const quickReactions = useMemo(() => {
    if (!selectedEmoji || QUICK_REACTIONS.includes(selectedEmoji)) {
      return QUICK_REACTIONS;
    }
    return [...QUICK_REACTIONS, selectedEmoji];
  }, [selectedEmoji]);

  if (isReactionMode) {
    return (
      <div className="inline-flex max-w-[80vw] flex-col">
        <div className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-zinc-900/95 p-2 shadow-2xl backdrop-blur-xl">
          {quickReactions.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => onSelect(emoji)}
              className={cn(
                "h-10 w-10 rounded-full text-2xl transition hover:bg-white/10",
                selectedEmoji === emoji && "bg-primary/20 ring-1 ring-primary/35",
              )}
            >
              {emoji}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowExpanded((previous) => !previous)}
            className={cn(
              "flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-zinc-800/95 text-zinc-100 transition hover:bg-zinc-700",
              showExpanded && "bg-zinc-700",
            )}
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        {showExpanded && (
          <div className="mt-2 w-[340px] max-w-[80vw] overflow-hidden rounded-2xl border border-white/10 bg-zinc-900/95 shadow-2xl backdrop-blur-xl">
            <Picker
              onEmojiClick={(emojiData: EmojiClickData) => {
                onSelect(emojiData.emoji);
                setShowExpanded(false);
              }}
              theme={Theme.DARK}
              width="100%"
              height={360}
              autoFocusSearch
              searchPlaceholder="Search reaction"
              previewConfig={{ showPreview: false }}
              suggestedEmojisMode={SuggestionMode.RECENT}
              skinTonesDisabled={false}
              lazyLoadEmojis
              searchDisabled={false}
              reactions={quickReactions}
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-zinc-900/95 shadow-2xl backdrop-blur-xl">
      <Picker
        onEmojiClick={(emojiData: EmojiClickData) => onSelect(emojiData.emoji)}
        theme={Theme.DARK}
        width="100%"
        height={400}
        autoFocusSearch
        searchPlaceholder="Search emoji"
        previewConfig={{ showPreview: true }}
        suggestedEmojisMode={SuggestionMode.RECENT}
        skinTonesDisabled={false}
        lazyLoadEmojis
        searchDisabled={false}
      />
    </div>
  );
};

export default EmojiPicker;
