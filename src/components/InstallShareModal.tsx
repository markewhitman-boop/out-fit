import { useState } from "react";
import { Share2, Copy, Check, Smartphone, X, QrCode, PlusSquare } from "lucide-react";

export const APP_PUBLIC_URL = "https://markewhitman-boop.github.io/out-fit/";

interface InstallShareModalProps {
  open: boolean;
  onClose: () => void;
}

export function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    Boolean(nav.standalone) ||
    window.matchMedia?.("(display-mode: standalone)").matches === true
  );
}

export function InstallShareModal({ open, onClose }: InstallShareModalProps) {
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(true);
  const [shareNote, setShareNote] = useState<string | null>(null);

  if (!open) return null;

  const standalone = isStandaloneMode();

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(APP_PUBLIC_URL);
      setCopied(true);
      setShareNote(null);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setShareNote("Copy this link manually: " + APP_PUBLIC_URL);
    }
  }

  async function handleNativeShare() {
    if (navigator.share) {
      try {
        await navigator.share({
          title: "Out·Fit — Wardrobe & Try-On Studio",
          text: "Open Out·Fit in Safari and tap Add to Home Screen.",
          url: APP_PUBLIC_URL,
        });
        return;
      } catch {
        // User dismissed native share sheet
        return;
      }
    }
    await handleCopy();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FAF8F5] p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-[#E8E2D9] pb-3">
          <div className="flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-[#9A4A24]" />
            <h2 className="font-editorial text-xl text-[#1C1917]">Save &amp; Share Out·Fit</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E2DAD0] bg-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Home Screen Icon Preview */}
        <div className="flex items-center gap-4 rounded-2xl border border-[#E8E2D9] bg-white p-4">
          <div className="flex flex-col items-center shrink-0">
            <img
              src="./apple-touch-icon.png"
              alt="Out·Fit iPhone App Icon"
              className="h-16 w-16 rounded-[15px] shadow-md border border-black/10"
            />
            <span className="mt-1 text-[10px] font-medium text-[#4A443E]">Out·Fit</span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-[#1C1917]">
              iPhone Home Screen Icon Ready
            </div>
            <p className="mt-0.5 text-xs text-[#6B645C] leading-relaxed">
              Sharing this link via iMessage or AirDrop shows the Out·Fit card, and saving it in Safari adds this crisp app icon.
            </p>
            {standalone && (
              <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-medium text-emerald-800">
                <Check className="h-3 w-3" /> Installed on Home Screen
              </span>
            )}
          </div>
        </div>

        {/* Shareable Link Box + Quick Actions */}
        <div className="rounded-2xl border border-[#E8E2D9] bg-white p-3.5 space-y-2.5">
          <div className="rounded-xl bg-[#FAF8F5] border border-[#EFEAE2] px-3 py-2 text-xs font-mono text-[#4A443E] break-all select-all">
            {APP_PUBLIC_URL}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleNativeShare}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-[#9A4A24] py-3 text-xs font-semibold text-white active:scale-[0.99] transition"
            >
              <Share2 className="h-4 w-4" />
              Share Link
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-[#1C1917] py-3 text-xs font-semibold text-[#FAF8F5] active:scale-[0.99] transition"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copied!" : "Copy Link"}
            </button>
          </div>
          {shareNote && <p className="text-[11px] text-[#6B645C]">{shareNote}</p>}
        </div>

        {/* 3-Step iPhone Safari Instructions */}
        {!standalone && (
          <div className="rounded-2xl border border-[#E8E2D9] bg-white p-4 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#9A4A24]">
              <PlusSquare className="h-3.5 w-3.5" />
              Add to iPhone Home Screen (Safari)
            </div>
            <ol className="space-y-2 text-xs text-[#2F2B27] leading-relaxed">
              <li className="flex gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#1C1917] text-[10px] font-semibold text-white">
                  1
                </span>
                <span>
                  Open the link above in <strong>Safari</strong> on your iPhone (not inside an in-app browser).
                </span>
              </li>
              <li className="flex gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#1C1917] text-[10px] font-semibold text-white">
                  2
                </span>
                <span>
                  Tap the <strong>Share</strong> button{" "}
                  <span className="inline-block rounded bg-[#F3EFE8] px-1.5 py-0.5 font-mono text-[11px]">
                    ↑
                  </span>{" "}
                  at the bottom of Safari.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#1C1917] text-[10px] font-semibold text-white">
                  3
                </span>
                <span>
                  Scroll down and tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
                </span>
              </li>
            </ol>
          </div>
        )}

        {/* Scannable QR Code (for opening from desktop onto iPhone instantly) */}
        <div className="rounded-2xl border border-[#E8E2D9] bg-white p-3.5">
          <button
            type="button"
            onClick={() => setShowQr((s) => !s)}
            className="flex w-full items-center justify-between text-xs font-medium text-[#1C1917]"
          >
            <span className="flex items-center gap-1.5">
              <QrCode className="h-4 w-4 text-[#9A4A24]" />
              Scan with iPhone Camera
            </span>
            <span className="text-[11px] text-[#8C8378]">{showQr ? "Hide" : "Show"}</span>
          </button>
          {showQr && (
            <div className="mt-3 flex flex-col items-center">
              <div className="rounded-2xl border border-[#EFEAE2] bg-white p-3 shadow-xs">
                <img
                  src="./qr-outfit.svg"
                  alt="QR code to open Out·Fit on iPhone"
                  className="h-44 w-44"
                />
              </div>
              <p className="mt-2 text-[11px] text-[#8C8378] text-center">
                Point your iPhone camera here to open Out·Fit in Safari
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
