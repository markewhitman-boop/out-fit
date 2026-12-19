import { useState } from "react";
import { Sparkles, Lock, Mail, ArrowRight, Smartphone } from "lucide-react";
import { supabase } from "../lib/supabase";
import { InstallShareModal } from "./InstallShareModal";

export function AuthGate() {
  const [mode, setMode] = useState<"signin" | "signup" | "magic">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const [installOpen, setInstallOpen] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setLoading(true);
    try {
      if (mode === "magic") {
        const { error } = await supabase.auth.signInWithOtp({
          email: email.trim(),
          options: { emailRedirectTo: window.location.href.split("#")[0] },
        });
        if (error) throw error;
        setMessage({ type: "success", text: "Check your email for your sign-in link." });
      } else if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: window.location.href.split("#")[0] },
        });
        if (error) throw error;
        setMessage({
          type: "success",
          text: "Account created. If email confirmation is enabled, check your inbox.",
        });
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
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
            src="./apple-touch-icon.png"
            alt="Out·Fit App Icon"
            className="mx-auto mb-4 h-16 w-16 rounded-2xl shadow-md border border-black/10"
          />
          <h1 className="font-editorial text-3xl tracking-tight text-[#1C1917]">Out·Fit</h1>
          <p className="mt-1.5 text-sm text-[#6B645C]">
            Personal wardrobe archive & photorealistic try-on studio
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
                }}
                className={`rounded-xl py-2 text-xs font-medium transition ${
                  mode === tab.id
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

            {mode !== "magic" && (
              <div>
                <label className="block text-xs font-medium text-[#6B645C] mb-1.5">Password</label>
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
                <>
                  Send Sign-In Link <ArrowRight className="h-4 w-4" />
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
