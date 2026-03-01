export interface Theme {
    id: string;
    name: string;
    background: string; // CSS background property (gradient or color)
    bubbleOwn: string; // Tailwind classes for own message bubble
    bubbleOther: string; // Tailwind classes for other message bubble
    accent: string; // Hex color for UI accents (optional)
}

export const themes: Theme[] = [
    {
        id: "default",
        name: "Default",
        background: "bg-background",
        bubbleOwn: "bg-primary text-primary-foreground",
        bubbleOther: "bg-card text-card-foreground border border-border",
        accent: "hsl(var(--primary))",
    },
    {
        id: "love",
        name: "Love",
        background:
            "bg-[linear-gradient(160deg,rgba(88,28,135,0.28),rgba(136,19,55,0.38),rgba(9,9,11,0.9)),url('/themes/love_dark.png')] bg-cover bg-center bg-no-repeat bg-fixed",
        bubbleOwn:
            "bg-gradient-to-br from-fuchsia-500 via-pink-500 to-rose-500 text-white border border-pink-200/25 shadow-[0_12px_30px_rgba(190,24,93,0.45)]",
        bubbleOther:
            "bg-zinc-900/68 text-rose-100 border border-rose-300/20 backdrop-blur-xl shadow-[0_10px_24px_rgba(24,24,27,0.45)]",
        accent: "#ec4899",
    },
    {
        id: "forest",
        name: "Forest",
        background:
            "bg-[linear-gradient(170deg,rgba(6,78,59,0.48),rgba(20,83,45,0.4),rgba(3,7,18,0.82)),url('/themes/forest.png')] bg-cover bg-center bg-no-repeat bg-fixed",
        bubbleOwn:
            "bg-gradient-to-br from-emerald-500 via-green-500 to-teal-500 text-emerald-50 border border-emerald-200/25 shadow-[0_12px_30px_rgba(5,150,105,0.42)]",
        bubbleOther:
            "bg-slate-950/62 text-emerald-100 border border-emerald-300/20 backdrop-blur-xl shadow-[0_10px_24px_rgba(2,44,34,0.48)]",
        accent: "#10b981",
    },
    {
        id: "midnight",
        name: "Midnight",
        background:
            "bg-[linear-gradient(165deg,rgba(30,41,59,0.45),rgba(49,46,129,0.4),rgba(2,6,23,0.9)),url('/themes/midnight.png')] bg-cover bg-center bg-no-repeat bg-fixed",
        bubbleOwn:
            "bg-gradient-to-br from-indigo-500 via-violet-500 to-blue-500 text-indigo-50 border border-indigo-200/25 shadow-[0_12px_30px_rgba(79,70,229,0.42)]",
        bubbleOther:
            "bg-slate-900/68 text-slate-100 border border-indigo-300/20 backdrop-blur-xl shadow-[0_10px_24px_rgba(15,23,42,0.55)]",
        accent: "#6366f1",
    },
];
