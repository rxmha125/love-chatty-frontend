import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { formatDistanceToNowStrict } from "date-fns";
import {
  ChevronRight,
  LogOut,
  Menu,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { usePresence } from "@/contexts/PresenceContext";
import { clearSession, getCurrentUser, getSession, normalizeUser, AppUser } from "@/lib/session";
import { ChatMessage, usersApi } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { connectSocket, getSocket } from "@/lib/socket";

const PROFILE_CONTACT_ID = "profile";

const toTimestamp = (value?: string | null) => {
  if (!value) {
    return 0;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const getInitial = (value: string) => (String(value || "?").trim()[0] || "?").toUpperCase();

const getRelativeLastMessageLabel = (value?: string | null) => {
  if (!value) {
    return "No messages yet";
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return "Recent activity";
  }
  return `Last message ${formatDistanceToNowStrict(parsed, { addSuffix: true })}`;
};

const DashboardAvatar = ({
  imageUrl,
  label,
  sizeClass = "h-14 w-14",
}: {
  imageUrl?: string | null;
  label: string;
  sizeClass?: string;
}) => {
  if (imageUrl) {
    return (
      <img
        src={imageUrl}
        alt={label}
        className={`${sizeClass} rounded-full object-cover border border-white/10`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full bg-zinc-700 text-zinc-100 flex items-center justify-center font-semibold border border-white/10`}
    >
      {getInitial(label)}
    </div>
  );
};

const ContactRowCard = ({
  contact,
  isOnline,
  onClick,
}: {
  contact: AppUser;
  isOnline: boolean;
  onClick: () => void;
}) => {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group w-full rounded-2xl border border-border/60 bg-card/55 p-3 text-left ring-1 ring-white/[0.02] transition-all duration-200 hover:-translate-y-0.5 hover:bg-card/75 hover:shadow-[0_16px_28px_-20px_rgba(0,0,0,0.45)]"
    >
      <div className="flex items-center gap-3">
        <div className="relative shrink-0">
          <DashboardAvatar imageUrl={contact.profile_picture_url} label={contact.display_name} sizeClass="h-12 w-12" />
          {isOnline && (
            <span className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 border-card bg-green-500" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground">{contact.display_name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {isOnline ? "Online now" : getRelativeLastMessageLabel(contact.last_message_at)}
          </p>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
      </div>
    </button>
  );
};

const Dashboard = () => {
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [contacts, setContacts] = useState<AppUser[]>([]);
  const [search, setSearch] = useState("");
  const navigate = useNavigate();
  const { toast } = useToast();
  const { onlineUserIds } = usePresence();

  useEffect(() => {
    const sessionUser = getCurrentUser();
    if (!sessionUser) {
      navigate("/login");
      return;
    }

    setCurrentUser(sessionUser);
    usersApi
      .list()
      .then(setContacts)
      .catch((error: Error) => {
        toast({
          title: "Could not load contacts",
          description: error.message,
          variant: "destructive",
        });
      });
  }, [navigate, toast]);


  useEffect(() => {
    const session = getSession();
    if (!session?.token || !session.user?.uuid) {
      return;
    }

    const socket = getSocket() || connectSocket(session.token, session.user.uuid);
    const currentUserUuid = session.user.uuid;

    const handleMessageActivity = (incoming: ChatMessage) => {
      let counterpartUuid = "";
      if (incoming.sender_id === currentUserUuid) {
        counterpartUuid = incoming.receiver_id;
      } else if (incoming.receiver_id === currentUserUuid) {
        counterpartUuid = incoming.sender_id;
      } else {
        return;
      }

      const activityTimestamp = incoming.created_at || new Date().toISOString();
      setContacts((previous) =>
        previous.map((contact) =>
          contact.uuid === counterpartUuid
            ? {
                ...contact,
                last_message_at: activityTimestamp,
              }
            : contact,
        ),
      );
    };

    const handleUserUpdate = (payload: unknown) => {
      const updatedUser = normalizeUser(payload);
      if (!updatedUser.uuid) {
        return;
      }

      setCurrentUser((previous) =>
        previous?.uuid === updatedUser.uuid ? { ...previous, ...updatedUser } : previous,
      );
      setContacts((previous) =>
        previous.map((contact) =>
          contact.uuid === updatedUser.uuid ? { ...contact, ...updatedUser } : contact,
        ),
      );
    };

    socket.on("message:new", handleMessageActivity);
    socket.on("user:update", handleUserUpdate);

    return () => {
      socket.off("message:new", handleMessageActivity);
      socket.off("user:update", handleUserUpdate);
    };
  }, []);

  const handleLogout = () => {
    clearSession();
    window.dispatchEvent(new Event("auth-change"));
    navigate("/login");
  };

  const dashboardData = useMemo(() => {
    const query = search.trim().toLowerCase();

    const filteredContacts = contacts.filter((contact) => {
      const haystack = `${contact.display_name} ${contact.email} ${contact.username || ""}`.toLowerCase();
      return haystack.includes(query);
    });

    const sortedContacts = [...filteredContacts].sort((a, b) => {
      const diff = toTimestamp(b.last_message_at) - toTimestamp(a.last_message_at);
      if (diff !== 0) {
        return diff;
      }
      return a.display_name.localeCompare(b.display_name);
    });
    return {
      sortedContacts,
    };
  }, [contacts, currentUser, search]);

  const currentUserDisplay = currentUser?.display_name || "Your Account";
  const currentUserEmail = currentUser?.email || "";

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-background">
      <div className="relative mx-auto flex min-h-screen w-full max-w-[1600px] flex-col px-3 py-3 sm:px-4 lg:px-6 xl:px-8">
        <div className="pointer-events-none absolute inset-0 opacity-70">
          <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.02)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.02)_1px,transparent_1px)] bg-[size:28px_28px]" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.035),transparent_52%)]" />
          <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-black/10" />
          <div className="absolute right-8 top-12 h-80 w-80 rounded-full bg-primary/10 blur-3xl" />
          <div className="absolute left-10 bottom-10 h-72 w-72 rounded-full bg-accent/10 blur-3xl" />
        </div>
        <div className="relative flex min-h-screen flex-col">
          <div className="pointer-events-none absolute -right-24 top-0 h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
          <div className="pointer-events-none absolute -left-20 bottom-12 h-64 w-64 rounded-full bg-accent/10 blur-3xl" />

          <div className="relative mb-5 rounded-2xl border border-border/60 bg-card/60 p-3 shadow-[0_18px_44px_-30px_rgba(0,0,0,0.58)] backdrop-blur-2xl ring-1 ring-white/[0.03] md:p-4">
            <div className="flex items-center gap-3">
              <Sheet>
                <SheetTrigger asChild>
                  <Button variant="ghost" size="icon" className="md:hidden rounded-xl">
                    <Menu className="w-5 h-5" />
                  </Button>
                </SheetTrigger>
                <SheetContent side="left" className="w-72 bg-card">
                  <SheetHeader>
                    <SheetTitle className="text-left">LoveChatty</SheetTitle>
                  </SheetHeader>
                  <div className="mt-6 space-y-3">
                    <Button
                      variant="ghost"
                      className="w-full justify-start rounded-xl"
                      onClick={() => navigate(`/chat/${PROFILE_CONTACT_ID}`)}
                    >
                      <UserRound className="mr-2 h-4 w-4" />
                      Profile
                    </Button>
                    <Button variant="ghost" className="w-full justify-start rounded-xl" onClick={handleLogout}>
                      <LogOut className="mr-2 h-4 w-4" />
                      Logout
                    </Button>
                  </div>
                </SheetContent>
              </Sheet>

              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Dashboard</p>
                <h1 className="truncate text-lg font-semibold text-foreground md:text-xl">LoveChatty</h1>
              </div>

              <div className="ml-auto hidden md:flex">
                <Button variant="ghost" className="rounded-xl" onClick={handleLogout}>
                  <LogOut className="mr-2 h-4 w-4" />
                  Logout
                </Button>
              </div>
            </div>

            <div className="mt-3">
              <Input
                placeholder="Search contacts..."
                className="h-11 rounded-xl border-border/60 bg-background/65 md:max-w-xl"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          </div>

          <div className="relative flex-1 pb-6">
            <div className="grid gap-5 xl:grid-cols-[360px_minmax(0,1fr)] 2xl:grid-cols-[390px_minmax(0,1fr)]">
              <aside className="space-y-4 xl:sticky xl:top-5 xl:self-start">
                <div className="rounded-2xl border border-border/60 bg-card/55 p-4 shadow-[0_18px_40px_-28px_rgba(0,0,0,0.55)] backdrop-blur-2xl ring-1 ring-white/[0.03]">
                  <div className="flex items-center gap-3">
                    <div className="relative">
                      <DashboardAvatar
                        imageUrl={currentUser?.profile_picture_url}
                        label={currentUserDisplay}
                        sizeClass="h-16 w-16"
                      />
                      <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border border-white/15 bg-black/60">
                        <UserRound className="h-3.5 w-3.5 text-zinc-100" />
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-foreground">{currentUserDisplay}</p>
                      <p className="truncate text-xs text-muted-foreground">{currentUserEmail || "Manage your account"}</p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    onClick={() => navigate(`/chat/${PROFILE_CONTACT_ID}`)}
                    className="mt-4 h-10 w-full rounded-xl border border-border/60 bg-background/55 text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.02)] hover:bg-background/80"
                    variant="ghost"
                  >
                    Open Profile
                  </Button>
                </div>
                <div className="rounded-2xl border border-border/60 bg-card/48 p-4 shadow-[0_18px_40px_-30px_rgba(0,0,0,0.5)] backdrop-blur-2xl ring-1 ring-white/[0.03]">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Quick start</p>
                  <div className="mt-3 space-y-2 text-sm text-muted-foreground">
                    <p>Use search to find a contact.</p>
                    <p>Tap a contact below to open chat.</p>
                    <p>Profile settings are in your profile card.</p>
                  </div>
                </div>
              </aside>

              <main className="min-w-0 space-y-4">
                <section className="rounded-2xl border border-border/60 bg-card/55 shadow-[0_20px_46px_-32px_rgba(0,0,0,0.55)] backdrop-blur-2xl ring-1 ring-white/[0.03]">
                  <div className="flex items-center justify-between gap-3 border-b border-border/60 bg-background/30 px-4 py-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Contacts</p>
                      <h3 className="text-base font-semibold text-foreground">All conversations</h3>
                    </div>
                    <p className="text-xs text-muted-foreground">{dashboardData.sortedContacts.length} shown</p>
                  </div>

                  <div className="p-3 md:p-4 lg:p-5">
                    {dashboardData.sortedContacts.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-border/70 bg-background/25 px-4 py-10 text-center text-sm text-muted-foreground">
                        No contacts found.
                      </div>
                    ) : (
                      <div className="grid gap-2.5 lg:grid-cols-2">
                        {dashboardData.sortedContacts.map((contact) => (
                          <ContactRowCard
                            key={contact.uuid}
                            contact={contact}
                            isOnline={onlineUserIds.has(contact.uuid)}
                            onClick={() => navigate(`/chat/${contact.uuid}`)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              </main>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;