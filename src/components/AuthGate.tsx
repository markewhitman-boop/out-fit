import { useEffect, useState } from "react";
import { Sparkles, Lock, Mail, ArrowRight, Smartphone, KeyRound } from "lucide-react";
import { supabase } from "../lib/supabase";
import { InstallShareModal } from "./InstallShareModal";

export function AuthGate() {
  const [mode, setMode] = useState<"signin" | "magic" | "signup" | "reset">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const [installOpen, setInstallOpen] = useState(false);

  // Surface any auth redirect errors from URL hash/query cleanly
  useEffect(() => {
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const searchParams = new URLSearchParams(window.location.search);
    const errDesc =
      hashParams.get("error_description") ||
      searchParams.get("error_description") ||
      hashParams.get("error") ||
      searchParams.get("error");
    if (errDesc) {
      setMessage({
        type: "error",
        text: errDesc.replace(/\+/g, " "),
      });
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  const redirectTo = `${window.location.origin}${window.location.pathname}`;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setLoading(true);
    try {
      const cleanEmail = email.trim();

      if (mode === "magic") {
        if (otpSent && otpCode.trim().length >= 6) {
          const { error } = await supabase.auth.verifyOtp({
            email: cleanEmail,
            token: otpCode.trim(),
            type: "email",
          });
          if (error) throw error;
          return;
        }

        const { error } = await supabase.auth.signInWithOtp({
          email: cleanEmail,
          options: { emailRedirectTo: redirectTo },
        });
        if (error) throw error;
        setOtpSent(true);
        setMessage({
          type: "success",
          text: "Email sent! Tap the link (opens in browser) or enter the 6-digit code below if your email includes one.",
        });
      } else if (mode === "reset") {
        const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
          redirectTo,
        });
        if (error) throw error;
        setMessage({
          type: "success",
          text: "Password reset email sent. Open the link from your inbox to set a new password.",
        });
      } else if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: { emailRedirectTo: redirectTo },
        });
        if (error) throw error;

        // Supabase returns an empty identities array when the email already exists
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          setMode("signin");
          setMessage({
            type: "error",
            text: "An account for this email already exists on your shared Supabase project. Sign in with your existing password, or use Forgot Password.",
          });
          return;
        }

        setMessage({
          type: "success",
          text: "Account created. If email confirmation is required, check your inbox.",
        });
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) throw error;
      }
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Authentication failed",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] flex flex-col items-center justify-center px-5 py-10">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <img
            src="./apple-touch-icon.png?v=myfit"
            alt="My·Fit App Icon"
            className="mx-auto mb-4 h-16 w-16 rounded-2xl shadow-md border border-black/10"
          />
          <h1 className="font-editorial text-3xl tracking-tight text-[#1C1917]">My·Fit</h1>
          <p className="mt-1.5 text-sm text-[#6B645C]">
            Personal wardrobe archive &amp; photorealistic try-on studio
          </p>
        </div>

        <div className="rounded-3xl border border-[#E8E2D9] bg-white p-6 shadow-sm">
          <div className="grid grid-cols-3 gap-1 rounded-2xl bg-[#F5F1EB] p-1 mb-5">
            {(
              [
                { id: "signin", label: "Sign In" },
                { id: "magic", label: "Magic Link" },
                { id: "signup", label: "Create" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMode(tab.id);
                  setMessage(null);
                  setOtpSent(false);
                  setOtpCode("");
                }}
                className={`rounded-xl py-2 text-xs font-medium transition ${
                  mode === tab.id || (mode === "reset" && tab.id === "signin")
                    ? "bg-white text-[#1C1917] shadow-xs"
                    : "text-[#6B645C] hover:text-[#1C1917]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#6B645C] mb-1.5">Email</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C8378]" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-[#E2DAD0] bg-[#FAF8F5] pl-10 pr-3.5 py-3 text-sm text-[#1C1917] focus:border-[#9A4A24] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {(mode === "signin" || mode === "signup") && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-[#6B645C]">Password</label>
                  {mode === "signin" && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode("reset");
                        setMessage(null);
                      }}
                      className="text-[11px] font-medium text-[#9A4A24] hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C8378]" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    autoComplete={mode === "signup" ? "new-password" : "current-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-[#E2DAD0] bg-[#FAF8F5] pl-10 pr-3.5 py-3 text-sm text-[#1C1917] focus:border-[#9A4A24] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            )}

            {mode === "magic" && otpSent && (
              <div>
                <label className="block text-xs font-medium text-[#6B645C] mb-1.5">
                  6-Digit Code (optional — if included in your email)
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C8378]" />
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={8}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="123456"
                    className="w-full rounded-xl border border-[#E2DAD0] bg-[#FAF8F5] pl-10 pr-3.5 py-3 text-sm tracking-widest text-[#1C1917] focus:border-[#9A4A24] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            )}

            {mode === "magic" && (
              <p className="text-[11px] leading-relaxed text-[#8C8378]">
                On an iPhone Home Screen icon, <strong>Sign In with Email &amp; Password</strong> stays inside the app directly (Magic Links open in Safari/Chrome instead of the Home Screen icon).
              </p>
            )}

            {mode === "reset" && (
              <p className="text-[11px] leading-relaxed text-[#6B645C]">
                Enter your email to receive a password reset link, or{" "}
                <button
                  type="button"
                  onClick={() => {
                    setMode("signin");
                    setMessage(null);
                  }}
                  className="font-medium text-[#9A4A24] underline"
                >
                  back to Sign In
                </button>
                .
              </p>
            )}

            {message && (
              <div
                className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                  message.type === "error"
                    ? "bg-red-50 text-red-700 border border-red-200"
                    : "bg-emerald-50 text-emerald-800 border border-emerald-200"
                }`}
              >
                {message.text}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1C1917] py-3.5 text-sm font-medium text-[#FAF8F5] active:scale-[0.99] disabled:opacity-50 transition"
            >
              {loading ? (
                "Working..."
              ) : mode === "magic" ? (
                otpSent && otpCode.trim().length >= 6 ? (
                  <>
                    Verify Code <ArrowRight className="h-4 w-4" />
                  </>
                ) : (
                  <>
                    Send Sign-In Link <ArrowRight className="h-4 w-4" />
                  </>
                )
              ) : mode === "reset" ? (
                <>
                  Send Reset Email <ArrowRight className="h-4 w-4" />
                </>
              ) : mode === "signup" ? (
                <>
                  Create Account <ArrowRight className="h-4 w-4" />
                </>
              ) : (
                <>
                  Enter Studio <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        </div>

        <div className="mt-5 flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={() => setInstallOpen(true)}
            className="inline-flex items-center gap-2 rounded-full border border-[#E2DAD0] bg-white px-4 py-2 text-xs font-medium text-[#1C1917] shadow-xs active:scale-[0.98]"
          >
            <Smartphone className="h-3.5 w-3.5 text-[#9A4A24]" />
            Add to iPhone Home Screen &amp; Share Link
          </button>
          <div className="flex items-center justify-center gap-2 text-xs text-[#8C8378]">
            <Sparkles className="h-3.5 w-3.5 text-[#9A4A24]" />
            <span>Private per-user closet on Supabase · Gemini Vision &amp; Nano Banana 3</span>
          </div>
        </div>
      </div>

      <InstallShareModal open={installOpen} onClose={() => setInstallOpen(false)} />
    </div>
  );
}
