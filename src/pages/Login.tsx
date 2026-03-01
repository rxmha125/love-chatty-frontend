import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock3,
  Eye,
  EyeOff,
  Lock,
  Mail,
  MailCheck,
  MessageCircle,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  UserRound,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { authApi, otpApi, usersApi } from "@/lib/api";
import { saveSession } from "@/lib/session";

const OTP_DIGITS = 4;
const OTP_EXPIRY_MS = 15 * 60 * 1000;

type AuthMode = "login" | "register";
type RegisterStep = "details" | "otp";

interface PendingRegistration {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}

const formatOtpCountdown = (expiresAt: number | null) => {
  if (!expiresAt) {
    return "15:00";
  }
  const remainingMs = Math.max(0, expiresAt - Date.now());
  const totalSeconds = Math.ceil(remainingMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
};

const Login = () => {
  const navigate = useNavigate();
  const { toast } = useToast();

  const [mode, setMode] = useState<AuthMode>("login");
  const [registerStep, setRegisterStep] = useState<RegisterStep>("details");
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [otpDigits, setOtpDigits] = useState<string[]>(Array(OTP_DIGITS).fill(""));
  const [otpExpiresAt, setOtpExpiresAt] = useState<number | null>(null);
  const [otpTick, setOtpTick] = useState(Date.now());
  const [pendingRegistration, setPendingRegistration] = useState<PendingRegistration | null>(null);

  const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");

  const isLoginMode = mode === "login";
  const isOtpStep = !isLoginMode && registerStep === "otp";

  useEffect(() => {
    if (!isOtpStep) {
      return;
    }
    const timer = setInterval(() => setOtpTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isOtpStep]);

  useEffect(() => {
    if (!isOtpStep) {
      return;
    }

    const firstEmptyIndex = otpDigits.findIndex((digit) => !digit);
    const focusIndex = firstEmptyIndex === -1 ? OTP_DIGITS - 1 : firstEmptyIndex;
    otpInputRefs.current[focusIndex]?.focus();
  }, [isOtpStep, otpDigits]);

  const otpCode = otpDigits.join("");
  const otpRemainingMs = otpExpiresAt ? Math.max(0, otpExpiresAt - otpTick) : 0;
  const otpCountdownLabel = formatOtpCountdown(otpExpiresAt);
  const isOtpExpired = isOtpStep && otpExpiresAt ? otpRemainingMs <= 0 : false;

  const resetOtpStep = () => {
    setRegisterStep("details");
    setOtpDigits(Array(OTP_DIGITS).fill(""));
    setOtpExpiresAt(null);
    setOtpTick(Date.now());
    setPendingRegistration(null);
  };

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setShowPassword(false);

    if (nextMode === "login") {
      resetOtpStep();
      return;
    }

    setRegisterStep("details");
    setOtpDigits(Array(OTP_DIGITS).fill(""));
    setOtpExpiresAt(null);
    setOtpTick(Date.now());
  };

  const modeContent = useMemo(() => {
    if (isOtpStep) {
      return {
        eyebrow: "Email verification",
        title: "Enter the 4-digit code",
        subtitle: `We sent a verification code to ${pendingRegistration?.email || email || "your email"}. Verify it to create your account.`,
        submitLabel: isLoading ? "Verifying..." : "Verify & Create Account",
        footerPrompt: "Entered the wrong email?",
        footerAction: "Go back",
      };
    }

    if (isLoginMode) {
      return {
        eyebrow: "Welcome back",
        title: "Sign in to continue",
        subtitle: "Access your chats, groups, AI tools, and profile from one clean workspace.",
        submitLabel: isLoading ? "Logging in..." : "Login",
        footerPrompt: "New here?",
        footerAction: "Create account",
      };
    }

    return {
      eyebrow: "Create account",
      title: "Set up your profile",
      subtitle: "Create your LoveChatty account and verify your email before the account is saved.",
      submitLabel: isLoading ? "Sending code..." : "Send Verification Code",
      footerPrompt: "Already have an account?",
      footerAction: "Sign in",
    };
  }, [email, isLoading, isLoginMode, isOtpStep, pendingRegistration?.email]);

  const completeRegistration = async (payload: PendingRegistration) => {
    await authApi.register({
      email: payload.email,
      first_name: payload.firstName,
      last_name: payload.lastName,
      password: payload.password,
    });

    const loginResult = await authApi.login({
      email: payload.email,
      password: payload.password,
    });

    const syncedUser = await usersApi.syncFromAuth({
      token: loginResult.token,
      user: loginResult.user,
    });

    saveSession({
      token: loginResult.token,
      user: syncedUser,
    });

    window.dispatchEvent(new Event("auth-change"));

    toast({
      title: "Account created",
      description: "Email verified and account created successfully.",
    });

    navigate("/chat/profile");
  };

  const requestOtpForRegistration = async (payload: PendingRegistration) => {
    const generated = await otpApi.generate(payload.email);
    await otpApi.send({
      email: payload.email,
      otp_code: generated.otp,
    });

    setPendingRegistration(payload);
    setRegisterStep("otp");
    setOtpDigits(Array(OTP_DIGITS).fill(""));
    setOtpExpiresAt(Date.now() + OTP_EXPIRY_MS);
    setOtpTick(Date.now());

    toast({
      title: "Verification code sent",
      description: `A 4-digit code was sent to ${payload.email}.`,
    });
  };

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsLoading(true);

    try {
      const result = await authApi.login({
        email: email.trim().toLowerCase(),
        password,
      });

      const syncedUser = await usersApi.syncFromAuth({
        token: result.token,
        user: result.user,
      });

      saveSession({
        token: result.token,
        user: syncedUser,
      });

      window.dispatchEvent(new Event("auth-change"));

      toast({
        title: "Welcome back",
        description: `Logged in as ${result.user.display_name}`,
      });

      navigate("/chat/profile");
    } catch (error) {
      toast({
        title: "Login failed",
        description: error instanceof Error ? error.message : "Invalid credentials",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegisterDetailsSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsLoading(true);

    try {
      const payload: PendingRegistration = {
        email: email.trim().toLowerCase(),
        password,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
      };

      if (!payload.firstName || !payload.lastName || !payload.email || !payload.password) {
        throw new Error("Please fill in all required fields");
      }

      await requestOtpForRegistration(payload);
    } catch (error) {
      toast({
        title: "Could not send verification code",
        description: error instanceof Error ? error.message : "Failed to send OTP",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtpAndCreateAccount = async (event: React.FormEvent) => {
    event.preventDefault();

    if (!pendingRegistration) {
      toast({
        title: "Verification session missing",
        description: "Please re-enter your details and request a new code.",
        variant: "destructive",
      });
      setRegisterStep("details");
      return;
    }

    const code = otpCode.trim();
    if (!/^\d{4}$/.test(code)) {
      toast({
        title: "Invalid code",
        description: "Enter the 4-digit OTP code sent to your email.",
        variant: "destructive",
      });
      return;
    }

    if (isOtpExpired) {
      toast({
        title: "OTP expired",
        description: "This code expired. Request a new verification code.",
        variant: "destructive",
      });
      return;
    }

    setIsLoading(true);
    try {
      await otpApi.verify({
        email: pendingRegistration.email,
        otp: code,
      });
      await completeRegistration(pendingRegistration);
      resetOtpStep();
      switchMode("login");
    } catch (error) {
      toast({
        title: "Verification failed",
        description: error instanceof Error ? error.message : "Invalid OTP code",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (!pendingRegistration) {
      return;
    }

    setIsLoading(true);
    try {
      await requestOtpForRegistration(pendingRegistration);
    } catch (error) {
      toast({
        title: "Resend failed",
        description: error instanceof Error ? error.message : "Could not resend OTP",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleOtpDigitChange = (index: number, value: string) => {
    const normalized = value.replace(/\D/g, "");
    if (!normalized) {
      setOtpDigits((prev) => {
        const next = [...prev];
        next[index] = "";
        return next;
      });
      return;
    }

    const digits = normalized.slice(0, OTP_DIGITS).split("");
    setOtpDigits((prev) => {
      const next = [...prev];

      if (digits.length === 1) {
        next[index] = digits[0];
      } else {
        for (let i = 0; i < OTP_DIGITS; i += 1) {
          next[i] = digits[i] || prev[i] || "";
        }
      }

      return next;
    });

    if (digits.length > 1) {
      const focusIndex = Math.min(OTP_DIGITS - 1, digits.length - 1);
      setTimeout(() => otpInputRefs.current[focusIndex]?.focus(), 0);
      return;
    }

    if (index < OTP_DIGITS - 1) {
      setTimeout(() => otpInputRefs.current[index + 1]?.focus(), 0);
    }
  };

  const handleOtpKeyDown = (index: number, event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace" && !otpDigits[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    }

    if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      otpInputRefs.current[index - 1]?.focus();
    }

    if (event.key === "ArrowRight" && index < OTP_DIGITS - 1) {
      event.preventDefault();
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpPaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, OTP_DIGITS);
    if (!pasted) {
      return;
    }

    event.preventDefault();
    const nextDigits = Array(OTP_DIGITS)
      .fill("")
      .map((_, idx) => pasted[idx] || "");
    setOtpDigits(nextDigits);

    const focusIndex = Math.min(OTP_DIGITS - 1, Math.max(0, pasted.length - 1));
    setTimeout(() => otpInputRefs.current[focusIndex]?.focus(), 0);
  };

  const handleFooterAction = () => {
    if (isOtpStep) {
      resetOtpStep();
      setMode("register");
      return;
    }

    switchMode(isLoginMode ? "register" : "login");
  };

  return (
    <div className="relative min-h-[100dvh] overflow-hidden bg-background safe-inset">
      <div className="pointer-events-none absolute inset-0 opacity-70">
        <div className="absolute -left-24 top-10 h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
        <div className="absolute right-0 top-0 h-80 w-80 rounded-full bg-accent/10 blur-3xl" />
        <div className="absolute bottom-0 left-1/3 h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,transparent_0%,transparent_42%,rgba(255,255,255,0.02)_100%)]" />
      </div>

      <div className="relative z-10 p-3 md:p-5">
        <div className="mx-auto grid min-h-[calc(100dvh-1.5rem-var(--safe-area-top)-var(--safe-area-bottom))] max-w-7xl overflow-hidden rounded-[28px] border border-border/70 bg-card/60 shadow-[0_24px_80px_-32px_rgba(0,0,0,0.5)] backdrop-blur-xl md:min-h-[calc(100dvh-2.5rem-var(--safe-area-top)-var(--safe-area-bottom))] lg:grid-cols-[1.08fr_0.92fr]">
          <aside className="relative hidden border-r border-border/70 lg:flex lg:flex-col lg:p-8 xl:p-10">
            <div className="pointer-events-none absolute inset-0 opacity-80">
              <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:26px_26px]" />
              <div className="absolute -right-10 top-8 h-44 w-44 rounded-full bg-primary/10 blur-3xl" />
              <div className="absolute -left-10 bottom-10 h-44 w-44 rounded-full bg-accent/10 blur-3xl" />
            </div>

            <div className="relative z-10 flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-background/70 shadow-sm">
                <img src="/logo_new.png" alt="LoveChatty Logo" className="h-8 w-auto" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">LoveChatty</p>
                <p className="text-sm text-muted-foreground">Messaging workspace + AI tools</p>
              </div>
            </div>

            <div className="relative z-10 mt-8 space-y-5">
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-background/50 px-3 py-1.5 text-xs font-medium text-muted-foreground">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                Refined auth flow with email verification
              </div>

              <div>
                <h1 className="text-4xl font-semibold leading-tight text-foreground xl:text-[2.9rem] xl:leading-[1.08]">
                  Secure sign-in and a smoother account setup, built for fast access.
                </h1>
                <p className="mt-4 max-w-xl text-sm leading-6 text-muted-foreground xl:text-base">
                  Login, create an account, and verify email with a focused flow that stays aligned with your chat app theme and keeps the next step clear.
                </p>
              </div>
            </div>

            <div className="relative z-10 mt-7 grid gap-4">
              <div className="rounded-2xl border border-border bg-background/45 p-4 backdrop-blur-sm">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 rounded-xl border border-border bg-background/80 p-2">
                    <MessageCircle className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground">Fast entry back to chats</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">
                      Cleaner login panel with stronger hierarchy so users can sign in quickly without visual clutter.
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-background/45 p-4 backdrop-blur-sm">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 rounded-xl border border-border bg-background/80 p-2">
                    <MailCheck className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground">Step-by-step sign up</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">
                      Registration details and OTP verification are visually separated so users always know what screen they are on.
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-background/45 p-4 backdrop-blur-sm">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 rounded-xl border border-border bg-background/80 p-2">
                    <ShieldCheck className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground">Verification before account creation</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">
                      Email OTP verification completes before registration is saved, reducing fake or mistyped sign-ups.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="relative z-10 mt-6 rounded-2xl border border-border bg-background/50 p-5 backdrop-blur-sm">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-foreground">Onboarding flow</p>
                <span className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">3 steps</span>
              </div>

              <div className="mt-4 space-y-3">
                <div className="flex items-start gap-3 rounded-xl border border-border/70 bg-background/50 px-3 py-2.5">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-background text-xs font-semibold text-foreground">1</div>
                  <div>
                    <p className="text-sm font-medium text-foreground">Choose Login or Sign Up</p>
                    <p className="text-xs text-muted-foreground">The screen adapts without changing the page context.</p>
                  </div>
                </div>
                <div className="flex items-start gap-3 rounded-xl border border-border/70 bg-background/50 px-3 py-2.5">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-background text-xs font-semibold text-foreground">2</div>
                  <div>
                    <p className="text-sm font-medium text-foreground">Enter account details</p>
                    <p className="text-xs text-muted-foreground">Sign-up uses a cleaner grouped form with better field hierarchy.</p>
                  </div>
                </div>
                <div className="flex items-start gap-3 rounded-xl border border-border/70 bg-background/50 px-3 py-2.5">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-background text-xs font-semibold text-foreground">3</div>
                  <div>
                    <p className="text-sm font-medium text-foreground">Verify OTP and continue</p>
                    <p className="text-xs text-muted-foreground">Four-digit OTP input with timer, resend, and edit-details controls.</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="relative z-10 mt-auto grid grid-cols-3 gap-3 pt-6">
              <div className="rounded-2xl border border-border bg-background/45 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Auth</p>
                <p className="mt-1 text-lg font-semibold text-foreground">Clean</p>
              </div>
              <div className="rounded-2xl border border-border bg-background/45 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">OTP</p>
                <p className="mt-1 text-lg font-semibold text-foreground">4-Digit</p>
              </div>
              <div className="rounded-2xl border border-border bg-background/45 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Access</p>
                <p className="mt-1 text-lg font-semibold text-foreground">Fast</p>
              </div>
            </div>
          </aside>

          <main className="relative flex min-h-[calc(100dvh-1.5rem-var(--safe-area-top)-var(--safe-area-bottom))] items-center justify-center p-3 sm:p-5 lg:min-h-full lg:p-8 xl:p-10">
            <div className="pointer-events-none absolute inset-0 opacity-70">
              <div className="absolute right-0 top-10 h-52 w-52 rounded-full bg-primary/5 blur-3xl" />
              <div className="absolute bottom-0 left-0 h-52 w-52 rounded-full bg-accent/5 blur-3xl" />
            </div>

            <div className="relative z-10 w-full max-w-xl animate-fade-in">
              <div className="mb-4 grid gap-3 lg:hidden">
                <div className="rounded-2xl border border-border/70 bg-card/60 p-4 backdrop-blur-xl">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-background/70">
                      <img src="/logo_new.png" alt="LoveChatty Logo" className="h-7 w-auto" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">LoveChatty</p>
                      <p className="text-sm text-muted-foreground">
                        {isOtpStep ? "Verify email to finish sign up" : "Login or create your account"}
                      </p>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground sm:grid-cols-4">
                  <div className="rounded-xl border border-border/70 bg-card/50 px-3 py-2 text-center">Realtime chat</div>
                  <div className="rounded-xl border border-border/70 bg-card/50 px-3 py-2 text-center">AI agent</div>
                  <div className="rounded-xl border border-border/70 bg-card/50 px-3 py-2 text-center">Groups</div>
                  <div className="rounded-xl border border-border/70 bg-card/50 px-3 py-2 text-center">OTP verify</div>
                </div>
              </div>

              <div className="rounded-[26px] border border-border/70 bg-background/75 p-4 shadow-[0_20px_60px_-35px_rgba(0,0,0,0.7)] backdrop-blur-xl sm:p-5 md:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/70 bg-card/55 px-4 py-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Secure Auth</p>
                    <p className="mt-1 text-sm font-medium text-foreground">
                      {isOtpStep
                        ? "Sign Up / Verification"
                        : isLoginMode
                          ? "Login"
                          : "Sign Up"}
                    </p>
                  </div>
                  {!isLoginMode && (
                    <div className="flex items-center gap-2 text-xs">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-1 ${
                          registerStep === "details"
                            ? "border-primary/30 bg-primary/10 text-foreground"
                            : "border-border bg-background/70 text-muted-foreground"
                        }`}
                      >
                        1. Details
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-1 ${
                          registerStep === "otp"
                            ? "border-primary/30 bg-primary/10 text-foreground"
                            : "border-border bg-background/70 text-muted-foreground"
                        }`}
                      >
                        2. OTP
                      </span>
                    </div>
                  )}
                </div>

                {!isOtpStep && (
                  <div className="mt-4 rounded-2xl border border-border/70 bg-card/55 p-1.5">
                    <div className="grid grid-cols-2 gap-1.5">
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => switchMode("login")}
                        disabled={isLoading}
                        className={`h-10 rounded-xl ${
                          isLoginMode
                            ? "border border-border bg-background text-foreground shadow-sm"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        Login
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => switchMode("register")}
                        disabled={isLoading}
                        className={`h-10 rounded-xl ${
                          !isLoginMode
                            ? "border border-border bg-background text-foreground shadow-sm"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        Sign Up
                      </Button>
                    </div>
                  </div>
                )}

                <div className="mt-5 rounded-2xl border border-border/70 bg-card/45 p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                        {modeContent.eyebrow}
                      </p>
                      <h2 className="mt-2 text-2xl font-semibold leading-tight text-foreground sm:text-[1.7rem]">
                        {modeContent.title}
                      </h2>
                    </div>
                    <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-background/70 sm:flex">
                      {isOtpStep ? (
                        <MailCheck className="h-4 w-4 text-primary" />
                      ) : isLoginMode ? (
                        <Lock className="h-4 w-4 text-primary" />
                      ) : (
                        <UserRound className="h-4 w-4 text-primary" />
                      )}
                    </div>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{modeContent.subtitle}</p>

                  {!isLoginMode && (
                    <div className="mt-4 overflow-hidden rounded-xl border border-border/70 bg-background/60">
                      <div className="h-1.5 w-full bg-muted/40">
                        <div
                          className="h-full bg-gradient-to-r from-primary/70 to-accent/70 transition-all duration-300"
                          style={{ width: `${registerStep === "otp" ? 100 : 50}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between px-3 py-2 text-xs text-muted-foreground">
                        <span>{registerStep === "details" ? "Complete your details" : "Details completed"}</span>
                        <span>{registerStep === "otp" ? "Verify email now" : "OTP will be next"}</span>
                      </div>
                    </div>
                  )}
                </div>

                {isOtpStep ? (
                  <form onSubmit={handleVerifyOtpAndCreateAccount} className="mt-5 space-y-4">
                    <div className="rounded-2xl border border-border/70 bg-card/45 p-4">
                      <div className="flex items-start gap-3">
                        <div className="mt-0.5 rounded-xl border border-border bg-background/70 p-2">
                          <MailCheck className="h-4 w-4 text-primary" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-foreground">Verification code sent</p>
                          <p className="mt-1 break-all text-xs leading-5 text-muted-foreground">
                            Enter the 4-digit code sent to <span className="font-medium text-foreground">{pendingRegistration?.email}</span>.
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3 rounded-2xl border border-border/70 bg-card/45 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
                          OTP code
                        </label>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs ${
                            isOtpExpired
                              ? "border-amber-400/30 bg-amber-400/10 text-amber-200"
                              : "border-border bg-background/70 text-muted-foreground"
                          }`}
                        >
                          <Clock3 className="h-3.5 w-3.5" />
                          {otpCountdownLabel} left
                        </span>
                      </div>

                      <div className="grid grid-cols-4 gap-2.5 sm:gap-3">
                        {Array.from({ length: OTP_DIGITS }).map((_, index) => (
                          <input
                            key={index}
                            ref={(node) => {
                              otpInputRefs.current[index] = node;
                            }}
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            maxLength={OTP_DIGITS}
                            value={otpDigits[index]}
                            onChange={(event) => handleOtpDigitChange(index, event.target.value)}
                            onKeyDown={(event) => handleOtpKeyDown(index, event)}
                            onPaste={handleOtpPaste}
                            disabled={isLoading}
                            className="h-14 rounded-2xl border border-border bg-background/70 text-center text-xl font-semibold tracking-[0.08em] text-foreground outline-none transition focus:border-primary/60 focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-60 sm:h-16 sm:text-2xl"
                          />
                        ))}
                      </div>

                      <div className="rounded-xl border border-amber-400/20 bg-amber-400/10 px-3 py-2 text-xs leading-5 text-amber-200">
                        OTP expires within <span className="font-semibold">15 minutes</span>. If it expires, request a new code and verify again before creating the account.
                      </div>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          setRegisterStep("details");
                          setOtpDigits(Array(OTP_DIGITS).fill(""));
                          setOtpExpiresAt(null);
                        }}
                        disabled={isLoading}
                        className="h-11 rounded-xl border border-border bg-card/45"
                      >
                        <ArrowLeft className="mr-2 h-4 w-4" />
                        Edit details
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={handleResendOtp}
                        disabled={isLoading}
                        className="h-11 rounded-xl border border-border bg-card/45"
                      >
                        <RotateCcw className="mr-2 h-4 w-4" />
                        Resend code
                      </Button>
                    </div>

                    <Button
                      type="submit"
                      className="h-11 w-full rounded-xl"
                      disabled={isLoading || otpCode.length !== OTP_DIGITS || isOtpExpired}
                    >
                      <span>{modeContent.submitLabel}</span>
                      {!isLoading && <ArrowRight className="ml-2 h-4 w-4" />}
                    </Button>
                  </form>
                ) : (
                  <form onSubmit={isLoginMode ? handleLogin : handleRegisterDetailsSubmit} className="mt-5 space-y-4">
                    {!isLoginMode && (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <label className="text-xs font-medium text-muted-foreground">First name</label>
                          <div className="relative">
                            <UserRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                            <Input
                              type="text"
                              placeholder="First name"
                              value={firstName}
                              onChange={(event) => setFirstName(event.target.value)}
                              disabled={isLoading}
                              required
                              autoComplete="given-name"
                              className="h-11 rounded-xl border-border bg-card/70 pl-10"
                            />
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-xs font-medium text-muted-foreground">Last name</label>
                          <div className="relative">
                            <UserRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                            <Input
                              type="text"
                              placeholder="Last name"
                              value={lastName}
                              onChange={(event) => setLastName(event.target.value)}
                              disabled={isLoading}
                              required
                              autoComplete="family-name"
                              className="h-11 rounded-xl border-border bg-card/70 pl-10"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">Email</label>
                      <div className="relative">
                        <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          type="email"
                          placeholder="Email address"
                          value={email}
                          onChange={(event) => setEmail(event.target.value)}
                          disabled={isLoading}
                          required
                          autoComplete="email"
                          className="h-11 rounded-xl border-border bg-card/70 pl-10"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-3">
                        <label className="text-xs font-medium text-muted-foreground">Password</label>
                        {!isLoginMode && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Use a strong password
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          type={showPassword ? "text" : "password"}
                          placeholder={isLoginMode ? "Enter your password" : "Create a password"}
                          value={password}
                          onChange={(event) => setPassword(event.target.value)}
                          disabled={isLoading}
                          required
                          autoComplete={isLoginMode ? "current-password" : "new-password"}
                          className="h-11 rounded-xl border-border bg-card/70 pl-10 pr-11"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          disabled={isLoading}
                          className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-background/70 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
                          aria-label={showPassword ? "Hide password" : "Show password"}
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    {!isLoginMode && (
                      <div className="rounded-xl border border-border/70 bg-card/40 p-3">
                        <div className="flex items-start gap-3">
                          <div className="mt-0.5 rounded-lg border border-border bg-background/70 p-1.5">
                            <MailCheck className="h-3.5 w-3.5 text-primary" />
                          </div>
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                              Email verification required
                            </p>
                            <p className="mt-1 text-xs leading-5 text-muted-foreground">
                              We will send a 4-digit OTP to your email. The account is created only after the code is verified successfully.
                            </p>
                          </div>
                        </div>
                      </div>
                    )}

                    <Button type="submit" className="h-11 w-full rounded-xl" disabled={isLoading}>
                      <span>{modeContent.submitLabel}</span>
                      {!isLoading && <ArrowRight className="ml-2 h-4 w-4" />}
                    </Button>
                  </form>
                )}

                <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-sm">
                  <span className="text-muted-foreground">{modeContent.footerPrompt}</span>
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={handleFooterAction}
                    className="font-medium text-primary hover:underline disabled:opacity-60"
                  >
                    {modeContent.footerAction}
                  </button>
                </div>

                <div className="mt-5 grid gap-2 text-xs text-muted-foreground sm:grid-cols-3">
                  <div className="flex items-center gap-2 rounded-xl border border-border bg-card/40 px-3 py-2">
                    <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                    <span>Realtime chat</span>
                  </div>
                  <div className="flex items-center gap-2 rounded-xl border border-border bg-card/40 px-3 py-2">
                    <Users className="h-3.5 w-3.5 text-primary" />
                    <span>Contacts & groups</span>
                  </div>
                  <div className="flex items-center gap-2 rounded-xl border border-border bg-card/40 px-3 py-2">
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    <span>AI agent tools</span>
                  </div>
                </div>
              </div>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
};

export default Login;
