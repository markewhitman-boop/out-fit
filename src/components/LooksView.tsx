import { useMemo, useState } from "react";
import { Heart, MapPin, Sparkles, Wand2, Archive, Calendar, ZoomIn } from "lucide-react";
import type { Garment, Outfit, OutfitRender, Person } from "../types/outfit";
import { supabase } from "../lib/supabase";
import { MediaImage } from "./MediaImage";
import { ZoomLightbox } from "./ZoomLightbox";

interface LooksViewProps {
  outfits: Outfit[];
  renders: OutfitRender[];
  garments: Garment[];
  people: Person[];
  onRefresh: () => Promise<void>;
  onOpenInStudio: (outfit: Outfit) => void;
}

export function LooksView({
  outfits,
  renders,
  garments,
  people,
  onRefresh,
  onOpenInStudio,
}: LooksViewProps) {
  const [filterPerson, setFilterPerson] = useState<string>("all");
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [zoomTarget, setZoomTarget] = useState<{ path: string; title: string; subtitle: string } | null>(null);

  const garmentById = useMemo(() => new Map(garments.map((g) => [g.id, g])), [garments]);
  const personById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const renderById = useMemo(() => new Map(renders.map((r) => [r.id, r])), [renders]);

  const filtered = useMemo(() => {
    return outfits.filter((o) => {
      if (o.archived) return false;
      if (filterPerson !== "all" && o.person_id !== filterPerson) return false;
      if (onlyFavorites && !o.is_favorite) return false;
      return true;
    });
  }, [outfits, filterPerson, onlyFavorites]);

  async function toggleFavorite(o: Outfit) {
    await supabase.from("outfits").update({ is_favorite: !o.is_favorite }).eq("id", o.id);
    await onRefresh();
  }

  async function archiveOutfit(o: Outfit) {
    await supabase.from("outfits").update({ archived: true }).eq("id", o.id);
    await onRefresh();
  }

  return (
    <div className="pb-28">
      <div className="sticky top-0 z-20 border-b border-[#E8E2D9] bg-[#FAF8F5]/95 backdrop-blur-md px-4 pt-3 pb-3">
        <div className="mx-auto max-w-5xl">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h1 className="font-editorial text-2xl text-[#1C1917] leading-tight">Saved Looks</h1>
              <p className="text-xs text-[#6B645C]">
                {filtered.length} saved {filtered.length === 1 ? "outfit" : "outfits"} with closet locations
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOnlyFavorites((f) => !f)}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-medium transition ${
                onlyFavorites
                  ? "border-[#9A4A24] bg-[#9A4A24] text-white"
                  : "border-[#E2DAD0] bg-white text-[#6B645C]"
              }`}
            >
              <Heart className={`h-3.5 w-3.5 ${onlyFavorites ? "fill-current" : ""}`} />
              Favorites
            </button>
          </div>

          {people.length > 1 && (
            <div className="mt-3 flex gap-1.5 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setFilterPerson("all")}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  filterPerson === "all"
                    ? "bg-[#1C1917] text-[#FAF8F5]"
                    : "border border-[#E2DAD0] bg-white text-[#6B645C]"
                }`}
              >
                Everyone
              </button>
              {people.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setFilterPerson(p.id)}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                    filterPerson === p.id
                      ? "bg-[#1C1917] text-[#FAF8F5]"
                      : "border border-[#E2DAD0] bg-white text-[#6B645C]"
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-5xl px-4 pt-4">
        {filtered.length === 0 ? (
          <div className="mt-8 rounded-3xl border border-dashed border-[#D6CEC2] bg-white/70 p-8 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F3EFE8] text-[#9A4A24]">
              <Sparkles className="h-6 w-6" />
            </div>
            <h2 className="font-editorial text-xl text-[#1C1917]">No saved looks yet</h2>
            <p className="mx-auto mt-1.5 max-w-xs text-sm text-[#6B645C]">
              Generate or build an outfit in the Studio, preview it on yourself or someone else, and save your favorites here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((o) => {
              const cover = o.cover_render_id ? renderById.get(o.cover_render_id) : null;
              const person = o.person_id ? personById.get(o.person_id) : null;
              const pieces = o.garment_ids
                .map((id) => garmentById.get(id))
                .filter((g): g is Garment => Boolean(g));

              return (
                <div
                  key={o.id}
                  className="overflow-hidden rounded-3xl border border-[#E8E2D9] bg-white shadow-xs flex flex-col"
                >
                  <div className="relative aspect-[3/4] bg-[#F3EFE8]">
                    {cover ? (
                      <button
                        type="button"
                        onClick={() =>
                          setZoomTarget({
                            path: cover.image_path,
                            title: o.title,
                            subtitle: `${cover.camera_angle || "Front (0°)"} · ${o.occasion}`,
                          })
                        }
                        className="h-full w-full block cursor-zoom-in"
                        aria-label={`Zoom ${o.title}`}
                      >
                        <MediaImage
                          path={cover.image_path}
                          alt={o.title}
                          className="h-full w-full object-cover"
                        />
                        <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-full bg-[#1C1917]/75 px-2.5 py-1 text-[10px] font-medium text-white backdrop-blur-xs">
                          <ZoomIn className="h-3 w-3" /> Zoom
                        </span>
                      </button>
                    ) : pieces[0] ? (
                      <MediaImage
                        path={pieces[0].photo_path}
                        alt={o.title}
                        className="h-full w-full object-cover opacity-85"
                      />
                    ) : null}

                    <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#1C1917]/80 px-2.5 py-1 text-[10px] font-medium text-[#FAF8F5] backdrop-blur-xs">
                        <Calendar className="h-2.5 w-2.5" />
                        {o.occasion}
                      </span>
                      {person && (
                        <span className="rounded-full bg-white/85 px-2.5 py-1 text-[10px] font-medium text-[#1C1917] backdrop-blur-xs">
                          {person.name}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleFavorite(o)}
                      className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/85 backdrop-blur-xs shadow-xs"
                    >
                      <Heart
                        className={`h-4 w-4 ${
                          o.is_favorite ? "fill-[#9A4A24] text-[#9A4A24]" : "text-[#6B645C]"
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-4 space-y-3">
                    <div>
                      <h3 className="font-editorial text-lg text-[#1C1917] leading-snug">
                        {o.title}
                      </h3>
                      <p className="mt-1 text-[11px] text-[#8C8378]">
                        {o.lighting_preset} · {o.fit_preset}
                      </p>

                      {/* Pieces & Storage Locations */}
                      <div className="mt-3 space-y-1.5">
                        {pieces.map((g) => (
                          <div
                            key={g.id}
                            className="flex items-center justify-between gap-2 rounded-xl bg-[#FAF8F5] px-2.5 py-1.5 text-xs"
                          >
                            <span className="truncate font-medium text-[#1C1917]">{g.title}</span>
                            <span className="inline-flex shrink-0 items-center gap-1 text-[10px] text-[#6B645C]">
                              <MapPin className="h-2.5 w-2.5 text-[#9A4A24]" />
                              {g.storage_location}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onOpenInStudio(o)}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1C1917] py-2.5 text-xs font-medium text-[#FAF8F5]"
                      >
                        <Wand2 className="h-3.5 w-3.5" />
                        Modify / Re-Render
                      </button>
                      <button
                        type="button"
                        onClick={() => archiveOutfit(o)}
                        aria-label="Archive look"
                        className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2DAD0] text-[#6B645C]"
                      >
                        <Archive className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ZoomLightbox
        open={Boolean(zoomTarget)}
        imagePath={zoomTarget?.path ?? null}
        title={zoomTarget?.title ?? ""}
        subtitle={zoomTarget?.subtitle}
        onClose={() => setZoomTarget(null)}
      />
    </div>
  );
}
