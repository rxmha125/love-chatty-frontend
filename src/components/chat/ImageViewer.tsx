import { X, ChevronLeft, ChevronRight, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEffect, useMemo, useRef } from "react";

interface ImageViewerProps {
  isOpen: boolean;
  onClose: () => void;
  currentImageId: string;
  images: {
    id: string;
    file_url: string;
    content: string;
  }[];
  onSelectImage: (id: string) => void;
}

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const ImageViewer = ({ isOpen, onClose, currentImageId, images, onSelectImage }: ImageViewerProps) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const currentIndex = images.findIndex((img) => img.id === currentImageId);
  const currentImage = images[currentIndex];
  const hasNext = currentIndex < images.length - 1;
  const hasPrev = currentIndex > 0;

  const handleNext = () => {
    if (hasNext) onSelectImage(images[currentIndex + 1].id);
  };

  const handlePrev = () => {
    if (hasPrev) onSelectImage(images[currentIndex - 1].id);
  };

  const handleDownload = async () => {
    if (!currentImage) return;
    try {
      const response = await fetch(currentImage.file_url);
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const ext = currentImage.file_url.split(".").pop()?.split("?")[0] || "png";
      link.download = `image-${currentImage.id}.${ext}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Download failed:", error);
    }
  };

  const scrollBehavior = useMemo(() => (prefersReducedMotion() ? "auto" : "smooth"), []);

  useEffect(() => {
    if (isOpen && currentImageId && scrollContainerRef.current) {
      const selectedThumbnail = document.getElementById(`thumb-${currentImageId}`);
      if (selectedThumbnail) {
        selectedThumbnail.scrollIntoView({
          behavior: scrollBehavior,
          block: "nearest",
          inline: "center",
        });
      }
    }
  }, [isOpen, currentImageId, scrollBehavior]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") handleNext();
      if (e.key === "ArrowLeft") handlePrev();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose, hasNext, hasPrev, currentIndex, images, onSelectImage]);

  if (!isOpen || !currentImage) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/95 animate-in fade-in duration-200 safe-inset">
      <div className="absolute left-[calc(0.5rem+var(--safe-area-left))] top-[calc(0.5rem+var(--safe-area-top))] z-50 sm:left-4 sm:top-4">
        <Button
          variant="ghost"
          size="icon"
          className="h-11 w-11 rounded-full text-white/70 hover:bg-white/10 hover:text-white"
          onClick={handleDownload}
          aria-label="Download image"
        >
          <Download className="h-5 w-5" />
        </Button>
      </div>

      <div className="absolute right-[calc(0.5rem+var(--safe-area-right))] top-[calc(0.5rem+var(--safe-area-top))] z-50 sm:right-4 sm:top-4">
        <Button
          variant="ghost"
          size="icon"
          className="h-11 w-11 rounded-full text-white/70 hover:bg-white/10 hover:text-white"
          onClick={onClose}
          aria-label="Close image viewer"
        >
          <X className="h-5 w-5" />
        </Button>
      </div>

      <div className="relative flex flex-1 items-center justify-center px-2 pb-2 pt-14 sm:p-4">
        {hasPrev && (
          <Button
            variant="ghost"
            size="icon"
            className="absolute left-2 hidden h-12 w-12 rounded-full text-white/50 hover:bg-white/10 hover:text-white md:flex"
            onClick={handlePrev}
            aria-label="Previous image"
          >
            <ChevronLeft className="h-7 w-7" />
          </Button>
        )}

        <img
          src={currentImage.file_url}
          alt="Full screen view"
          className="max-h-[calc(100dvh-12rem-var(--safe-area-top)-var(--safe-area-bottom))] max-w-full object-contain animate-in zoom-in-95 duration-200"
        />

        {hasNext && (
          <Button
            variant="ghost"
            size="icon"
            className="absolute right-2 hidden h-12 w-12 rounded-full text-white/50 hover:bg-white/10 hover:text-white md:flex"
            onClick={handleNext}
            aria-label="Next image"
          >
            <ChevronRight className="h-7 w-7" />
          </Button>
        )}
      </div>

      <div className="px-3 pb-[calc(0.5rem+var(--safe-area-bottom))] md:hidden">
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-black/55 px-3 py-2 backdrop-blur-xl">
          <Button
            variant="ghost"
            size="icon"
            className="h-10 w-10 rounded-full text-white/70 hover:bg-white/10 hover:text-white disabled:opacity-30"
            onClick={handlePrev}
            disabled={!hasPrev}
            aria-label="Previous image"
          >
            <ChevronLeft className="h-5 w-5" />
          </Button>
          <span className="min-w-[72px] text-center text-xs text-white/80">{currentIndex + 1} / {images.length}</span>
          <Button
            variant="ghost"
            size="icon"
            className="h-10 w-10 rounded-full text-white/70 hover:bg-white/10 hover:text-white disabled:opacity-30"
            onClick={handleNext}
            disabled={!hasNext}
            aria-label="Next image"
          >
            <ChevronRight className="h-5 w-5" />
          </Button>
        </div>
      </div>

      <div className="h-24 border-t border-white/10 bg-black/80 backdrop-blur-md flex items-center justify-center z-50">
        <div
          ref={scrollContainerRef}
          className="scrollbar-hide flex max-w-full items-center gap-3 overflow-x-auto px-4"
          style={{ scrollBehavior }}
        >
          {images.map((img) => (
            <button
              key={img.id}
              id={`thumb-${img.id}`}
              onClick={() => onSelectImage(img.id)}
              className={`relative h-14 w-14 flex-shrink-0 overflow-hidden rounded-lg border-2 transition-all duration-200 ${
                img.id === currentImageId
                  ? "border-primary scale-110 opacity-100 shadow-lg shadow-primary/20"
                  : "border-transparent opacity-50 hover:opacity-80 hover:scale-105"
              }`}
            >
              <img src={img.file_url} alt="Thumbnail" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default ImageViewer;
