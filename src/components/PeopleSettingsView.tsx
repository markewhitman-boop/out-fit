import { useRef, useState } from "react";
import {
  UserPlus,
  Camera,
  Image as ImageIcon,
  Star,
  MapPin,
  Plus,
  LogOut,
  Check,
  X,
  Archive,
  Settings,
  Smartphone,
  Share2,
} from "lucide-react";
import {
  FIT_PRESETS,
  type ImageModelId,
  type ImageSizeId,
  type Person,
  type UserProfile,
} from "../types/outfit";
import { clearSignedUrlCache, supabase, uploadOutfitMedia } from "../lib/supabase";
import { prepareUploadImage } from "../lib/imageUtils";
import { MediaImage } from "./MediaImage";

interface PeopleSettingsViewProps {
  userId: string;
  userEmail: string;
  profile: UserProfile | null;
  people: Person[];
  storageLocations: string[];
  onRefresh: () => Promise<void>;
  onAddStorageLocation: (loc: string) => Promise<void>;
  onOpenInstallShare: () => void;
}

export function PeopleSettingsView({
  userId,
  userEmail,
  profile,
  people,
  storageLocations,
  onRefresh,
  onAddStorageLocation,
  onOpenInstallShare,
}: PeopleSettingsViewProps) {
  const activePeople = people.filter((p) => !p.archived);

  // Add / edit person modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPerson, setEditingPerson] = useState<Person | null>(null);
  const [name, setName] = useState("");
  const [relationship, setRelationship] = useState("Self");
  const [defaultFit, setDefaultFit] = useState(FIT_PRESETS[0]);
  const [bodyNotes, setBodyNotes] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [primaryFile, setPrimaryFile] = useState<File | null>(null);
  const [primaryPreview, setPrimaryPreview] = useState<string | null>(null);
  const [secondaryFile, setSecondaryFile] = useState<File | null>(null);
  const [secondaryPreview, setSecondaryPreview] = useState<string | null>(null);
  const [savingPerson, setSavingPerson] = useState(false);
  const [personError, setPersonError] = useState<string | null>(null);

  // Storage & AI settings
  const [newLocation, setNewLocation] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);
  const [showPwForm, setShowPwForm] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const [pwFeedback, setPwFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const primaryCameraRef = useRef<HTMLInputElement>(null);
  const primaryLibraryRef = useRef<HTMLInputElement>(null);
  const secondaryLibraryRef = useRef<HTMLInputElement>(null);

  function openNewPerson() {
    setEditingPerson(null);
    setName(activePeople.length === 0 ? "Me" : "");
    setRelationship(activePeople.length === 0 ? "Self" : "Family");
    setDefaultFit(FIT_PRESETS[0]);
    setBodyNotes("");
    setIsDefault(activePeople.length === 0);
    setPrimaryFile(null);
    setPrimaryPreview(null);
    setSecondaryFile(null);
    setSecondaryPreview(null);
    setPersonError(null);
    setModalOpen(true);
  }

  function openEditPerson(p: Person) {
    setEditingPerson(p);
    setName(p.name);
    setRelationship(p.relationship);
    setDefaultFit(p.default_fit_preference || FIT_PRESETS[0]);
    setBodyNotes(p.body_notes || "");
    setIsDefault(p.is_default);
    setPrimaryFile(null);
    setPrimaryPreview(null);
    setSecondaryFile(null);
    setSecondaryPreview(null);
    setPersonError(null);
    setModalOpen(true);
  }

  async function handleSavePerson(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setPersonError("Name is required.");
      return;
    }
    if (!editingPerson && !primaryFile) {
      setPersonError("Please upload a clear reference photo (full-body recommended).");
      return;
    }

    setSavingPerson(true);
    setPersonError(null);

    try {
      const personId = editingPerson?.id || crypto.randomUUID();
      let primaryPath = editingPerson?.primary_photo_path || null;
      let secondaryPath = editingPerson?.secondary_photo_path || null;

      if (primaryFile) {
        const prepared = await prepareUploadImage(primaryFile, 1600, 0.9);
        const uploaded = await uploadOutfitMedia({
          blob: prepared.blob,
          contentType: prepared.contentType,
          ext: prepared.ext,
          folder: "people",
          entityId: personId,
          prefix: "primary",
        });
        if (primaryPath) clearSignedUrlCache(primaryPath);
        primaryPath = uploaded.path;
      }

      if (secondaryFile) {
        const prepared = await prepareUploadImage(secondaryFile, 1600, 0.9);
        const uploaded = await uploadOutfitMedia({
          blob: prepared.blob,
          contentType: prepared.contentType,
          ext: prepared.ext,
          folder: "people",
          entityId: personId,
          prefix: "secondary",
        });
        if (secondaryPath) clearSignedUrlCache(secondaryPath);
        secondaryPath = uploaded.path;
      }

      if (isDefault) {
        await supabase.from("people").update({ is_default: false }).eq("user_id", userId);
      }

      const row = {
        id: personId,
        user_id: userId,
        name: name.trim(),
        relationship: relationship.trim() || "Self",
        is_default: isDefault,
        default_fit_preference: defaultFit,
        body_notes: bodyNotes.trim() || null,
        primary_photo_path: primaryPath,
        secondary_photo_path: secondaryPath,
      };

      if (editingPerson) {
        const { error } = await supabase.from("people").update(row).eq("id", editingPerson.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("people").insert(row);
        if (error) throw error;
      }

      await onRefresh();
      setModalOpen(false);
    } catch (err) {
      setPersonError(err instanceof Error ? err.message : "Could not save person");
    } finally {
      setSavingPerson(false);
    }
  }

  async function handleArchivePerson(p: Person) {
    await supabase.from("people").update({ archived: true, is_default: false }).eq("id", p.id);
    await onRefresh();
  }

  async function updateAiDefaults(model: ImageModelId, size: ImageSizeId) {
    setSavingSettings(true);
    try {
      await supabase.from("user_profiles").upsert({
        user_id: userId,
        default_image_model: model,
        default_image_size: size,
        custom_storage_locations: storageLocations,
      });
      await onRefresh();
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleUpdatePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 6) {
      setPwFeedback({ type: "err", text: "Password must be at least 6 characters." });
      return;
    }
    setPwSaving(true);
    setPwFeedback(null);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword("");
      setPwFeedback({
        type: "ok",
        text: "Password updated! Use this password with your email to sign in on your iPhone Home Screen icon.",
      });
    } catch (err) {
      setPwFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Could not update password",
      });
    } finally {
      setPwSaving(false);
    }
  }

  return (
    <div className="pb-28">
      <div className="sticky top-0 z-20 border-b border-[#E8E2D9] bg-[#FAF8F5]/95 backdrop-blur-md px-4 pt-3 pb-3">
        <div className="mx-auto max-w-4xl flex items-center justify-between">
          <div>
            <h1 className="font-editorial text-2xl text-[#1C1917] leading-tight">
              People & Studio Setup
            </h1>
            <p className="text-xs text-[#6B645C]">
              Upload reference photos of yourself or others to dress virtually
            </p>
          </div>
          <button
            type="button"
            onClick={openNewPerson}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#1C1917] px-4 py-2.5 text-xs font-medium text-[#FAF8F5]"
          >
            <UserPlus className="h-4 w-4" />
            Add Person
          </button>
        </div>
      </div>

      <div className="mx-auto max-w-4xl px-4 pt-4 space-y-5">
        {/* People Cards */}
        <section className="space-y-3">
          {activePeople.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[#D6CEC2] bg-white/80 p-7 text-center">
              <h2 className="font-editorial text-xl text-[#1C1917]">Add yourself (or anyone else)</h2>
              <p className="mx-auto mt-1.5 max-w-sm text-sm text-[#6B645C]">
                Upload a well-lit full-body photo (and an optional second close-up photo) for the most accurate facial likeness and realistic garment drape.
              </p>
              <button
                type="button"
                onClick={openNewPerson}
                className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#9A4A24] px-5 py-3 text-sm font-medium text-white"
              >
                <Camera className="h-4 w-4" />
                Add First Person
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {activePeople.map((p) => (
                <div
                  key={p.id}
                  className="flex gap-3.5 rounded-3xl border border-[#E8E2D9] bg-white p-3.5 shadow-xs"
                >
                  <div className="relative h-32 w-24 shrink-0 overflow-hidden rounded-2xl bg-[#F3EFE8]">
                    <MediaImage
                      path={p.primary_photo_path}
                      alt={p.name}
                      className="h-full w-full object-cover"
                    />
                    {p.is_default && (
                      <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-full bg-[#9A4A24] px-2 py-0.5 text-[9px] font-medium text-white">
                        <Star className="h-2.5 w-2.5 fill-current" /> Default
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col justify-between min-w-0">
                    <div>
                      <h3 className="font-editorial text-lg text-[#1C1917] truncate">{p.name}</h3>
                      <p className="text-xs text-[#6B645C]">
                        {p.relationship} · {p.default_fit_preference}
                      </p>
                      {p.body_notes && (
                        <p className="mt-1 text-[11px] text-[#8C8378] line-clamp-2">
                          {p.body_notes}
                        </p>
                      )}
                      {p.secondary_photo_path && (
                        <span className="mt-1.5 inline-block rounded-full bg-[#FAF8F5] border border-[#E8E2D9] px-2 py-0.5 text-[10px] text-[#6B645C]">
                          + 2nd likeness angle uploaded
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditPerson(p)}
                        className="flex-1 rounded-xl border border-[#E2DAD0] bg-[#FAF8F5] py-2 text-xs font-medium text-[#1C1917]"
                      >
                        Edit / Update Photos
                      </button>
                      <button
                        type="button"
                        onClick={() => handleArchivePerson(p)}
                        aria-label={`Archive ${p.name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#E2DAD0] text-[#8C8378]"
                      >
                        <Archive className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* iPhone Home Screen & Share Link Card */}
        <section className="rounded-3xl border border-[#E8E2D9] bg-white p-4 shadow-xs">
          <div className="flex items-center gap-3.5">
            <img
              src="./apple-touch-icon.png?v=myfit"
              alt="My·Fit iPhone Icon"
              className="h-14 w-14 shrink-0 rounded-2xl shadow-sm border border-black/10"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <Smartphone className="h-4 w-4 text-[#9A4A24]" />
                <h2 className="font-editorial text-lg text-[#1C1917]">
                  iPhone Home Screen &amp; Share Link
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-[#6B645C]">
                Share the branded link, scan the QR code, or add My·Fit with its icon to your iPhone Home Screen.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenInstallShare}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#9A4A24] py-2.5 text-xs font-semibold text-white active:scale-[0.99]"
          >
            <Share2 className="h-3.5 w-3.5" />
            Open Share Link, QR Code &amp; Install Guide
          </button>
        </section>

        {/* Storage Locations Manager */}
        <section className="rounded-3xl border border-[#E8E2D9] bg-white p-4 shadow-xs space-y-3">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-[#9A4A24]" />
            <h2 className="font-editorial text-lg text-[#1C1917]">Storage Locations</h2>
          </div>
          <p className="text-xs text-[#6B645C]">
            Track exactly where every piece lives (Closet, Attic, Dresser, Garment Bag, etc.) and filter them when styling outfits.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {storageLocations.map((loc) => (
              <span
                key={loc}
                className="rounded-full border border-[#E8E2D9] bg-[#FAF8F5] px-3 py-1 text-xs text-[#4A443E]"
              >
                {loc}
              </span>
            ))}
          </div>
          <div className="flex gap-2 pt-1">
            <input
              type="text"
              value={newLocation}
              onChange={(e) => setNewLocation(e.target.value)}
              placeholder="Add custom spot (e.g. Mudroom, Cedar Chest, Guest Closet)"
              className="flex-1 rounded-xl border border-[#E2DAD0] bg-[#FAF8F5] px-3 py-2 text-xs"
            />
            <button
              type="button"
              onClick={async () => {
                const t = newLocation.trim();
                if (!t) return;
                await onAddStorageLocation(t);
                setNewLocation("");
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-[#1C1917] px-3.5 py-2 text-xs font-medium text-[#FAF8F5]"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </div>
        </section>

        {/* AI Visualization Defaults & Account */}
        <section className="rounded-3xl border border-[#E8E2D9] bg-white p-4 shadow-xs space-y-3.5">
          <div className="flex items-center gap-2">
            <Settings className="h-4 w-4 text-[#9A4A24]" />
            <h2 className="font-editorial text-lg text-[#1C1917]">Try-On Engine & Account</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                Default Virtual Try-On Model
              </label>
              <select
                disabled={savingSettings}
                value={profile?.default_image_model || "gemini-nano-banana-3"}
                onChange={(e) =>
                  updateAiDefaults(
                    e.target.value as ImageModelId,
                    (profile?.default_image_size as ImageSizeId) || "2K",
                  )
                }
                className="w-full rounded-xl border border-[#E2DAD0] bg-[#FAF8F5] px-3 py-2.5 text-xs"
              >
                <option value="gemini-nano-banana-3">Nano Banana 3 (Best Photorealism)</option>
                <option value="gemini-nano-banana-2.1">Nano Banana 2.1 (Fast & Efficient)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                Default Output Resolution
              </label>
              <select
                disabled={savingSettings}
                value={profile?.default_image_size || "2K"}
                onChange={(e) =>
                  updateAiDefaults(
                    (profile?.default_image_model as ImageModelId) || "gemini-nano-banana-3",
                    e.target.value as ImageSizeId,
                  )
                }
                className="w-full rounded-xl border border-[#E2DAD0] bg-[#FAF8F5] px-3 py-2.5 text-xs"
              >
                <option value="2K">2K High Detail</option>
                <option value="1K">1K Fast Preview</option>
              </select>
            </div>
          </div>

          <div className="pt-3 border-t border-[#EFEAE2] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-medium text-[#1C1917] truncate">{userEmail}</div>
                <div className="text-[11px] text-[#8C8378]">
                  Connected to Supabase (`outfit` schema)
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setShowPwForm((s) => !s);
                    setPwFeedback(null);
                  }}
                  className="rounded-xl border border-[#E2DAD0] px-3 py-2 text-xs font-medium text-[#1C1917]"
                >
                  {showPwForm ? "Cancel" : "Set Password"}
                </button>
                <button
                  type="button"
                  onClick={() => supabase.auth.signOut()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2DAD0] px-3.5 py-2 text-xs font-medium text-[#6B645C] hover:text-[#1C1917]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </div>
            </div>

            {showPwForm && (
              <form
                onSubmit={handleUpdatePassword}
                className="rounded-2xl border border-[#EFEAE2] bg-[#FAF8F5] p-3 space-y-2.5"
              >
                <p className="text-[11px] text-[#6B645C]">
                  Set a password for <strong>{userEmail}</strong> so you can sign straight into the My·Fit icon on your iPhone Home Screen without needing Magic Links.
                </p>
                <div className="flex gap-2">
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password (6+ chars)"
                    className="flex-1 rounded-xl border border-[#E2DAD0] bg-white px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={pwSaving}
                    className="rounded-xl bg-[#1C1917] px-4 py-2 text-xs font-medium text-[#FAF8F5] disabled:opacity-50"
                  >
                    {pwSaving ? "Saving..." : "Save"}
                  </button>
                </div>
                {pwFeedback && (
                  <p
                    className={`text-[11px] ${
                      pwFeedback.type === "ok" ? "text-emerald-700" : "text-red-700"
                    }`}
                  >
                    {pwFeedback.text}
                  </p>
                )}
              </form>
            )}
          </div>
        </section>
      </div>

      {/* Add / Edit Person Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4">
          <form
            onSubmit={handleSavePerson}
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FAF8F5] p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E8E2D9] pb-3">
              <h2 className="font-editorial text-xl text-[#1C1917]">
                {editingPerson ? `Edit ${editingPerson.name}` : "Add Person Profile"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E2DAD0] bg-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <input
              ref={primaryCameraRef}
              type="file"
              accept="image/*"
              capture="user"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setPrimaryFile(f);
                setPrimaryPreview(URL.createObjectURL(f));
              }}
            />
            <input
              ref={primaryLibraryRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setPrimaryFile(f);
                setPrimaryPreview(URL.createObjectURL(f));
              }}
            />
            <input
              ref={secondaryLibraryRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setSecondaryFile(f);
                setSecondaryPreview(URL.createObjectURL(f));
              }}
            />

            {/* Primary Full-Body Reference Photo */}
            <div>
              <label className="block text-xs font-medium text-[#6B645C] mb-1.5">
                Primary Photo (well-lit full-body standing photo gives best results)
              </label>
              <div className="flex items-center gap-3">
                <div className="h-28 w-22 shrink-0 overflow-hidden rounded-2xl border border-[#E2DAD0] bg-white">
                  {primaryPreview ? (
                    <img src={primaryPreview} alt="Primary preview" className="h-full w-full object-cover" />
                  ) : editingPerson?.primary_photo_path ? (
                    <MediaImage
                      path={editingPerson.primary_photo_path}
                      alt={editingPerson.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[11px] text-[#8C8378]">
                      No photo
                    </div>
                  )}
                </div>
                <div className="flex flex-1 flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => primaryCameraRef.current?.click()}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-[#1C1917] py-2.5 text-xs font-medium text-[#FAF8F5]"
                  >
                    <Camera className="h-3.5 w-3.5" /> Take Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => primaryLibraryRef.current?.click()}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-[#E2DAD0] bg-white py-2.5 text-xs font-medium text-[#1C1917]"
                  >
                    <ImageIcon className="h-3.5 w-3.5" /> Choose From Photos
                  </button>
                </div>
              </div>
            </div>

            {/* Optional 2nd Portrait / Angle Reference */}
            <div>
              <label className="block text-xs font-medium text-[#6B645C] mb-1">
                Optional 2nd Reference Photo (closer portrait for even stronger facial accuracy)
              </label>
              <div className="flex items-center gap-3">
                {(secondaryPreview || editingPerson?.secondary_photo_path) && (
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-[#E2DAD0] bg-white">
                    {secondaryPreview ? (
                      <img src={secondaryPreview} alt="Secondary preview" className="h-full w-full object-cover" />
                    ) : (
                      <MediaImage
                        path={editingPerson?.secondary_photo_path}
                        alt="Secondary"
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => secondaryLibraryRef.current?.click()}
                  className="rounded-xl border border-[#E2DAD0] bg-white px-3.5 py-2 text-xs font-medium text-[#1C1917]"
                >
                  {secondaryPreview || editingPerson?.secondary_photo_path
                    ? "Replace 2nd Photo"
                    : "+ Add Optional Portrait Photo"}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#6B645C] mb-1">Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Mark"
                  className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#6B645C] mb-1">Label</label>
                <input
                  type="text"
                  value={relationship}
                  onChange={(e) => setRelationship(e.target.value)}
                  placeholder="Self, Spouse, Family"
                  className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2.5 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                Preferred Fit Style
              </label>
              <select
                value={defaultFit}
                onChange={(e) => setDefaultFit(e.target.value)}
                className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2.5 text-sm"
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
                Height / Build / Style Notes (optional)
              </label>
              <textarea
                rows={2}
                value={bodyNotes}
                onChange={(e) => setBodyNotes(e.target.value)}
                placeholder="e.g. 5'11'', athletic build, prefers classic clean lines"
                className="w-full rounded-xl border border-[#E2DAD0] bg-white px-3 py-2 text-sm"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-[#4A443E]">
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(e) => setIsDefault(e.target.checked)}
                className="h-4 w-4 rounded accent-[#9A4A24]"
              />
              Set as default person in Try-On Studio
            </label>

            {personError && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                {personError}
              </div>
            )}

            <button
              type="submit"
              disabled={savingPerson}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#9A4A24] py-3.5 text-sm font-medium text-white disabled:opacity-50"
            >
              <Check className="h-4 w-4" />
              {savingPerson ? "Saving..." : "Save Person Profile"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
