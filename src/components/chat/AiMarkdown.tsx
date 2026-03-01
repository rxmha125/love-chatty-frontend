import { Check, Copy } from "lucide-react";
import { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import { cn } from "@/lib/utils";
import "highlight.js/styles/github-dark.css";

interface AiMarkdownProps {
  content: string;
  className?: string;
}

const AiMarkdown = ({ content, className }: AiMarkdownProps) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const normalized = useMemo(() => String(content || "").trim(), [content]);

  const handleCopy = async (value: string, key: string) => {
    if (!value) {
      return;
    }

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = value;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((previous) => (previous === key ? null : previous));
      }, 1200);
    } catch {
      // ignore clipboard failures
    }
  };

  return (
    <div className={cn("ai-markdown prose prose-invert max-w-none", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeHighlight]}
        components={{
          h1: ({ children }) => (
            <h1 className="mb-2 mt-1 text-base font-semibold tracking-tight text-zinc-100">{children}</h1>
          ),
          h2: ({ children }) => (
            <h2 className="mb-1.5 mt-1 text-sm font-semibold tracking-tight text-zinc-100">{children}</h2>
          ),
          h3: ({ children }) => (
            <h3 className="mb-1 mt-1 text-sm font-medium tracking-tight text-zinc-200">{children}</h3>
          ),
          p: ({ children }) => <p className="my-0 whitespace-pre-wrap break-words text-sm leading-6">{children}</p>,
          ul: ({ children }) => <ul className="my-1 list-disc space-y-1 pl-5 text-sm leading-6">{children}</ul>,
          ol: ({ children }) => <ol className="my-1 list-decimal space-y-1 pl-5 text-sm leading-6">{children}</ol>,
          li: ({ children }) => <li className="my-0">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="my-2 rounded-r-xl border-l-2 border-zinc-500/45 bg-black/20 px-3 py-2 text-sm text-zinc-300">
              {children}
            </blockquote>
          ),
          table: ({ children }) => (
            <div className="my-2 overflow-x-auto rounded-xl border border-white/10">
              <table className="w-full min-w-[320px] border-collapse text-sm">{children}</table>
            </div>
          ),
          thead: ({ children }) => <thead className="bg-black/35">{children}</thead>,
          th: ({ children }) => <th className="border-b border-white/10 px-3 py-2 text-left font-semibold">{children}</th>,
          td: ({ children }) => <td className="border-t border-white/10 px-3 py-2 align-top">{children}</td>,
          a: ({ href, children }) => (
            <a
              href={href || "#"}
              target="_blank"
              rel="noreferrer"
              className="underline decoration-zinc-400/70 underline-offset-2 transition-colors hover:text-zinc-100"
            >
              {children}
            </a>
          ),
          code: ({ inline, className: codeClassName, children, ...props }) => {
            const raw = String(children || "").replace(/\n$/, "");

            if (inline) {
              return (
                <code
                  className="rounded-md border border-zinc-600/45 bg-zinc-800/70 px-1.5 py-0.5 font-mono text-[0.8em] text-zinc-100"
                  {...props}
                >
                  {raw}
                </code>
              );
            }

            const language = (codeClassName || "").replace("language-", "").trim() || "code";
            const codeKey = `${language}:${raw.slice(0, 24)}`;
            const copied = copiedKey === codeKey;

            return (
              <div className="my-2 overflow-hidden rounded-2xl border border-zinc-600/45 bg-gradient-to-b from-zinc-800/75 to-zinc-900/80 shadow-xl backdrop-blur-xl">
                <div className="flex items-center justify-between gap-1.5 border-b border-zinc-600/35 bg-zinc-800/60 px-2.5 py-1.5">
                  <span className="text-[9px] uppercase tracking-[0.08em] text-zinc-300/85">{language}</span>
                  <button
                    type="button"
                    onClick={() => {
                      void handleCopy(raw, codeKey);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-zinc-600/45 bg-zinc-800/70 px-2 py-0.5 text-[10px] text-zinc-200 transition-colors hover:border-zinc-500/70 hover:bg-zinc-700/70"
                    aria-label="Copy code block"
                  >
                    {copied ? <Check className="h-2.5 w-2.5" /> : <Copy className="h-2.5 w-2.5" />}
                    <span>{copied ? "Copied" : "Copy"}</span>
                  </button>
                </div>
                <pre className="m-0 max-h-[360px] overflow-auto bg-zinc-900/45 px-3.5 py-3 font-mono text-xs leading-5 text-zinc-100">
                  <code className={cn(codeClassName, "bg-transparent")} style={{ background: "transparent" }}>
                    {raw}
                  </code>
                </pre>
              </div>
            );
          },
        }}
      >
        {normalized}
      </ReactMarkdown>
    </div>
  );
};

export default AiMarkdown;
