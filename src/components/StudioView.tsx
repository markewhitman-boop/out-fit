import { useEffect, useMemo, useState } from "react";
import {
  Sparkles,
  Wand2,
  User,
  Sliders,
  Plus,
  X,
  Check,
  Bookmark,
  Download,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Sun,
  Shirt,
  MapPin,
  Search,
  Layers,
  ZoomIn,
  RotateCw,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  BACKGROUND_PRESETS,
  CAMERA_ANGLES,
  FIT_PRESETS,
  FRAMING_PRESETS,
  LIGHTING_PRESETS,
  OCCASION_PRESETS,
  STYLING_OPTIONS,
  type Garment,
  type ImageModelId,
  type ImageSizeId,
  type Outfit,
  type OutfitRender,
  type Person,
  type RecommendedOutfit,
} from "../types/outfit";
import { getSignedMediaUrl, invokeOutfitFunction, supabase } from "../lib/supabase";
import { shareOrDownloadImage } from "../lib/imageUtils";
import { MediaImage } from "./MediaImage";
import { ZoomLightbox } from "./ZoomLightbox";

export interface StudioSeed {
  outfit?: Outfit;
  anchorGarmentId?: string;
}

interface StudioViewProps {
  userId: string;
  people: Person[];
  garments: Garment[];
  renders: OutfitRender[];
  storageLocations: string[];
  defaultModel: ImageModelId;
  defaultSize: ImageSizeId;
  seed: StudioSeed | null;
  onClearSeed: () => void;
  onRefresh: () => Promise<void>;
  onGoToPeople: () => void;
}

