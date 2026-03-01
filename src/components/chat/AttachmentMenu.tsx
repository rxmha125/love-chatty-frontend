import { Image, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useRef } from "react";

interface AttachmentMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onFileSelect: (file: File, type: string) => void;
  children: React.ReactNode;
}

const AttachmentMenu = ({
  open,
  onOpenChange,
  onFileSelect,
  children,
}: AttachmentMenuProps) => {
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>, type: string) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    onFileSelect(file, type);
    onOpenChange(false);
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent className="w-64 p-2 bg-card border-border" align="start">
        <div className="text-sm font-medium mb-2 px-2 text-foreground">Share media</div>
        <div className="space-y-1">
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(event) => handleFileChange(event, "image")}
          />
          <Button
            variant="ghost"
            className="w-full h-12 gap-3 justify-start hover:bg-secondary"
            onClick={() => imageInputRef.current?.click()}
          >
            <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center">
              <Image className="w-4 h-4 text-foreground" />
            </div>
            <div className="text-left">
              <div className="text-sm font-medium">Image</div>
              <div className="text-xs text-muted-foreground">Share a photo</div>
            </div>
          </Button>

          <input
            ref={videoInputRef}
            type="file"
            accept="video/*"
            className="hidden"
            onChange={(event) => handleFileChange(event, "video")}
          />
          <Button
            variant="ghost"
            className="w-full h-12 gap-3 justify-start hover:bg-secondary"
            onClick={() => videoInputRef.current?.click()}
          >
            <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center">
              <Video className="w-4 h-4 text-foreground" />
            </div>
            <div className="text-left">
              <div className="text-sm font-medium">Video</div>
              <div className="text-xs text-muted-foreground">Share a video</div>
            </div>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
};

export default AttachmentMenu;

