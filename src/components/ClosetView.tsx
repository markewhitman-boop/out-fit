import { useMemo, useRef, useState } from "react";
import {
  Camera,
  Image as ImageIcon,
  Search,
  SlidersHorizontal,
  Sparkles,
  MapPin,
  Heart,
  X,
  RefreshCw,
  Wand2,
  Archive,
  Check,
  Tag,
  ChevronDown,
  ChevronUp,
  Plus,
  Share2,
} from "lucide-react";
import {
  AVAILABILITY_OPTIONS,
  FORMALITY_OPTIONS,
  GARMENT_CATEGORIES,
  PHOTO_SOURCE_OPTIONS,
  type Garment,
  type GarmentAvailability,
  type GarmentCategory,
  type GarmentFormality,
  type Person,
  type PhotoSourceType,
} from "../types/outfit";
import { invokeOutfitFunction, supabase, uploadOutfitMedia } from "../lib/supabase";
import { prepareUploadImage } from "../lib/imageUtils";
import { MediaImage } from "./MediaImage";
import { ZoomLightbox } from "./ZoomLightbox";

interface ClosetViewProps {
  userId: string;
  garments: Garment[];
  people: Person[];
  storageLocations: string[];
  onRefresh: () => Promise<void>;
  onStyleGarment: (garmentId: string) => void;
  onAddStorageLocation: (loc: string) => Promise<void>;
  onOpenInstallShare: () => void;
}

