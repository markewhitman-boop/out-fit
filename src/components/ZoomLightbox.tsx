import { useEffect, useRef, useState } from "react";
import { X, ZoomIn, ZoomOut, RotateCcw, Download } from "lucide-react";
import { getSignedMediaUrl } from "../lib/supabase";
import { shareOrDownloadImage } from "../lib/imageUtils";

interface AngleItem {
  id: string;
  label: string;
  imagePath: string;
}

interface ZoomLightboxProps {
  open: boolean;
  imagePath: string | null;
  title: string;
  subtitle?: string;
  angles?: AngleItem[];
  activeAngleId?: string;
  onSelectAngle?: (id: string) => void;
  onClose: () => void;
}

export function ZoomLightbox({
  open,
  imagePath,
  title,
  subtitle,
  angles,
  activeAngleId,
  onSelectAngle,
  onClose,
}: ZoomLightboxProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  // Touch & pointer gesture refs
  const draggingRef = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0, ox: 0, oy: 0 });
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartScaleRef = useRef(1);
  const lastTapRef = useRef(0);

  useEffect(() => {
    if (!open || !imagePath) return;
    let active = true;
    getSignedMediaUrl(imagePath).then((u) => {
      if (active) setUrl(u);
    });
    return () => {
      active = false;
    };
  }, [open, imagePath]);

  useEffect(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, [imagePath, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !imagePath) return null;

  function clampScale(next: number) {
    return Math.min(5, Math.max(1, Number(next.toFixed(2))));
  }

  function applyZoom(next: number) {
    const s = clampScale(next);
    setScale(s);
    if (s <= 1.01) setOffset({ x: 0, y: 0 });
  }

  function handleTouchStart(e: React.TouchEvent) {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDistRef.current = Math.hypot(dx, dy);
      pinchStartScaleRef.current = scale;
      draggingRef.current = false;
    } else if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTapRef.current < 280) {
        // Double-tap to zoom in/out
        applyZoom(scale > 1.2 ? 1 : 2.5);
        lastTapRef.current = 0;
        return;
      }
      lastTapRef.current = now;
      if (scale > 1) {
        draggingRef.current = true;
        dragStartRef.current = {
          x: e.touches[0].clientX,
          y: e.touches[0].clientY,
          ox: offset.x,
          oy: offset.y,
        };
      }
    }
  }

  function handleTouchMove(e: React.TouchEvent) {
    if (e.touches.length === 2 && pinchStartDistRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const ratio = dist / pinchStartDistRef.current;
      applyZoom(pinchStartScaleRef.current * ratio);
    } else if (e.touches.length === 1 && draggingRef.current && scale > 1) {
      const dx = e.touches[0].clientX - dragStartRef.current.x;
      const dy = e.touches[0].clientY - dragStartRef.current.y;
      setOffset({
        x: dragStartRef.current.ox + dx,
        y: dragStartRef.current.oy + dy,
      });
    }
  }

  function handleTouchEnd(e: React.TouchEvent) {
    if (e.touches.length < 2) pinchStartDistRef.current = null;
    if (e.touches.length === 0) draggingRef.current = false;
  }

  function handleMouseDown(e: React.MouseEvent) {
    if (scale <= 1) return;
    e.preventDefault();
    draggingRef.current = true;
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      ox: offset.x,
      oy: offset.y,
    };
  }

  function handleMouseMove(e: React.MouseEvent) {
    if (!draggingRef.current) return;
    setOffset({
      x: dragStartRef.current.ox + (e.clientX - dragStartRef.current.x),
      y: dragStartRef.current.oy + (e.clientY - dragStartRef.current.y),
    });
  }

  function handleMouseUp() {
    draggingRef.current = false;
  }

  function handleWheel(e: React.WheelEvent) {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.35 : -0.35;
    applyZoom(scale + delta);
  }

  async function handleDownload() {
    if (!url) return;
    const safeName = `${(title || "outfit-render").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.jpg`;
    await shareOrDownloadImage(url, safeName);
  }

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-[#110F0E]/96 text-[#FAF8F5] backdrop-blur-md">
      {/* Top Bar */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 safe-top">
        <div className="min-w-0 pr-3">
          <div className="truncate font-editorial text-base text-white">{title}</div>
          <div className="text-[11px] text-white/60">
            {subtitle || "Pinch or double-tap to zoom · drag to inspect details"}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownload}
            aria-label="Save or share photo"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <Download className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close zoom view"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Interactive Zoom Stage */}
      <div
        className={`relative flex-1 overflow-hidden flex items-center justify-center touch-none select-none ${
          scale > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"
        }`}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onWheel={handleWheel}
        onDoubleClick={() => applyZoom(scale > 1.2 ? 1 : 2.5)}
      >
        {url ? (
          <img
            src={url}
            alt={title}
            draggable={false}
            style={{
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
              transition: draggingRef.current || pinchStartDistRef.current ? "none" : "transform 140ms ease-out",
            }}
            className="max-h-full max-w-full object-contain will-change-transform"
          />
        ) : (
          <div className="text-xs text-white/60 animate-pulse">Loading high-res render...</div>
        )}
      </div>

      {/* Bottom Controls: Angle Switcher + Zoom Bar */}
      <div className="border-t border-white/10 bg-[#110F0E]/90 px-4 py-3 space-y-2.5 safe-bottom">
        {angles && angles.length > 1 && onSelectAngle && (
          <div className="flex justify-center gap-1.5 overflow-x-auto no-scrollbar">
            {angles.map((a) => {
              const active = a.id === activeAngleId;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => onSelectAngle(a.id)}
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
                    active
                      ? "bg-[#C86D3B] text-white"
                      : "bg-white/10 text-white/80 hover:bg-white/20"
                  }`}
                >
                  {a.label}
                </button>
              );
            })}
          </div>
        )}

        <div className="mx-auto flex max-w-sm items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => applyZoom(scale - 0.5)}
            disabled={scale <= 1}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white disabled:opacity-35"
            aria-label="Zoom out"
          >
            <ZoomOut className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-1.5">
            {[1, 2, 3, 4].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => applyZoom(preset)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  Math.abs(scale - preset) < 0.25
                    ? "bg-white text-[#1C1917]"
                    : "bg-white/10 text-white/80"
                }`}
              >
                {preset}x
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => applyZoom(scale + 0.5)}
            disabled={scale >= 5}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white disabled:opacity-35"
            aria-label="Zoom in"
          >
            <ZoomIn className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => applyZoom(1)}
            disabled={scale === 1 && offset.x === 0 && offset.y === 0}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white disabled:opacity-35"
            aria-label="Reset zoom"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