export function StudioView({
  userId,
  people,
  garments,
  renders,
  storageLocations,
  defaultModel,
  defaultSize,
  seed,
  onClearSeed,
  onRefresh,
  onGoToPeople,
}: StudioViewProps) {
  const activePeople = useMemo(() => people.filter((p) => !p.archived), [people]);
  const activeGarments = useMemo(
    () => garments.filter((g) => g.availability !== "archived"),
    [garments],
  );
  const garmentById = useMemo(() => new Map(garments.map((g) => [g.id, g])), [garments]);

  const [mode, setMode] = useState<"stylist" | "manual">("stylist");
  const [selectedPersonId, setSelectedPersonId] = useState<string>("");

  // AI Stylist state
  const [occasion, setOccasion] = useState("Date Night");
  const [customOccasion, setCustomOccasion] = useState("");
  const [showStylistOptions, setShowStylistOptions] = useState(false);
  const [weather, setWeather] = useState("");
  const [vibe, setVibe] = useState("");
  const [excludeUnavailable, setExcludeUnavailable] = useState(true);
  const [filterLocations, setFilterLocations] = useState<string[]>([]);
  const [recommending, setRecommending] = useState(false);
  const [recommendError, setRecommendError] = useState<string | null>(null);
  const [recommendations, setRecommendations] = useState<RecommendedOutfit[]>([]);
  const [gapNote, setGapNote] = useState("");

  // Active Outfit Workbench state (editable at any time)
  const [activeOutfitId, setActiveOutfitId] = useState<string | null>(null);
  const [outfitTitle, setOutfitTitle] = useState("Custom Look");
  const [outfitSource, setOutfitSource] = useState<"ai_recommended" | "manual">("manual");
  const [stylingRationale, setStylingRationale] = useState("");
  const [stylingTips, setStylingTips] = useState("");
  const [selectedGarmentIds, setSelectedGarmentIds] = useState<string[]>([]);

  // Visualization Controls (editable at any time)
  const [showControls, setShowControls] = useState(false);
  const [lighting, setLighting] = useState(LIGHTING_PRESETS[0]);
  const [fitPreset, setFitPreset] = useState(FIT_PRESETS[0]);
  const [stylingOptions, setStylingOptions] = useState<string[]>([]);
  const [background, setBackground] = useState(BACKGROUND_PRESETS[0]);
  const [framing, setFraming] = useState(FRAMING_PRESETS[0]);
  const [cameraAngle, setCameraAngle] = useState<string>(CAMERA_ANGLES[0].id);
  const [customInstruction, setCustomInstruction] = useState("");
  const [modelId, setModelId] = useState<ImageModelId>(defaultModel);
  const [imageSize, setImageSize] = useState<ImageSizeId>(defaultSize);
  const [zoomOpen, setZoomOpen] = useState(false);

  // Render state
  const [rendering, setRendering] = useState(false);
  const [renderModeLabel, setRenderModeLabel] = useState("");
  const [renderError, setRenderError] = useState<string | null>(null);
  const [sessionRenders, setSessionRenders] = useState<OutfitRender[]>([]);
  const [activeRenderId, setActiveRenderId] = useState<string | null>(null);
  const [savingLook, setSavingLook] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  // Wardrobe picker modal
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState("");

  // Sync default person
  useEffect(() => {
    if (!selectedPersonId && activePeople.length > 0) {
      const def = activePeople.find((p) => p.is_default) || activePeople[0];
      setSelectedPersonId(def.id);
      if (def.default_fit_preference) setFitPreset(def.default_fit_preference);
    }
  }, [activePeople, selectedPersonId]);

  useEffect(() => {
    setModelId(defaultModel);
    setImageSize(defaultSize);
  }, [defaultModel, defaultSize]);

  // Apply seed when jumping from Closet ("Try On With This") or Looks ("Modify / Re-Render")
  useEffect(() => {
    if (!seed) return;
    if (seed.outfit) {
      const o = seed.outfit;
      setMode("manual");
      setActiveOutfitId(o.id);
      if (o.person_id) setSelectedPersonId(o.person_id);
      setOutfitTitle(o.title);
      setOccasion(o.occasion);
      setCustomOccasion("");
      setOutfitSource(o.source);
      setSelectedGarmentIds(o.garment_ids);
      setStylingRationale(o.styling_rationale || "");
      setStylingTips(o.styling_tips || "");
      setLighting(o.lighting_preset || LIGHTING_PRESETS[0]);
      setFitPreset(o.fit_preset || FIT_PRESETS[0]);
      setStylingOptions(o.styling_options || []);
      setBackground(o.background_preset || BACKGROUND_PRESETS[0]);
      setFraming(o.framing_preset || FRAMING_PRESETS[0]);
      setCustomInstruction(o.custom_prompt_notes || "");
      const matchingRenders = renders.filter((r) => r.outfit_id === o.id);
      setSessionRenders(matchingRenders);
      setActiveRenderId(o.cover_render_id || matchingRenders[0]?.id || null);
      setShowControls(true);
    } else if (seed.anchorGarmentId) {
      const g = garmentById.get(seed.anchorGarmentId);
      setSelectedGarmentIds((prev) =>
        prev.includes(seed.anchorGarmentId!) ? prev : [...prev, seed.anchorGarmentId!],
      );
      if (g) {
        setOutfitTitle(`Styled Around ${g.title}`);
      }
      setMode("stylist");
    }
    onClearSeed();
  }, [seed, garmentById, renders, onClearSeed]);

  const selectedPerson = activePeople.find((p) => p.id === selectedPersonId) ?? null;

  const selectedGarments = useMemo(
    () =>
      selectedGarmentIds
        .map((id) => garmentById.get(id))
        .filter((g): g is Garment => Boolean(g)),
    [selectedGarmentIds, garmentById],
  );

  const activeRender = useMemo(() => {
    if (!activeRenderId) return sessionRenders[0] ?? null;
    return sessionRenders.find((r) => r.id === activeRenderId) ?? sessionRenders[0] ?? null;
  }, [activeRenderId, sessionRenders]);

  // Map each orbital angle to its latest render in this session for instant rotation
  const renderByAngle = useMemo(() => {
    const map = new Map<string, OutfitRender>();
    for (const r of sessionRenders) {
      const ang = r.camera_angle || CAMERA_ANGLES[0].id;
      if (!map.has(ang)) map.set(ang, r);
    }
    return map;
  }, [sessionRenders]);

  const generatedAngleList = useMemo(
    () =>
      CAMERA_ANGLES.filter((a) => renderByAngle.has(a.id)).map((a) => ({
        id: a.id,
        label: a.short,
        render: renderByAngle.get(a.id)!,
      })),
    [renderByAngle],
  );

  function stepAngle(direction: -1 | 1) {
    if (generatedAngleList.length < 2 || !activeRender) return;
    const currentAngle = activeRender.camera_angle || CAMERA_ANGLES[0].id;
    const idx = generatedAngleList.findIndex((a) => a.id === currentAngle);
    const nextIdx =
      idx === -1
        ? 0
        : (idx + direction + generatedAngleList.length) % generatedAngleList.length;
    const next = generatedAngleList[nextIdx];
    setActiveRenderId(next.render.id);
    setCameraAngle(next.id);
  }

  function toggleGarment(id: string) {
    setSelectedGarmentIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 8) return prev;
      return [...prev, id];
    });
  }

  function toggleStylingOption(opt: string) {
    setStylingOptions((prev) =>
      prev.includes(opt) ? prev.filter((x) => x !== opt) : [...prev, opt],
    );
  }

  function toggleFilterLocation(loc: string) {
    setFilterLocations((prev) =>
      prev.includes(loc) ? prev.filter((x) => x !== loc) : [...prev, loc],
    );
  }

  async function handleRecommend() {
    setRecommending(true);
    setRecommendError(null);
    setGapNote("");
    try {
      const effectiveOccasion = customOccasion.trim() || occasion;
      const res = await invokeOutfitFunction<{
        outfits: RecommendedOutfit[];
        wardrobe_gap_note: string;
      }>("outfit-recommend", {
        person_id: selectedPersonId || null,
        occasion: effectiveOccasion,
        weather: weather.trim(),
        vibe: vibe.trim(),
        exclude_unavailable: excludeUnavailable,
        storage_locations: filterLocations,
        anchor_garment_ids: selectedGarmentIds,
        count: 3,
      });

      setRecommendations(res.outfits ?? []);
      setGapNote(res.wardrobe_gap_note ?? "");

      if (res.outfits && res.outfits.length > 0) {
        loadRecommendation(res.outfits[0]);
      }
    } catch (err) {
      setRecommendError(err instanceof Error ? err.message : "Could not generate recommendations");
    } finally {
      setRecommending(false);
    }
  }

  function loadRecommendation(rec: RecommendedOutfit) {
    setActiveOutfitId(null);
    setOutfitTitle(rec.title);
    setOutfitSource("ai_recommended");
    setSelectedGarmentIds(rec.garment_ids);
    setStylingRationale(rec.styling_rationale);
    setStylingTips(rec.styling_tips);
    setLighting(rec.suggested_lighting || LIGHTING_PRESETS[0]);
    setFitPreset(rec.suggested_fit || FIT_PRESETS[0]);
    setStylingOptions(rec.suggested_styling_options || []);
    setBackground(rec.suggested_background || BACKGROUND_PRESETS[0]);
    setSaveFeedback(null);
  }

  async function handleRender(refineExisting: boolean, targetAngle?: string) {
    if (!selectedPerson) {
      setRenderError("Add and select a person with a reference photo first.");
      return;
    }
    if (!selectedPerson.primary_photo_path) {
      setRenderError(`Upload a reference photo for ${selectedPerson.name} in the People tab first.`);
      return;
    }
    if (selectedGarmentIds.length === 0) {
      setRenderError("Pick at least one garment from your closet to try on.");
      return;
    }

    const effectiveAngle = targetAngle || cameraAngle || CAMERA_ANGLES[0].id;
    if (targetAngle) setCameraAngle(targetAngle);

    setRendering(true);
    setRenderError(null);
    setSaveFeedback(null);
    setRenderModeLabel(
      targetAngle
        ? `Rotating view to ${targetAngle}...`
        : refineExisting
          ? "Refining lighting, fit & styling on previous render..."
          : `Dressing ${selectedPerson.name} with ${modelId === "gemini-nano-banana-3" ? "Nano Banana 3" : "Nano Banana 2.1"}...`,
    );

    // For angle rotations, anchor on the Front render (if available) to prevent drift across turns
    const anchorRender =
      targetAngle && renderByAngle.get(CAMERA_ANGLES[0].id)
        ? renderByAngle.get(CAMERA_ANGLES[0].id)!
        : activeRender;

    try {
      const res = await invokeOutfitFunction<{
        render: OutfitRender;
        signed_url: string | null;
      }>("outfit-visualize", {
        person_id: selectedPerson.id,
        garment_ids: selectedGarmentIds,
        outfit_id: activeOutfitId,
        model: modelId,
        image_size: imageSize,
        camera_angle: effectiveAngle,
        lighting_preset: lighting,
        fit_preset: fitPreset,
        styling_options: stylingOptions,
        background_preset: background,
        framing_preset: framing,
        custom_instruction: customInstruction.trim(),
        refine_render_id: refineExisting && anchorRender ? anchorRender.id : null,
      });

      if (res.render) {
        setSessionRenders((prev) => [res.render, ...prev.filter((r) => r.id !== res.render.id)]);
        setActiveRenderId(res.render.id);
      }
      await onRefresh();
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : "Virtual try-on failed");
    } finally {
      setRendering(false);
      setRenderModeLabel("");
    }
  }

  async function handleSaveLook() {
    if (selectedGarmentIds.length === 0) return;
    setSavingLook(true);
    setSaveFeedback(null);
    try {
      const effectiveOccasion = customOccasion.trim() || occasion;
      const payload = {
        user_id: userId,
        person_id: selectedPersonId || null,
        title: outfitTitle.trim() || `${effectiveOccasion} Look`,
        occasion: effectiveOccasion,
        source: outfitSource,
        garment_ids: selectedGarmentIds,
        styling_rationale: stylingRationale || null,
        styling_tips: stylingTips || null,
        lighting_preset: lighting,
        fit_preset: fitPreset,
        styling_options: stylingOptions,
        background_preset: background,
        framing_preset: framing,
        custom_prompt_notes: customInstruction.trim() || null,
        cover_render_id: activeRender?.id ?? null,
      };

      let savedId = activeOutfitId;
      if (activeOutfitId) {
        const { error } = await supabase
          .from("outfits")
          .update(payload)
          .eq("id", activeOutfitId);
        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from("outfits")
          .insert(payload)
          .select("id")
          .single();
        if (error) throw error;
        savedId = data.id;
        setActiveOutfitId(savedId);
      }

      // Attach any unlinked session renders to this saved outfit
      if (savedId && sessionRenders.length > 0) {
        const unlinkedIds = sessionRenders.filter((r) => !r.outfit_id).map((r) => r.id);
        if (unlinkedIds.length > 0) {
          await supabase
            .from("outfit_renders")
            .update({ outfit_id: savedId })
            .in("id", unlinkedIds);
        }
      }

      await onRefresh();
      setSaveFeedback("Saved to Looks");
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : "Could not save outfit");
    } finally {
      setSavingLook(false);
    }
  }

  async function handleShareActiveRender() {
    if (!activeRender) return;
    const url = await getSignedMediaUrl(activeRender.image_path);
    if (!url) return;
    const safeName = `${(outfitTitle || "outfit").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.jpg`;
    await shareOrDownloadImage(url, safeName);
  }

  const pickerFiltered = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return activeGarments.filter((g) => {
      if (!q) return true;
      return [g.title, g.category, g.subcategory, g.primary_color, g.brand, g.storage_location]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [activeGarments, pickerSearch]);

  return (
    <div className="pb-28">
      {/* Top Studio Header */}
      <div className="sticky top-0 z-20 border-b border-[#E8E2D9] bg-[#FAF8F5]/95 backdrop-blur-md px-4 pt-3 pb-3">
        <div className="mx-auto max-w-5xl">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h1 className="font-editorial text-2xl text-[#1C1917] leading-tight">
                Try-On Studio
              </h1>
              <p className="text-xs text-[#6B645C]">
                Dress yourself or others from your real closet
              </p>
            </div>
            <div className="flex rounded-full border border-[#E2DAD0] bg-white p-0.5">
              <button
                type="button"
                onClick={() => setMode("stylist")}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  mode === "stylist"
                    ? "bg-[#1C1917] text-[#FAF8F5]"
                    : "text-[#6B645C]"
                }`}
              >
                AI Stylist
              </button>
              <button
                type="button"
                onClick={() => setMode("manual")}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  mode === "manual"
                    ? "bg-[#1C1917] text-[#FAF8F5]"
                    : "text-[#6B645C]"
                }`}
              >
                Mix & Match
              </button>
            </div>
          </div>

          {/* Person Selector Strip */}
          <div className="mt-3 flex items-center gap-2 overflow-x-auto no-scrollbar">
            {activePeople.length === 0 ? (
              <button
                type="button"
                onClick={onGoToPeople}
                className="flex items-center gap-2 rounded-full border border-dashed border-[#9A4A24] bg-[#9A4A24]/8 px-3.5 py-2 text-xs font-medium text-[#9A4A24]"
              >
                <User className="h-3.5 w-3.5" />
                Upload a photo of yourself or someone else to start trying on →
              </button>
            ) : (
              activePeople.map((p) => {
                const active = p.id === selectedPersonId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedPersonId(p.id);
                      if (p.default_fit_preference) setFitPreset(p.default_fit_preference);
                    }}
                    className={`flex shrink-0 items-center gap-2 rounded-full border pl-1.5 pr-3.5 py-1 text-xs font-medium transition ${
                      active
                        ? "border-[#1C1917] bg-[#1C1917] text-[#FAF8F5]"
                        : "border-[#E2DAD0] bg-white text-[#1C1917]"
                    }`}
                  >
                    <div className="h-7 w-7 overflow-hidden rounded-full bg-[#EFEAE2]">
                      {p.primary_photo_path ? (
                        <MediaImage
                          path={p.primary_photo_path}
                          alt={p.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[#8C8378]">
                          <User className="h-3.5 w-3.5" />
                        </div>
                      )}
                    </div>
                    <span>{p.name}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-5xl px-4 pt-4 space-y-4">
        {/* AI STYLIST PANEL */}
        {mode === "stylist" && (
          <div className="rounded-3xl border border-[#E8E2D9] bg-white p-4 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-lg text-[#1C1917]">
                What&apos;s the occasion?
              </h2>
              <button
                type="button"
                onClick={() => setShowStylistOptions((s) => !s)}
                className="flex items-center gap-1 text-xs font-medium text-[#9A4A24]"
              >
                Options
                {showStylistOptions ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            {/* Occasion Chips */}
            <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              {OCCASION_PRESETS.map((occ) => (
                <button
                  key={occ}
                  type="button"
                  onClick={() => {
                    setOccasion(occ);
                    setCustomOccasion("");
                  }}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium border transition ${
                    !customOccasion && occasion === occ
                      ? "border-[#9A4A24] bg-[#9A4A24] text-white"
                      : "border-[#E2DAD0] bg-[#FAF8F5] text-[#4A443E]"
                  }`}
                >
                  {occ}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={customOccasion}
              onChange={(e) => setCustomOccasion(e.target.value)}
              placeholder="Or type any custom occasion (e.g. Fall apple orchard, client dinner in Boston)"
              className="w-full rounded-xl border border-[#E2DAD0] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#9A9086] focus:border-[#9A4A24] focus:bg-white focus:outline-none"
            />

            {/* Collapsible Stylist Constraints */}
            {showStylistOptions && (
              <div className="rounded-2xl bg-[#FAF8F5] p-3.5 space-y-3 border border-[#EFEAE2]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                      Weather / Temp
                    </label>
                    <input
                      type="text"
                      value={weather}
                      onChange={(e) => setWeather(e.target.value)}
                      placeholder="e.g. Crisp 52°F, breezy, rainy"
                      className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                      Vibe / Style Direction
                    </label>
                    <input
                      type="text"
                      value={vibe}
                      onChange={(e) => setVibe(e.target.value)}
                      placeholder="e.g. Sharp classic, relaxed coastal"
                      className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-[#4A443E]">
                  <input
                    type="checkbox"
                    checked={excludeUnavailable}
                    onChange={(e) => setExcludeUnavailable(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#9A4A24]"
                  />
                  Ready-to-wear only (exclude Laundry, Tailor & Seasonal Stored)
                </label>

                <div>
                  <div className="text-[11px] font-medium text-[#6B645C] mb-1.5">
                    Limit to specific storage locations (leave blank for all):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {storageLocations.map((loc) => {
                      const active = filterLocations.includes(loc);
                      return (
                        <button
                          key={loc}
                          type="button"
                          onClick={() => toggleFilterLocation(loc)}
                          className={`rounded-full px-2.5 py-1 text-[11px] border transition ${
                            active
                              ? "border-[#1C1917] bg-[#1C1917] text-white"
                              : "border-[#E2DAD0] bg-white text-[#6B645C]"
                          }`}
                        >
                          {loc}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {recommendError && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                {recommendError}
              </div>
            )}

            <button
              type="button"
              disabled={recommending || activeGarments.length === 0}
              onClick={handleRecommend}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1C1917] py-3 text-sm font-medium text-[#FAF8F5] disabled:opacity-50 active:scale-[0.99] transition"
            >
              <Sparkles className={`h-4 w-4 ${recommending ? "animate-spin" : ""}`} />
              <span>
                {recommending
                  ? "Styling outfits from your wardrobe..."
                  : selectedGarmentIds.length > 0
                    ? `Generate Outfits Including ${selectedGarmentIds.length} Selected Piece${selectedGarmentIds.length > 1 ? "s" : ""}`
                    : "Recommend Outfits From My Closet"}
              </span>
            </button>

            {gapNote && (
              <p className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
                {gapNote}
              </p>
            )}

            {/* Recommended Outfit Cards */}
            {recommendations.length > 0 && (
              <div className="space-y-2.5 pt-1">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#8C8378]">
                  Recommended From Your Wardrobe — Tap to Try On
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  {recommendations.map((rec, idx) => {
                    const isSelected =
                      rec.title === outfitTitle &&
                      rec.garment_ids.join(",") === selectedGarmentIds.join(",");
                    return (
                      <button
                        key={`${rec.title}-${idx}`}
                        type="button"
                        onClick={() => loadRecommendation(rec)}
                        className={`rounded-2xl border p-3 text-left transition ${
                          isSelected
                            ? "border-[#9A4A24] bg-[#9A4A24]/5 ring-1 ring-[#9A4A24]"
                            : "border-[#E8E2D9] bg-[#FAF8F5] hover:bg-white"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-editorial text-sm font-semibold text-[#1C1917]">
                            {rec.title}
                          </span>
                          <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-[#6B645C] border border-[#E8E2D9]">
                            {rec.garment_ids.length} pcs
                          </span>
                        </div>
                        <div className="mt-2 flex gap-1.5 overflow-x-auto no-scrollbar">
                          {rec.garment_ids.map((id) => {
                            const g = garmentById.get(id);
                            if (!g) return null;
                            return (
                              <div
                                key={id}
                                className="h-12 w-10 shrink-0 overflow-hidden rounded-lg border border-[#E2DAD0] bg-white"
                              >
                                <MediaImage
                                  path={g.photo_path}
                                  alt={g.title}
                                  className="h-full w-full object-cover"
                                />
                              </div>
                            );
                          })}
                        </div>
                        <p className="mt-2 text-[11px] leading-relaxed text-[#4A443E] line-clamp-3">
                          {rec.styling_rationale}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TRY-ON WORKBENCH & LIVE VISUALIZATION */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Column: Selected Pieces + Modifiable Lighting/Fit/Detail Controls */}
          <div className="lg:col-span-6 space-y-4">
            {/* Selected Pieces Strip */}
            <div className="rounded-3xl border border-[#E8E2D9] bg-white p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <input
                    type="text"
                    value={outfitTitle}
                    onChange={(e) => setOutfitTitle(e.target.value)}
                    aria-label="Outfit name"
                    className="w-full font-editorial text-lg text-[#1C1917] bg-transparent border-b border-transparent focus:border-[#9A4A24] focus:outline-none"
                  />
                  <p className="text-[11px] text-[#8C8378]">
                    {selectedGarments.length} piece{selectedGarments.length === 1 ? "" : "s"} selected · swap or edit anytime
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#F3EFE8] px-3.5 py-2 text-xs font-medium text-[#1C1917] hover:bg-[#EAE3D9]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Pick / Swap
                </button>
              </div>

              {selectedGarments.length === 0 ? (
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-[#D6CEC2] bg-[#FAF8F5] py-6 text-xs font-medium text-[#6B645C]"
                >
                  <Shirt className="h-4 w-4 text-[#9A4A24]" />
                  Tap to choose clothing pieces from your closet
                </button>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {selectedGarments.map((g) => (
                    <div
                      key={g.id}
                      className="relative flex items-center gap-2 rounded-xl border border-[#EFEAE2] bg-[#FAF8F5] p-1.5 pr-7"
                    >
                      <div className="h-12 w-10 shrink-0 overflow-hidden rounded-lg bg-white">
                        <MediaImage
                          path={g.photo_path}
                          alt={g.title}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-[11px] font-semibold text-[#1C1917]">
                          {g.title}
                        </div>
                        <div className="flex items-center gap-1 text-[10px] text-[#8C8378] truncate">
                          <MapPin className="h-2.5 w-2.5 shrink-0 text-[#9A4A24]" />
                          <span className="truncate">{g.storage_location}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove ${g.title}`}
                        onClick={() => toggleGarment(g.id)}
                        className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-white text-[#6B645C] shadow-xs"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {stylingTips && (
                <div className="rounded-xl bg-[#FAF8F5] px-3 py-2 text-xs text-[#4A443E] leading-relaxed">
                  <span className="font-semibold text-[#9A4A24]">Stylist Tip: </span>
                  {stylingTips}
                </div>
              )}
            </div>

            {/* Collapsible Lighting, Fit, Styling & AI Engine Controls */}
            <div className="rounded-3xl border border-[#E8E2D9] bg-white shadow-xs overflow-hidden">
              <button
                type="button"
                onClick={() => setShowControls((s) => !s)}
                className="flex w-full items-center justify-between px-4 py-3.5 text-left"
              >
                <div className="flex items-center gap-2">
                  <Sliders className="h-4 w-4 text-[#9A4A24]" />
                  <div>
                    <div className="text-sm font-semibold text-[#1C1917]">
                      Lighting, Fit & Visualization Controls
                    </div>
                    <div className="text-[11px] text-[#6B645C]">
                      {lighting} · {fitPreset} · {modelId === "gemini-nano-banana-3" ? "Nano Banana 3" : "Nano Banana 2.1"} ({imageSize})
                    </div>
                  </div>
                </div>
                {showControls ? (
                  <ChevronUp className="h-4 w-4 text-[#6B645C]" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-[#6B645C]" />
                )}
              </button>

              {showControls && (
                <div className="border-t border-[#EFEAE2] p-4 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="flex items-center gap-1 text-[11px] font-medium text-[#6B645C] mb-1">
                        <Sun className="h-3 w-3 text-[#9A4A24]" /> Lighting
                      </label>
                      <select
                        value={lighting}
                        onChange={(e) => setLighting(e.target.value)}
                        className="w-full rounded-xl border border-[#E2DAD0] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1C1917]"
                      >
                        {LIGHTING_PRESETS.map((l) => (
                          <option key={l} value={l}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                        Fit & Drape
                      </label>
                      <select
                        value={fitPreset}
                        onChange={(e) => setFitPreset(e.target.value)}
                        className="w-full rounded-xl border border-[#E2DAD0] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1C1917]"
                      >
                        {FIT_PRESETS.map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                        Setting / Background
                      </label>
                      <select
                        value={background}
                        onChange={(e) => setBackground(e.target.value)}
                        className="w-full rounded-xl border border-[#E2DAD0] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1C1917]"
                      >
                        {BACKGROUND_PRESETS.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                        Camera Framing
                      </label>
                      <select
                        value={framing}
                        onChange={(e) => setFraming(e.target.value)}
                        className="w-full rounded-xl border border-[#E2DAD0] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1C1917]"
                      >
                        {FRAMING_PRESETS.map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                        Camera Angle
                      </label>
                      <select
                        value={cameraAngle}
                        onChange={(e) => setCameraAngle(e.target.value)}
                        className="w-full rounded-xl border border-[#E2DAD0] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1C1917]"
                      >
                        {CAMERA_ANGLES.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.id}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Styling Details multi-select pills */}
                  <div>
                    <label className="block text-[11px] font-medium text-[#6B645C] mb-1.5">
                      Styling Details (tap any to toggle)
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {STYLING_OPTIONS.map((opt) => {
                        const active = stylingOptions.includes(opt);
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => toggleStylingOption(opt)}
                            className={`rounded-full px-3 py-1 text-xs font-medium border transition ${
                              active
                                ? "border-[#9A4A24] bg-[#9A4A24] text-white"
                                : "border-[#E2DAD0] bg-[#FAF8F5] text-[#4A443E]"
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Custom Fine-Tune Instruction */}
                  <div>
                    <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                      Custom Adjustments (lighting, fit, drape, pose, or details)
                    </label>
                    <textarea
                      rows={2}
                      value={customInstruction}
                      onChange={(e) => setCustomInstruction(e.target.value)}
                      placeholder='e.g. "Slightly slimmer taper on pants, warm golden sunset light from left, sleeves pushed up to forearm"'
                      className="w-full rounded-xl border border-[#E2DAD0] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1C1917] focus:border-[#9A4A24] focus:bg-white focus:outline-none"
                    />
                  </div>

                  {/* Model & Resolution Selector */}
                  <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-[#EFEAE2]">
                    <div>
                      <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                        Visualization Model
                      </label>
                      <select
                        value={modelId}
                        onChange={(e) => setModelId(e.target.value as ImageModelId)}
                        className="w-full rounded-xl border border-[#E2DAD0] bg-[#FAF8F5] px-2.5 py-2 text-xs"
                      >
                        <option value="gemini-nano-banana-3">Nano Banana 3 (Best Realism)</option>
                        <option value="gemini-nano-banana-2.1">Nano Banana 2.1 (Fast)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                        Output Quality
                      </label>
                      <select
                        value={imageSize}
                        onChange={(e) => setImageSize(e.target.value as ImageSizeId)}
                        className="w-full rounded-xl border border-[#E2DAD0] bg-[#FAF8F5] px-2.5 py-2 text-xs"
                      >
                        <option value="2K">2K High Detail</option>
                        <option value="1K">1K Fast Preview</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {renderError && (
              <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-700 leading-relaxed">
                {renderError}
              </div>
            )}

            {/* Primary Render Action(s) */}
            <div className="space-y-2">
              {activeRender && activeRender.gemini_interaction_id && activeRender.model_used === modelId ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={rendering || selectedGarmentIds.length === 0}
                    onClick={() => handleRender(true)}
                    className="flex items-center justify-center gap-2 rounded-2xl bg-[#9A4A24] py-3.5 px-4 text-sm font-medium text-white shadow-sm disabled:opacity-50 active:scale-[0.99] transition"
                  >
                    <Wand2 className={`h-4 w-4 ${rendering ? "animate-spin" : ""}`} />
                    <span>{rendering ? "Refining..." : "Refine This Render"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={rendering || selectedGarmentIds.length === 0}
                    onClick={() => handleRender(false)}
                    className="flex items-center justify-center gap-2 rounded-2xl bg-[#1C1917] py-3.5 px-4 text-sm font-medium text-[#FAF8F5] shadow-sm disabled:opacity-50 active:scale-[0.99] transition"
                  >
                    <RefreshCw className={`h-4 w-4 ${rendering ? "animate-spin" : ""}`} />
                    <span>{rendering ? "Rendering..." : "Fresh Render"}</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={rendering || selectedGarmentIds.length === 0 || !selectedPerson}
                  onClick={() => handleRender(false)}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#9A4A24] py-4 text-sm font-semibold text-white shadow-sm disabled:opacity-50 active:scale-[0.99] transition"
                >
                  <Wand2 className={`h-4 w-4 ${rendering ? "animate-spin" : ""}`} />
                  <span>
                    {rendering
                      ? renderModeLabel || "Generating photorealistic try-on..."
                      : `Dress ${selectedPerson?.name || "Person"} (${selectedGarmentIds.length} ${selectedGarmentIds.length === 1 ? "piece" : "pieces"})`}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Right Column: Photorealistic Try-On Canvas & Version History */}
          <div className="lg:col-span-6">
            <div className="rounded-3xl border border-[#E8E2D9] bg-white p-3.5 shadow-xs space-y-3">
              <div className="relative aspect-[3/4] w-full overflow-hidden rounded-2xl bg-[#F3EFE8]">
                {rendering ? (
                  <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#1C1917] text-[#FAF8F5] shadow-md">
                      <Sparkles className="h-7 w-7 animate-pulse" />
                    </div>
                    <p className="mt-4 font-editorial text-lg text-[#1C1917]">
                      Tailoring your look...
                    </p>
                    <p className="mt-1 text-xs text-[#6B645C] max-w-xs">
                      {renderModeLabel ||
                        "Matching fabric texture, natural folds, lighting, and likeness. Usually takes 15–35 seconds."}
                    </p>
                  </div>
                ) : activeRender ? (
                  <div className="relative h-full w-full group">
                    <button
                      type="button"
                      onClick={() => setZoomOpen(true)}
                      aria-label="Zoom in on render"
                      className="h-full w-full block cursor-zoom-in"
                    >
                      <MediaImage
                        path={activeRender.image_path}
                        alt={outfitTitle}
                        className="h-full w-full object-cover"
                      />
                    </button>

                    {/* Active angle pill */}
                    <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-[#1C1917]/75 px-2.5 py-1 text-[10px] font-medium text-[#FAF8F5] backdrop-blur-xs">
                      {activeRender.camera_angle || "Front (0°)"}
                    </span>

                    {/* Zoom In button */}
                    <button
                      type="button"
                      onClick={() => setZoomOpen(true)}
                      className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-[#1C1917]/80 px-3 py-1.5 text-[11px] font-medium text-[#FAF8F5] backdrop-blur-xs shadow-sm active:scale-95 transition"
                    >
                      <ZoomIn className="h-3.5 w-3.5" />
                      Zoom
                    </button>

                    {/* Left / Right quick spin arrows when 2+ angles exist */}
                    {generatedAngleList.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            stepAngle(-1);
                          }}
                          aria-label="Previous angle"
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full bg-[#1C1917]/65 text-white backdrop-blur-xs active:scale-95"
                        >
                          <ChevronLeft className="h-5 w-5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            stepAngle(1);
                          }}
                          aria-label="Next angle"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full bg-[#1C1917]/65 text-white backdrop-blur-xs active:scale-95"
                        >
                          <ChevronRight className="h-5 w-5" />
                        </button>
                      </>
                    )}
                  </div>
                ) : selectedPerson?.primary_photo_path ? (
                  <div className="relative h-full w-full">
                    <MediaImage
                      path={selectedPerson.primary_photo_path}
                      alt={selectedPerson.name}
                      className="h-full w-full object-cover opacity-55"
                    />
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/20 p-6 text-center">
                      <span className="rounded-full bg-[#1C1917]/85 px-4 py-2 text-xs font-medium text-[#FAF8F5] backdrop-blur-xs">
                        Ready to dress {selectedPerson.name}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="flex h-full flex-col items-center justify-center p-6 text-center text-[#8C8378]">
                    <Layers className="h-9 w-9 opacity-50" />
                    <p className="mt-2 text-sm font-medium text-[#4A443E]">
                      Virtual Try-On Preview
                    </p>
                    <p className="mt-1 text-xs max-w-xs">
                      Select a person and one or more clothing items, then tap Dress to generate a photorealistic render.
                    </p>
                  </div>
                )}
              </div>

              {/* Render Action Bar */}
              {activeRender && (
                <div className="space-y-3">
                  {/* Rotate / Multi-Angle Orbit Bar */}
                  <div className="rounded-2xl border border-[#EFEAE2] bg-[#FAF8F5] p-2.5 space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="flex items-center gap-1.5 font-semibold text-[#1C1917]">
                        <RotateCw className="h-3.5 w-3.5 text-[#9A4A24]" />
                        Rotate / View Angles
                      </span>
                      <span className="text-[10px] text-[#8C8378]">
                        Tap any angle to view or generate
                      </span>
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                      {CAMERA_ANGLES.map((ang) => {
                        const existing = renderByAngle.get(ang.id);
                        const isCurrent =
                          (activeRender.camera_angle || CAMERA_ANGLES[0].id) === ang.id;
                        return (
                          <button
                            key={ang.id}
                            type="button"
                            disabled={rendering}
                            onClick={() => {
                              if (existing) {
                                setActiveRenderId(existing.id);
                                setCameraAngle(ang.id);
                              } else {
                                handleRender(true, ang.id);
                              }
                            }}
                            className={`flex items-center justify-center gap-1 rounded-xl py-2 px-2 text-[11px] font-medium border transition disabled:opacity-50 ${
                              isCurrent
                                ? "border-[#9A4A24] bg-[#9A4A24] text-white"
                                : existing
                                  ? "border-[#1C1917]/25 bg-white text-[#1C1917]"
                                  : "border-dashed border-[#D6CEC2] bg-white/60 text-[#6B645C] hover:bg-white"
                            }`}
                          >
                            {existing && !isCurrent && (
                              <span className="h-1.5 w-1.5 rounded-full bg-[#9A4A24]" />
                            )}
                            <span>{ang.short}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#6B645C]">
                    <span className="rounded-full bg-[#FAF8F5] border border-[#E8E2D9] px-2.5 py-0.5">
                      {activeRender.lighting_preset}
                    </span>
                    <span className="rounded-full bg-[#FAF8F5] border border-[#E8E2D9] px-2.5 py-0.5">
                      {activeRender.fit_preset}
                    </span>
                    <span className="rounded-full bg-[#FAF8F5] border border-[#E8E2D9] px-2.5 py-0.5">
                      {activeRender.model_used === "gemini-nano-banana-3"
                        ? "Nano Banana 3"
                        : "Nano Banana 2.1"}{" "}
                      · {activeRender.image_size}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={savingLook}
                      onClick={handleSaveLook}
                      className="flex items-center justify-center gap-1.5 rounded-xl bg-[#1C1917] py-2.5 text-xs font-medium text-[#FAF8F5] disabled:opacity-50"
                    >
                      <Bookmark className="h-3.5 w-3.5" />
                      {savingLook ? "Saving..." : saveFeedback || (activeOutfitId ? "Update Look" : "Save to Looks")}
                    </button>
                    <button
                      type="button"
                      onClick={handleShareActiveRender}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-[#E2DAD0] bg-white py-2.5 text-xs font-medium text-[#1C1917]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Save / Share Photo
                    </button>
                  </div>
                </div>
              )}

              {/* Version History Strip */}
              {sessionRenders.length > 1 && (
                <div className="pt-2 border-t border-[#EFEAE2]">
                  <div className="text-[11px] font-medium text-[#6B645C] mb-2">
                    Render Versions ({sessionRenders.length}) — tap to compare or refine from
                  </div>
                  <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                    {sessionRenders.map((r, i) => {
                      const active = r.id === activeRender?.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => {
                            setActiveRenderId(r.id);
                            if (r.camera_angle) setCameraAngle(r.camera_angle);
                            if (r.lighting_preset) setLighting(r.lighting_preset);
                            if (r.fit_preset) setFitPreset(r.fit_preset);
                            if (r.background_preset) setBackground(r.background_preset);
                            if (r.framing_preset) setFraming(r.framing_preset);
                            if (r.styling_options) setStylingOptions(r.styling_options);
                          }}
                          className={`relative h-20 w-16 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                            active ? "border-[#9A4A24]" : "border-transparent opacity-70 hover:opacity-100"
                          }`}
                        >
                          <MediaImage
                            path={r.image_path}
                            alt={`Version ${sessionRenders.length - i}`}
                            className="h-full w-full object-cover"
                          />
                          <span className="absolute bottom-1 right-1 rounded bg-black/65 px-1 text-[9px] text-white">
                            {CAMERA_ANGLES.find((a) => a.id === r.camera_angle)?.short || `v${sessionRenders.length - i}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Full-Screen Pinch-to-Zoom Lightbox */}
      <ZoomLightbox
        open={zoomOpen}
        imagePath={activeRender?.image_path ?? null}
        title={outfitTitle}
        subtitle={`${activeRender?.camera_angle || "Front (0°)"} · ${activeRender?.lighting_preset || lighting} · ${activeRender?.fit_preset || fitPreset}`}
        angles={generatedAngleList.map((a) => ({
          id: a.id,
          label: a.label,
          imagePath: a.render.image_path,
        }))}
        activeAngleId={activeRender?.camera_angle || CAMERA_ANGLES[0].id}
        onSelectAngle={(angleId) => {
          const found = renderByAngle.get(angleId);
          if (found) {
            setActiveRenderId(found.id);
            setCameraAngle(angleId);
          }
        }}
        onClose={() => setZoomOpen(false)}
      />

      {/* Wardrobe Picker Modal */}
      {pickerOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4">
          <div className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-t-3xl sm:rounded-3xl bg-[#FAF8F5] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E8E2D9] px-5 py-3.5">
              <div>
                <h2 className="font-editorial text-lg text-[#1C1917]">Select Wardrobe Pieces</h2>
                <p className="text-xs text-[#6B645C]">
                  {selectedGarmentIds.length} / 8 selected
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="rounded-full bg-[#1C1917] px-4 py-1.5 text-xs font-medium text-[#FAF8F5]"
              >
                Done
              </button>
            </div>

            <div className="px-4 py-3 border-b border-[#EFEAE2]">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C8378]" />
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Search by item, color, brand, location..."
                  className="w-full rounded-xl border border-[#E2DAD0] bg-white pl-9 pr-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {pickerFiltered.map((g) => {
                const checked = selectedGarmentIds.includes(g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => toggleGarment(g.id)}
                    className={`relative overflow-hidden rounded-2xl border text-left transition ${
                      checked
                        ? "border-[#9A4A24] bg-white ring-2 ring-[#9A4A24]/30"
                        : "border-[#E8E2D9] bg-white"
                    }`}
                  >
                    <div className="relative aspect-[3/4] bg-[#F3EFE8]">
                      <MediaImage
                        path={g.photo_path}
                        alt={g.title}
                        className="h-full w-full object-cover"
                      />
                      <div
                        className={`absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border ${
                          checked
                            ? "border-[#9A4A24] bg-[#9A4A24] text-white"
                            : "border-white/80 bg-black/35 text-white"
                        }`}
                      >
                        {checked && <Check className="h-3.5 w-3.5" />}
                      </div>
                      <span className="absolute bottom-1.5 left-1.5 rounded-full bg-black/65 px-2 py-0.5 text-[9px] text-white">
                        {g.storage_location}
                      </span>
                    </div>
                    <div className="p-2">
                      <div className="truncate text-xs font-semibold text-[#1C1917]">{g.title}</div>
                      <div className="truncate text-[10px] text-[#6B645C]">
                        {[g.primary_color, g.brand].filter(Boolean).join(" · ") || g.category}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