export function ClosetView({
  userId,
  garments,
  people,
  storageLocations,
  onRefresh,
  onStyleGarment,
  onAddStorageLocation,
  onOpenInstallShare,
}: ClosetViewProps) {
  const [search, setSearch] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [filterCategory, setFilterCategory] = useState<string>("all");
  const [filterStorage, setFilterStorage] = useState<string>("all");
  const [filterAvailability, setFilterAvailability] = useState<string>("active");
  const [onlyFavorites, setOnlyFavorites] = useState(false);

  // Add piece sheet
  const [addOpen, setAddOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [addTagFiles, setAddTagFiles] = useState<Array<{ file: File; preview: string }>>([]);
  const [addStorage, setAddStorage] = useState(storageLocations[0] || "Master Closet");
  const [addSublocation, setAddSublocation] = useState("");
  const [addSourceType, setAddSourceType] = useState<PhotoSourceType>("hanger");
  const [addHint, setAddHint] = useState("");
  const [addOwnerId, setAddOwnerId] = useState<string>("");
  const [uploading, setUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState("");
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Detail & edit modal
  const [activeGarmentId, setActiveGarmentId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [reanalyzing, setReanalyzing] = useState(false);
  const [uploadingTag, setUploadingTag] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [customLocDraft, setCustomLocDraft] = useState("");
  const [zoomTag, setZoomTag] = useState<{ path: string; title: string } | null>(null);

  // Edit form state
  const [editDraft, setEditDraft] = useState<Partial<Garment>>({});

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const libraryInputRef = useRef<HTMLInputElement>(null);
  const addTagCameraRef = useRef<HTMLInputElement>(null);
  const addTagLibraryRef = useRef<HTMLInputElement>(null);
  const detailTagCameraRef = useRef<HTMLInputElement>(null);
  const detailTagLibraryRef = useRef<HTMLInputElement>(null);

  const garmentById = useMemo(() => new Map(garments.map((g) => [g.id, g])), [garments]);

  const activeGarment = activeGarmentId ? garmentById.get(activeGarmentId) ?? null : null;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return garments.filter((g) => {
      if (filterAvailability === "active" && g.availability === "archived") return false;
      if (filterAvailability !== "active" && filterAvailability !== "all" && g.availability !== filterAvailability) {
        return false;
      }
      if (filterCategory !== "all" && g.category !== filterCategory) return false;
      if (filterStorage !== "all" && g.storage_location !== filterStorage) return false;
      if (onlyFavorites && !g.is_favorite) return false;
      if (!q) return true;
      const hay = [
        g.title,
        g.brand,
        g.primary_color,
        g.subcategory,
        g.pattern,
        g.fit,
        g.fabric,
        g.storage_location,
        g.storage_sublocation,
        ...(g.style_tags ?? []),
        ...(g.occasions ?? []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [garments, search, filterCategory, filterStorage, filterAvailability, onlyFavorites]);

  const storageCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const g of garments) {
      if (g.availability === "archived") continue;
      map.set(g.storage_location, (map.get(g.storage_location) ?? 0) + 1);
    }
    return map;
  }, [garments]);

  function openAddSheet() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    for (const t of addTagFiles) URL.revokeObjectURL(t.preview);
    setSelectedFile(null);
    setPreviewUrl(null);
    setAddTagFiles([]);
    setAddStorage(storageLocations[0] || "Master Closet");
    setAddSublocation("");
    setAddSourceType("hanger");
    setAddHint("");
    setAddOwnerId("");
    setUploadError(null);
    setUploadStage("");
    setAddOpen(true);
  }

  function handlePickTagFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    const incoming = Array.from(files).slice(0, Math.max(0, 4 - addTagFiles.length));
    if (incoming.length === 0) return;
    setAddTagFiles((prev) => [
      ...prev,
      ...incoming.map((file) => ({ file, preview: URL.createObjectURL(file) })),
    ]);
  }

  function removeAddTagFile(idx: number) {
    setAddTagFiles((prev) => {
      const target = prev[idx];
      if (target) URL.revokeObjectURL(target.preview);
      return prev.filter((_, i) => i !== idx);
    });
  }

  function handlePickFile(file: File | undefined) {
    if (!file) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setUploadError(null);
  }

  async function handleUploadAndAnalyze() {
    if (!selectedFile) {
      setUploadError("Take or select a photo of the clothing piece first.");
      return;
    }
    setUploading(true);
    setUploadError(null);
    try {
      setUploadStage("Optimizing photo...");
      const prepared = await prepareUploadImage(selectedFile, 1600, 0.88);
      const garmentId = crypto.randomUUID();

      setUploadStage("Uploading garment photo...");
      const uploaded = await uploadOutfitMedia({
        blob: prepared.blob,
        contentType: prepared.contentType,
        ext: prepared.ext,
        folder: "garments",
        entityId: garmentId,
      });
      const photoPath = uploaded.path;

      const tagPhotoPaths: string[] = [];
      for (let i = 0; i < addTagFiles.length; i++) {
        setUploadStage(`Uploading tag photo ${i + 1} of ${addTagFiles.length}...`);
        const prepTag = await prepareUploadImage(addTagFiles[i].file, 1600, 0.9);
        const upTag = await uploadOutfitMedia({
          blob: prepTag.blob,
          contentType: prepTag.contentType,
          ext: prepTag.ext,
          folder: "garments",
          entityId: garmentId,
          prefix: "tag",
        });
        tagPhotoPaths.push(upTag.path);
      }

      setUploadStage("Saving wardrobe record...");
      const { error: insErr } = await supabase.from("garments").insert({
        id: garmentId,
        user_id: userId,
        owner_person_id: addOwnerId || null,
        title: "Analyzing garment...",
        photo_path: photoPath,
        tag_photo_paths: tagPhotoPaths,
        photo_source_type: addSourceType,
        capture_hint: addHint.trim() || null,
        storage_location: addStorage,
        storage_sublocation: addSublocation.trim() || null,
        availability: addStorage === "Attic" || addStorage === "Basement Storage" ? "seasonal_stored" : addStorage.startsWith("Laundry") ? "laundry" : "available",
      });
      if (insErr) throw insErr;

      setUploadStage(
        tagPhotoPaths.length > 0
          ? "AI reading tags, care instructions, size, brand & pairings..."
          : "AI evaluating color, style, fit, maker & pairings...",
      );
      await invokeOutfitFunction("outfit-analyze-garment", {
        garment_id: garmentId,
        capture_hint: addHint.trim() || undefined,
      });

      await onRefresh();
      setAddOpen(false);
      setActiveGarmentId(garmentId);
      setEditing(false);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Could not upload or evaluate item");
    } finally {
      setUploading(false);
      setUploadStage("");
    }
  }

  function startEdit(g: Garment) {
    setEditDraft({
      title: g.title,
      category: g.category,
      subcategory: g.subcategory || "",
      primary_color: g.primary_color || "",
      pattern: g.pattern || "",
      fit: g.fit || "",
      size_label: g.size_label || "",
      brand: g.brand || "",
      fabric: g.fabric || "",
      care_instructions: g.care_instructions || "",
      formality: g.formality,
      photo_source_type: g.photo_source_type,
      capture_hint: g.capture_hint || "",
      storage_location: g.storage_location,
      storage_sublocation: g.storage_sublocation || "",
      availability: g.availability,
      owner_person_id: g.owner_person_id,
      best_pairings_general: g.best_pairings_general || "",
      user_notes: g.user_notes || "",
    });
    setDetailError(null);
    setEditing(true);
  }

  async function saveEdit() {
    if (!activeGarment) return;
    setSavingEdit(true);
    setDetailError(null);
    try {
      const brandChanged = (editDraft.brand || "") !== (activeGarment.brand || "");
      const { error } = await supabase
        .from("garments")
        .update({
          title: (editDraft.title || activeGarment.title).trim(),
          category: editDraft.category as GarmentCategory,
          subcategory: editDraft.subcategory?.trim() || null,
          primary_color: editDraft.primary_color?.trim() || null,
          pattern: editDraft.pattern?.trim() || null,
          fit: editDraft.fit?.trim() || null,
          size_label: editDraft.size_label?.trim() || null,
          brand: editDraft.brand?.trim() || null,
          brand_confidence: brandChanged
            ? editDraft.brand?.trim()
              ? "user_verified"
              : "unknown"
            : activeGarment.brand_confidence,
          fabric: editDraft.fabric?.trim() || null,
          care_instructions: editDraft.care_instructions?.trim() || null,
          formality: editDraft.formality as GarmentFormality,
          photo_source_type: editDraft.photo_source_type as PhotoSourceType,
          capture_hint: editDraft.capture_hint?.trim() || null,
          storage_location: editDraft.storage_location || "Master Closet",
          storage_sublocation: editDraft.storage_sublocation?.trim() || null,
          availability: editDraft.availability as GarmentAvailability,
          owner_person_id: editDraft.owner_person_id || null,
          best_pairings_general: editDraft.best_pairings_general?.trim() || null,
          user_notes: editDraft.user_notes?.trim() || null,
        })
        .eq("id", activeGarment.id);
      if (error) throw error;
      await onRefresh();
      setEditing(false);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : "Failed to save changes");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleQuickStorageChange(garment: Garment, newLoc: string) {
    const { error } = await supabase
      .from("garments")
      .update({ storage_location: newLoc })
      .eq("id", garment.id);
    if (!error) {
      await onRefresh();
    }
  }

  async function handleToggleFavorite(g: Garment, e?: React.MouseEvent) {
    e?.stopPropagation();
    const { error } = await supabase
      .from("garments")
      .update({ is_favorite: !g.is_favorite })
      .eq("id", g.id);
    if (!error) await onRefresh();
  }

  async function handleReanalyze(g: Garment) {
    setReanalyzing(true);
    setDetailError(null);
    try {
      await invokeOutfitFunction("outfit-analyze-garment", {
        garment_id: g.id,
        capture_hint: g.capture_hint || undefined,
      });
      await onRefresh();
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : "Re-evaluation failed");
    } finally {
      setReanalyzing(false);
    }
  }

  async function handleAddDetailTagPhotos(g: Garment, files: FileList | null) {
    if (!files || files.length === 0) return;
    const existing = g.tag_photo_paths ?? [];
    const remaining = Math.max(0, 4 - existing.length);
    if (remaining === 0) {
      setDetailError("Up to 4 tag photos are supported per garment.");
      return;
    }
    const chosen = Array.from(files).slice(0, remaining);
    setUploadingTag(true);
    setDetailError(null);
    try {
      const addedPaths: string[] = [];
      for (const file of chosen) {
        const prepared = await prepareUploadImage(file, 1600, 0.9);
        const uploaded = await uploadOutfitMedia({
          blob: prepared.blob,
          contentType: prepared.contentType,
          ext: prepared.ext,
          folder: "garments",
          entityId: g.id,
          prefix: "tag",
        });
        addedPaths.push(uploaded.path);
      }

      const nextPaths = [...existing, ...addedPaths];
      const { error: upErr } = await supabase
        .from("garments")
        .update({ tag_photo_paths: nextPaths })
        .eq("id", g.id);
      if (upErr) throw upErr;

      // Immediately re-evaluate with the newly added tag photo(s) to extract brand, size, fabric & care
      setReanalyzing(true);
      await invokeOutfitFunction("outfit-analyze-garment", {
        garment_id: g.id,
        capture_hint: g.capture_hint || undefined,
      });
      await onRefresh();
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : "Could not add tag photo");
    } finally {
      setUploadingTag(false);
      setReanalyzing(false);
    }
  }

  async function handleRemoveTagPhoto(g: Garment, pathToRemove: string) {
    const nextPaths = (g.tag_photo_paths ?? []).filter((p) => p !== pathToRemove);
    const { error } = await supabase
      .from("garments")
      .update({ tag_photo_paths: nextPaths })
      .eq("id", g.id);
    if (!error) await onRefresh();
  }

  async function handleArchive(g: Garment) {
    const nextAvail: GarmentAvailability =
      g.availability === "archived" ? "available" : "archived";
    const { error } = await supabase
      .from("garments")
      .update({ availability: nextAvail })
      .eq("id", g.id);
    if (!error) {
      await onRefresh();
      if (nextAvail === "archived") setActiveGarmentId(null);
    }
  }

  const activeFiltersCount =
    (filterCategory !== "all" ? 1 : 0) +
    (filterStorage !== "all" ? 1 : 0) +
    (filterAvailability !== "active" ? 1 : 0) +
    (onlyFavorites ? 1 : 0);

  return (
    <div className="pb-28">
      {/* Header & Actions */}
      <div className="sticky top-0 z-20 bg-[#FAF8F5]/95 backdrop-blur-md border-b border-[#E8E2D9] px-4 pt-3 pb-3">
        <div className="mx-auto max-w-5xl">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h1 className="font-editorial text-2xl text-[#1C1917] leading-tight">Closet</h1>
              <p className="text-xs text-[#6B645C]">
                {filtered.length} {filtered.length === 1 ? "piece" : "pieces"}
                {filterStorage !== "all" ? ` in ${filterStorage}` : ""}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenInstallShare}
                aria-label="Share link or add to iPhone Home Screen"
                title="Share / Add to iPhone Home Screen"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#E2DAD0] bg-white text-[#1C1917] shadow-xs active:scale-[0.97] transition"
              >
                <Share2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={openAddSheet}
                className="flex items-center gap-2 rounded-full bg-[#1C1917] px-4 py-2.5 text-sm font-medium text-[#FAF8F5] shadow-sm active:scale-[0.98] transition"
              >
                <Camera className="h-4 w-4" />
                <span>Add Piece</span>
              </button>
            </div>
          </div>

          {/* Search & Filter Toggle */}
          <div className="mt-3 flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C8378]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search color, brand, style, closet..."
                className="w-full rounded-xl border border-[#E2DAD0] bg-white pl-9 pr-3 py-2.5 text-sm text-[#1C1917] placeholder:text-[#9A9086] focus:border-[#9A4A24] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowFilters((s) => !s)}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-medium transition ${
                showFilters || activeFiltersCount > 0
                  ? "border-[#9A4A24] bg-[#9A4A24]/10 text-[#9A4A24]"
                  : "border-[#E2DAD0] bg-white text-[#1C1917]"
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span>Filter</span>
              {activeFiltersCount > 0 && (
                <span className="rounded-full bg-[#9A4A24] px-1.5 py-0.5 text-[10px] text-white">
                  {activeFiltersCount}
                </span>
              )}
              {showFilters ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          </div>

          {/* Collapsible Filter Panel */}
          {showFilters && (
            <div className="mt-3 rounded-2xl border border-[#E8E2D9] bg-white p-3.5 space-y-3 shadow-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[#6B645C] mb-1">Category</label>
                  <select
                    value={filterCategory}
                    onChange={(e) => setFilterCategory(e.target.value)}
                    className="w-full rounded-xl border border-[#E2DAD0] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1C1917]"
                  >
                    <option value="all">All Categories</option>
                    {GARMENT_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                    Storage Location
                  </label>
                  <select
                    value={filterStorage}
                    onChange={(e) => setFilterStorage(e.target.value)}
                    className="w-full rounded-xl border border-[#E2DAD0] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1C1917]"
                  >
                    <option value="all">All Locations</option>
                    {storageLocations.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc} ({storageCounts.get(loc) ?? 0})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#6B645C] mb-1">Status</label>
                  <select
                    value={filterAvailability}
                    onChange={(e) => setFilterAvailability(e.target.value)}
                    className="w-full rounded-xl border border-[#E2DAD0] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1C1917]"
                  >
                    <option value="active">Active (Excl. Archived)</option>
                    <option value="all">Everything (Incl. Archived)</option>
                    {AVAILABILITY_OPTIONS.map((a) => (
                      <option key={a.value} value={a.value}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => setOnlyFavorites((f) => !f)}
                  className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium border transition ${
                    onlyFavorites
                      ? "border-[#9A4A24] bg-[#9A4A24] text-white"
                      : "border-[#E2DAD0] bg-[#FAF8F5] text-[#6B645C]"
                  }`}
                >
                  <Heart className={`h-3.5 w-3.5 ${onlyFavorites ? "fill-current" : ""}`} />
                  Favorites Only
                </button>
                {activeFiltersCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setFilterCategory("all");
                      setFilterStorage("all");
                      setFilterAvailability("active");
                      setOnlyFavorites(false);
                    }}
                    className="text-xs font-medium text-[#9A4A24] hover:underline"
                  >
                    Reset filters
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Wardrobe Grid */}
      <div className="mx-auto max-w-5xl px-4 pt-4">
        {filtered.length === 0 ? (
          <div className="mt-8 rounded-3xl border border-dashed border-[#D6CEC2] bg-white/70 p-8 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F3EFE8] text-[#9A4A24]">
              <Camera className="h-6 w-6" />
            </div>
            <h2 className="font-editorial text-xl text-[#1C1917]">
              {garments.length === 0 ? "Start your digital wardrobe" : "No pieces match your filter"}
            </h2>
            <p className="mx-auto mt-1.5 max-w-xs text-sm text-[#6B645C]">
              {garments.length === 0
                ? "Snap a garment on a hanger, laid flat, or worn by someone else. AI identifies color, style, fit, maker, and best pairings automatically."
                : "Try clearing a filter or searching by color, brand, or storage location."}
            </p>
            {garments.length === 0 && (
              <button
                type="button"
                onClick={openAddSheet}
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#1C1917] px-5 py-3 text-sm font-medium text-[#FAF8F5]"
              >
                <Camera className="h-4 w-4" />
                Photograph First Piece
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {filtered.map((g) => (
              <div
                key={g.id}
                onClick={() => {
                  setActiveGarmentId(g.id);
                  setEditing(false);
                  setDetailError(null);
                }}
                className="group cursor-pointer overflow-hidden rounded-2xl border border-[#E8E2D9] bg-white shadow-xs hover:shadow-md transition"
              >
                <div className="relative aspect-[3/4] overflow-hidden bg-[#F3EFE8]">
                  <MediaImage
                    path={g.photo_path}
                    alt={g.title}
                    className="h-full w-full object-cover group-hover:scale-[1.02] transition duration-300"
                  />
                  {/* Favorite button */}
                  <button
                    type="button"
                    onClick={(e) => handleToggleFavorite(g, e)}
                    aria-label="Toggle favorite"
                    className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-white/85 backdrop-blur-xs text-[#1C1917] shadow-xs"
                  >
                    <Heart
                      className={`h-4 w-4 ${
                        g.is_favorite ? "fill-[#9A4A24] text-[#9A4A24]" : "text-[#6B645C]"
                      }`}
                    />
                  </button>
                  {/* Storage location badge */}
                  <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-1">
                    <span className="inline-flex max-w-full items-center gap-1 truncate rounded-full bg-[#1C1917]/80 px-2.5 py-1 text-[10px] font-medium text-[#FAF8F5] backdrop-blur-xs">
                      <MapPin className="h-2.5 w-2.5 shrink-0" />
                      <span className="truncate">{g.storage_location}</span>
                    </span>
                  </div>
                </div>
                <div className="p-2.5">
                  <div className="flex items-center gap-1.5">
                    {g.color_hex && (
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/15"
                        style={{ backgroundColor: g.color_hex }}
                      />
                    )}
                    <h3 className="truncate text-xs font-semibold text-[#1C1917]">{g.title}</h3>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-[#6B645C]">
                    {[g.brand || g.subcategory || g.category, g.fit].filter(Boolean).join(" · ")}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Piece Sheet */}
      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FAF8F5] p-5 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#E8E2D9]">
              <div>
                <h2 className="font-editorial text-xl text-[#1C1917]">Add Clothing Piece</h2>
                <p className="text-xs text-[#6B645C]">AI will evaluate color, fit, style, brand & pairings</p>
              </div>
              <button
                type="button"
                disabled={uploading}
                onClick={() => setAddOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white border border-[#E8E2D9]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Camera / Library inputs */}
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => handlePickFile(e.target.files?.[0])}
            />
            <input
              ref={libraryInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handlePickFile(e.target.files?.[0])}
            />
            <input
              ref={addTagCameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                handlePickTagFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <input
              ref={addTagLibraryRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                handlePickTagFiles(e.target.files);
                e.target.value = "";
              }}
            />

            <div className="mt-4">
              {previewUrl ? (
                <div className="relative mx-auto aspect-[3/4] max-h-64 overflow-hidden rounded-2xl border border-[#E8E2D9] bg-white">
                  <img src={previewUrl} alt="Preview" className="h-full w-full object-contain" />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => {
                      setSelectedFile(null);
                      setPreviewUrl(null);
                    }}
                    className="absolute right-2 top-2 rounded-full bg-[#1C1917]/80 px-2.5 py-1 text-xs text-white"
                  >
                    Retake
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-[#E2DAD0] bg-white py-7 text-sm font-medium text-[#1C1917] active:scale-[0.98]"
                  >
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#1C1917] text-[#FAF8F5]">
                      <Camera className="h-5 w-5" />
                    </div>
                    Take Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => libraryInputRef.current?.click()}
                    className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-[#E2DAD0] bg-white py-7 text-sm font-medium text-[#1C1917] active:scale-[0.98]"
                  >
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#F3EFE8] text-[#9A4A24]">
                      <ImageIcon className="h-5 w-5" />
                    </div>
                    Photo Library
                  </button>
                </div>
              )}
            </div>

            <div className="mt-4 space-y-3.5">
              {/* Optional Clothing Tag / Care Label Photos */}
              <div className="rounded-2xl border border-[#E8E2D9] bg-white p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1C1917]">
                      <Tag className="h-3.5 w-3.5 text-[#9A4A24]" />
                      Tag &amp; Care Label Photos (Optional)
                    </div>
                    <p className="text-[11px] text-[#8C8378]">
                      Snap neck brand tag or care label so AI reads exact brand, size, fabric % &amp; wash care
                    </p>
                  </div>
                  <span className="shrink-0 text-[10px] font-medium text-[#8C8378]">
                    {addTagFiles.length}/4
                  </span>
                </div>

                {addTagFiles.length > 0 && (
                  <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                    {addTagFiles.map((t, idx) => (
                      <div
                        key={t.preview}
                        className="relative h-18 w-18 shrink-0 overflow-hidden rounded-xl border border-[#E2DAD0] bg-[#FAF8F5]"
                      >
                        <img src={t.preview} alt={`Tag ${idx + 1}`} className="h-full w-full object-cover" />
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={() => removeAddTagFile(idx)}
                          aria-label="Remove tag photo"
                          className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#1C1917]/80 text-white"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {addTagFiles.length < 4 && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => addTagCameraRef.current?.click()}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-[#E2DAD0] bg-[#FAF8F5] py-2 text-xs font-medium text-[#1C1917]"
                    >
                      <Camera className="h-3.5 w-3.5 text-[#9A4A24]" />
                      Snap Tag Photo
                    </button>
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => addTagLibraryRef.current?.click()}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-[#E2DAD0] bg-[#FAF8F5] py-2 text-xs font-medium text-[#1C1917]"
                    >
                      <ImageIcon className="h-3.5 w-3.5 text-[#9A4A24]" />
                      Tag From Photos
                    </button>
                  </div>
                )}
              </div>

              {/* Photo Source Type */}
              <div>
                <label className="block text-xs font-medium text-[#6B645C] mb-1.5">
                  How is this item photographed?
                </label>
                <select
                  value={addSourceType}
                  onChange={(e) => setAddSourceType(e.target.value as PhotoSourceType)}
                  className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2.5 text-sm text-[#1C1917]"
                >
                  {PHOTO_SOURCE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-[#8C8378]">
                  {PHOTO_SOURCE_OPTIONS.find((o) => o.value === addSourceType)?.hint}
                </p>
              </div>

              {/* Optional focus hint (especially useful when worn by someone else) */}
              <div>
                <label className="block text-xs font-medium text-[#6B645C] mb-1">
                  Focus hint (optional — great if multiple items are in the photo)
                </label>
                <input
                  type="text"
                  value={addHint}
                  onChange={(e) => setAddHint(e.target.value)}
                  placeholder='e.g. "Only the olive waxed jacket, ignore jeans"'
                  className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2.5 text-sm text-[#1C1917]"
                />
              </div>

              {/* Storage location */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#6B645C] mb-1">
                    Stored Where?
                  </label>
                  <select
                    value={addStorage}
                    onChange={(e) => setAddStorage(e.target.value)}
                    className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2.5 text-sm text-[#1C1917]"
                  >
                    {storageLocations.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#6B645C] mb-1">
                    Specific Spot (optional)
                  </label>
                  <input
                    type="text"
                    value={addSublocation}
                    onChange={(e) => setAddSublocation(e.target.value)}
                    placeholder="e.g. Top shelf, cedar bin"
                    className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2.5 text-sm text-[#1C1917]"
                  />
                </div>
              </div>

              {people.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-[#6B645C] mb-1">
                    Belongs To (optional)
                  </label>
                  <select
                    value={addOwnerId}
                    onChange={(e) => setAddOwnerId(e.target.value)}
                    className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2.5 text-sm text-[#1C1917]"
                  >
                    <option value="">Shared / Unassigned</option>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.relationship})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {uploadError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
                  {uploadError}
                </div>
              )}

              <button
                type="button"
                disabled={!selectedFile || uploading}
                onClick={handleUploadAndAnalyze}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#9A4A24] py-3.5 text-sm font-medium text-white shadow-sm disabled:opacity-50 active:scale-[0.99] transition"
              >
                <Sparkles className={`h-4 w-4 ${uploading ? "animate-spin" : ""}`} />
                <span>{uploading ? uploadStage || "Evaluating..." : "Upload & Evaluate with AI"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Garment Detail & Full Editor Modal */}
      {activeGarment && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4">
          <div className="max-h-[93vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FAF8F5] shadow-2xl">
            {/* Top Bar */}
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E8E2D9] bg-[#FAF8F5]/95 backdrop-blur-md px-5 py-3.5">
              <div className="flex items-center gap-2 min-w-0">
                {activeGarment.color_hex && (
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15"
                    style={{ backgroundColor: activeGarment.color_hex }}
                  />
                )}
                <h2 className="truncate font-editorial text-lg text-[#1C1917]">
                  {editing ? "Edit Garment Details" : activeGarment.title}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                {!editing && (
                  <button
                    type="button"
                    onClick={() => startEdit(activeGarment)}
                    className="rounded-full border border-[#E2DAD0] bg-white px-3 py-1.5 text-xs font-medium text-[#1C1917]"
                  >
                    Edit Details
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveGarmentId(null);
                    setEditing(false);
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E2DAD0] bg-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="p-5 space-y-5">
              {detailError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
                  {detailError}
                </div>
              )}

              {!editing ? (
                <>
                  {/* Photo + Key Meta */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="overflow-hidden rounded-2xl border border-[#E8E2D9] bg-white aspect-[3/4]">
                      <MediaImage
                        path={activeGarment.photo_path}
                        alt={activeGarment.title}
                        className="h-full w-full object-cover"
                      />
                    </div>

                    <div className="flex flex-col justify-between space-y-4">
                      <div className="space-y-3">
                        {/* Quick Storage Location Switcher */}
                        <div className="rounded-2xl border border-[#E8E2D9] bg-white p-3">
                          <label className="flex items-center gap-1.5 text-[11px] font-medium text-[#6B645C] mb-1.5">
                            <MapPin className="h-3.5 w-3.5 text-[#9A4A24]" />
                            Current Storage Location
                          </label>
                          <select
                            value={activeGarment.storage_location}
                            onChange={(e) => handleQuickStorageChange(activeGarment, e.target.value)}
                            className="w-full rounded-xl border border-[#E2DAD0] bg-[#FAF8F5] px-2.5 py-2 text-xs font-medium text-[#1C1917]"
                          >
                            {storageLocations.map((loc) => (
                              <option key={loc} value={loc}>
                                {loc}
                              </option>
                            ))}
                          </select>
                          {activeGarment.storage_sublocation && (
                            <p className="mt-1 text-[11px] text-[#8C8378]">
                              Spot: {activeGarment.storage_sublocation}
                            </p>
                          )}
                        </div>

                        {/* Attributes Grid */}
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <InfoTile label="Maker / Brand" value={activeGarment.brand || "Unknown"} sub={activeGarment.brand_confidence !== "unknown" ? activeGarment.brand_confidence.replace("_", " ") : undefined} />
                          <InfoTile label="Color" value={[activeGarment.primary_color, activeGarment.pattern].filter(Boolean).join(" · ") || "—"} />
                          <InfoTile label="Fit & Cut" value={[activeGarment.fit, activeGarment.size_label].filter(Boolean).join(" · ") || "—"} />
                          <InfoTile label="Fabric" value={activeGarment.fabric || "—"} />
                          <InfoTile
                            label="Category"
                            value={activeGarment.subcategory || activeGarment.category}
                          />
                          <InfoTile
                            label="Formality"
                            value={
                              FORMALITY_OPTIONS.find((f) => f.value === activeGarment.formality)
                                ?.label || activeGarment.formality
                            }
                          />
                        </div>

                        {activeGarment.style_tags?.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {activeGarment.style_tags.map((tag) => (
                              <span
                                key={tag}
                                className="inline-flex items-center gap-1 rounded-full bg-[#EFEAE2] px-2.5 py-1 text-[11px] font-medium text-[#4A443E]"
                              >
                                <Tag className="h-2.5 w-2.5" />
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Primary Action Buttons */}
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() => {
                            const id = activeGarment.id;
                            setActiveGarmentId(null);
                            onStyleGarment(id);
                          }}
                          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#9A4A24] py-3 text-sm font-medium text-white shadow-xs active:scale-[0.99]"
                        >
                          <Wand2 className="h-4 w-4" />
                          Try On & Build Outfit With This
                        </button>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={reanalyzing}
                            onClick={() => handleReanalyze(activeGarment)}
                            className="flex items-center justify-center gap-1.5 rounded-xl border border-[#E2DAD0] bg-white py-2.5 text-xs font-medium text-[#1C1917] disabled:opacity-50"
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${reanalyzing ? "animate-spin" : ""}`} />
                            {reanalyzing ? "Analyzing..." : "Re-Evaluate AI"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleArchive(activeGarment)}
                            className="flex items-center justify-center gap-1.5 rounded-xl border border-[#E2DAD0] bg-white py-2.5 text-xs font-medium text-[#6B645C]"
                          >
                            <Archive className="h-3.5 w-3.5" />
                            {activeGarment.availability === "archived" ? "Restore" : "Archive"}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Care Instructions & Tag / Label Photos */}
                  <div className="rounded-2xl border border-[#E8E2D9] bg-white p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#6B645C]">
                        <Tag className="h-3.5 w-3.5 text-[#9A4A24]" />
                        Tags, Sizing &amp; Care Instructions
                      </h3>
                      <span className="text-[11px] text-[#8C8378]">
                        {(activeGarment.tag_photo_paths ?? []).length}/4 tag photos
                      </span>
                    </div>

                    {activeGarment.care_instructions ? (
                      <div className="rounded-xl bg-[#FAF8F5] border border-[#EFEAE2] px-3 py-2.5 text-xs leading-relaxed text-[#2F2B27]">
                        <span className="font-semibold text-[#1C1917]">Care: </span>
                        {activeGarment.care_instructions}
                      </div>
                    ) : (
                      <p className="text-xs text-[#8C8378]">
                        No care instructions saved yet—snap the neck or inside care tag to auto-fill brand, size, fabric %, and wash care.
                      </p>
                    )}

                    <input
                      ref={detailTagCameraRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => {
                        handleAddDetailTagPhotos(activeGarment, e.target.files);
                        e.target.value = "";
                      }}
                    />
                    <input
                      ref={detailTagLibraryRef}
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        handleAddDetailTagPhotos(activeGarment, e.target.files);
                        e.target.value = "";
                      }}
                    />

                    {(activeGarment.tag_photo_paths ?? []).length > 0 && (
                      <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar">
                        {(activeGarment.tag_photo_paths ?? []).map((tp, idx) => (
                          <div
                            key={tp}
                            className="relative h-22 w-22 shrink-0 overflow-hidden rounded-xl border border-[#E2DAD0] bg-[#FAF8F5]"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setZoomTag({
                                  path: tp,
                                  title: `${activeGarment.title} — Tag ${idx + 1}`,
                                })
                              }
                              className="h-full w-full block cursor-zoom-in"
                              aria-label={`Zoom tag photo ${idx + 1}`}
                            >
                              <MediaImage
                                path={tp}
                                alt={`Tag ${idx + 1}`}
                                className="h-full w-full object-cover"
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveTagPhoto(activeGarment, tp)}
                              aria-label="Remove tag photo"
                              className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#1C1917]/80 text-white"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {(activeGarment.tag_photo_paths ?? []).length < 4 && (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={uploadingTag || reanalyzing}
                          onClick={() => detailTagCameraRef.current?.click()}
                          className="flex items-center justify-center gap-1.5 rounded-xl border border-[#E2DAD0] bg-[#FAF8F5] py-2 text-xs font-medium text-[#1C1917] disabled:opacity-50"
                        >
                          <Camera className="h-3.5 w-3.5 text-[#9A4A24]" />
                          {uploadingTag ? "Uploading..." : "Snap Tag Photo"}
                        </button>
                        <button
                          type="button"
                          disabled={uploadingTag || reanalyzing}
                          onClick={() => detailTagLibraryRef.current?.click()}
                          className="flex items-center justify-center gap-1.5 rounded-xl border border-[#E2DAD0] bg-[#FAF8F5] py-2 text-xs font-medium text-[#1C1917] disabled:opacity-50"
                        >
                          <ImageIcon className="h-3.5 w-3.5 text-[#9A4A24]" />
                          {uploadingTag ? "Uploading..." : "Tag From Photos"}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Best Pairings */}
                  {(activeGarment.best_pairings_general || activeGarment.wardrobe_match_notes) && (
                    <div className="rounded-2xl border border-[#E8E2D9] bg-white p-4 space-y-3">
                      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#9A4A24]">
                        <Sparkles className="h-3.5 w-3.5" />
                        Best Pairings & Styling Notes
                      </h3>
                      {activeGarment.best_pairings_general && (
                        <p className="text-sm leading-relaxed text-[#2F2B27]">
                          {activeGarment.best_pairings_general}
                        </p>
                      )}
                      {activeGarment.wardrobe_match_notes && (
                        <div className="rounded-xl bg-[#FAF8F5] p-3 text-xs leading-relaxed text-[#4A443E]">
                          <span className="font-semibold text-[#1C1917]">In Your Closet: </span>
                          {activeGarment.wardrobe_match_notes}
                        </div>
                      )}
                      {activeGarment.wardrobe_match_ids?.length > 0 && (
                        <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar">
                          {activeGarment.wardrobe_match_ids
                            .map((id) => garmentById.get(id))
                            .filter((m): m is Garment => Boolean(m))
                            .map((match) => (
                              <button
                                key={match.id}
                                type="button"
                                onClick={() => setActiveGarmentId(match.id)}
                                className="flex w-24 shrink-0 flex-col overflow-hidden rounded-xl border border-[#E8E2D9] bg-[#FAF8F5] text-left"
                              >
                                <div className="aspect-square w-full overflow-hidden">
                                  <MediaImage
                                    path={match.photo_path}
                                    alt={match.title}
                                    className="h-full w-full object-cover"
                                  />
                                </div>
                                <span className="truncate px-1.5 py-1 text-[10px] font-medium text-[#1C1917]">
                                  {match.title}
                                </span>
                              </button>
                            ))}
                        </div>
                      )}
                    </div>
                  )}

                  {activeGarment.ai_summary && (
                    <div className="rounded-2xl border border-[#E8E2D9] bg-white p-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6B645C] mb-1.5">
                        Construction & Try-On Fidelity Details
                      </h3>
                      <p className="text-xs leading-relaxed text-[#4A443E]">
                        {activeGarment.ai_summary}
                      </p>
                    </div>
                  )}
                </>
              ) : (
                /* Full Inline Editor */
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field label="Item Name">
                      <input
                        type="text"
                        value={editDraft.title ?? ""}
                        onChange={(e) => setEditDraft({ ...editDraft, title: e.target.value })}
                        className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2 text-sm"
                      />
                    </Field>
                    <Field label="Maker / Brand">
                      <input
                        type="text"
                        value={editDraft.brand ?? ""}
                        onChange={(e) => setEditDraft({ ...editDraft, brand: e.target.value })}
                        placeholder="e.g. J.Crew, Brooks Brothers, Patagonia"
                        className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2 text-sm"
                      />
                    </Field>
                    <Field label="Category">
                      <select
                        value={editDraft.category ?? "top"}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, category: e.target.value as GarmentCategory })
                        }
                        className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2 text-sm"
                      >
                        {GARMENT_CATEGORIES.map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Subcategory">
                      <input
                        type="text"
                        value={editDraft.subcategory ?? ""}
                        onChange={(e) => setEditDraft({ ...editDraft, subcategory: e.target.value })}
                        className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2 text-sm"
                      />
                    </Field>
                    <Field label="Primary Color">
                      <input
                        type="text"
                        value={editDraft.primary_color ?? ""}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, primary_color: e.target.value })
                        }
                        className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2 text-sm"
                      />
                    </Field>
                    <Field label="Pattern">
                      <input
                        type="text"
                        value={editDraft.pattern ?? ""}
                        onChange={(e) => setEditDraft({ ...editDraft, pattern: e.target.value })}
                        className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2 text-sm"
                      />
                    </Field>
                    <Field label="Fit / Silhouette">
                      <input
                        type="text"
                        value={editDraft.fit ?? ""}
                        onChange={(e) => setEditDraft({ ...editDraft, fit: e.target.value })}
                        placeholder="Slim, Tailored, Regular, Relaxed"
                        className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2 text-sm"
                      />
                    </Field>
                    <Field label="Size">
                      <input
                        type="text"
                        value={editDraft.size_label ?? ""}
                        onChange={(e) => setEditDraft({ ...editDraft, size_label: e.target.value })}
                        placeholder="e.g. L, 34x30, 10.5"
                        className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2 text-sm"
                      />
                    </Field>
                    <Field label="Fabric">
                      <input
                        type="text"
                        value={editDraft.fabric ?? ""}
                        onChange={(e) => setEditDraft({ ...editDraft, fabric: e.target.value })}
                        className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2 text-sm"
                      />
                    </Field>
                    <Field label="Formality">
                      <select
                        value={editDraft.formality ?? "casual"}
                        onChange={(e) =>
                          setEditDraft({
                            ...editDraft,
                            formality: e.target.value as GarmentFormality,
                          })
                        }
                        className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2 text-sm"
                      >
                        {FORMALITY_OPTIONS.map((f) => (
                          <option key={f.value} value={f.value}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Storage Location">
                      <select
                        value={editDraft.storage_location ?? "Master Closet"}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, storage_location: e.target.value })
                        }
                        className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2 text-sm"
                      >
                        {storageLocations.map((loc) => (
                          <option key={loc} value={loc}>
                            {loc}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Specific Spot (Shelf / Bin)">
                      <input
                        type="text"
                        value={editDraft.storage_sublocation ?? ""}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, storage_sublocation: e.target.value })
                        }
                        placeholder="e.g. Top shelf, cedar chest"
                        className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2 text-sm"
                      />
                    </Field>
                    <Field label="Availability">
                      <select
                        value={editDraft.availability ?? "available"}
                        onChange={(e) =>
                          setEditDraft({
                            ...editDraft,
                            availability: e.target.value as GarmentAvailability,
                          })
                        }
                        className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2 text-sm"
                      >
                        {AVAILABILITY_OPTIONS.map((a) => (
                          <option key={a.value} value={a.value}>
                            {a.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Photo Source Type">
                      <select
                        value={editDraft.photo_source_type ?? "hanger"}
                        onChange={(e) =>
                          setEditDraft({
                            ...editDraft,
                            photo_source_type: e.target.value as PhotoSourceType,
                          })
                        }
                        className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2 text-sm"
                      >
                        {PHOTO_SOURCE_OPTIONS.map((p) => (
                          <option key={p.value} value={p.value}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>

                  {/* Add new storage location on the fly */}
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={customLocDraft}
                      onChange={(e) => setCustomLocDraft(e.target.value)}
                      placeholder="Add new storage location (e.g. Guest Closet)"
                      className="flex-1 rounded-xl border border-[#E2DAD0] bg-white px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const trimmed = customLocDraft.trim();
                        if (!trimmed) return;
                        await onAddStorageLocation(trimmed);
                        setEditDraft({ ...editDraft, storage_location: trimmed });
                        setCustomLocDraft("");
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#E2DAD0] bg-white px-3 py-2 text-xs font-medium text-[#1C1917]"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Location
                    </button>
                  </div>

                  <Field label="Care Instructions">
                    <textarea
                      rows={2}
                      value={editDraft.care_instructions ?? ""}
                      onChange={(e) =>
                        setEditDraft({ ...editDraft, care_instructions: e.target.value })
                      }
                      placeholder="e.g. Machine wash cold gentle, hang dry, low iron / Dry clean only"
                      className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2 text-sm"
                    />
                  </Field>

                  <Field label="Focus Hint (for Try-On extraction if worn by someone else)">
                    <input
                      type="text"
                      value={editDraft.capture_hint ?? ""}
                      onChange={(e) =>
                        setEditDraft({ ...editDraft, capture_hint: e.target.value })
                      }
                      className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2 text-sm"
                    />
                  </Field>

                  <Field label="Pairing & Styling Notes">
                    <textarea
                      rows={3}
                      value={editDraft.best_pairings_general ?? ""}
                      onChange={(e) =>
                        setEditDraft({ ...editDraft, best_pairings_general: e.target.value })
                      }
                      className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2 text-sm"
                    />
                  </Field>

                  <Field label="Personal Notes">
                    <textarea
                      rows={2}
                      value={editDraft.user_notes ?? ""}
                      onChange={(e) => setEditDraft({ ...editDraft, user_notes: e.target.value })}
                      placeholder="Fit quirks, dry-clean only, favorite occasions..."
                      className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2 text-sm"
                    />
                  </Field>

                  <div className="flex gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="flex-1 rounded-xl border border-[#E2DAD0] bg-white py-3 text-sm font-medium text-[#1C1917]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={savingEdit}
                      onClick={saveEdit}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1C1917] py-3 text-sm font-medium text-[#FAF8F5] disabled:opacity-50"
                    >
                      <Check className="h-4 w-4" />
                      {savingEdit ? "Saving..." : "Save Changes"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      <ZoomLightbox
        open={Boolean(zoomTag)}
        imagePath={zoomTag?.path ?? null}
        title={zoomTag?.title ?? "Garment Tag"}
        subtitle="Pinch or double-tap to read fine label print"
        onClose={() => setZoomTag(null)}
      />
    </div>
  );
}

function InfoTile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-[#EFEAE2] bg-white p-2.5">
      <div className="text-[10px] font-medium uppercase tracking-wide text-[#8C8378]">{label}</div>
      <div className="mt-0.5 truncate text-xs font-semibold text-[#1C1917]">{value}</div>
      {sub && <div className="text-[10px] text-[#9A4A24] capitalize">{sub}</div>}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-[11px] font-medium text-[#6B645C] mb-1">{label}</label>
      {children}
    </div>
  );
}
