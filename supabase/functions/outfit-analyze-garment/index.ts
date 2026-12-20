import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {
  authenticateRequest,
  callGeminiWithFallback,
  corsHeaders,
  downloadStorageAsBase64,
  extractOutputText,
  jsonResponse,
  parseJsonResponse,
} from "../_shared/outfit.ts";

const VISION_MODELS = ["gemini-4-neon", "gemini-helium", "gemini-3.5-flash-lite"];

const VALID_CATEGORIES = new Set([
  "top",
  "bottom",
  "outerwear",
  "dress",
  "shoes",
  "accessory",
  "activewear",
  "suit_set",
  "other",
]);

const VALID_FORMALITY = new Set([
  "casual",
  "smart_casual",
  "business_casual",
  "business_formal",
  "formal",
  "active",
]);

const VALID_SOURCE_TYPES = new Set([
  "hanger",
  "flat_lay",
  "worn_by_other",
  "mannequin",
  "product",
]);

const VALID_BRAND_CONFIDENCE = new Set([
  "high",
  "medium",
  "guessed",
  "unknown",
]);

const ANALYSIS_SCHEMA = {
  type: "object",
  properties: {
    title: {
      type: "string",
      description: "Concise, descriptive wardrobe name (3-6 words, e.g. 'Navy Herringbone Wool Blazer').",
    },
    category: {
      type: "string",
      enum: ["top", "bottom", "outerwear", "dress", "shoes", "accessory", "activewear", "suit_set", "other"],
    },
    subcategory: {
      type: "string",
      description: "Specific garment type (e.g. 'Oxford Button-Down', 'Chinos', 'Chelsea Boots', 'Quarter-Zip Pullover').",
    },
    primary_color: { type: "string", description: "Main color name (e.g. 'Navy Blue', 'Oatmeal', 'Olive Green')." },
    secondary_colors: {
      type: "array",
      items: { type: "string" },
      description: "Accent, pattern, or trim colors (empty array if solid).",
    },
    color_hex: {
      type: "string",
      description: "Approximate 6-digit hex swatch for primary color (e.g. '#1E2D40').",
    },
    pattern: {
      type: "string",
      description: "Pattern or texture (e.g. 'Solid', 'Herringbone', 'Gingham', 'Cable Knit', 'Subtle Stripe').",
    },
    style_tags: {
      type: "array",
      items: { type: "string" },
      description: "3-5 style tags (e.g. 'Classic', 'Coastal', 'Smart Casual', 'Preppy', 'Minimalist', 'Rugged').",
    },
    formality: {
      type: "string",
      enum: ["casual", "smart_casual", "business_casual", "business_formal", "formal", "active"],
    },
    fit: {
      type: "string",
      description: "Observed cut/fit (e.g. 'Tailored', 'Slim', 'Regular', 'Relaxed', 'Oversized', 'Tapered').",
    },
    brand: {
      type: "string",
      description: "Brand/maker if visible on label, logo, buttons, or distinctive signature; otherwise empty string.",
    },
    brand_confidence: {
      type: "string",
      enum: ["high", "medium", "guessed", "unknown"],
      description: "Confidence in brand identification.",
    },
    fabric: {
      type: "string",
      description: "Best visual estimate of fabric/material (e.g. 'Brushed Cotton Twill', 'Merino Wool', 'Linen Blend').",
    },
    seasons: {
      type: "array",
      items: { type: "string", enum: ["spring", "summer", "fall", "winter"] },
    },
    occasions: {
      type: "array",
      items: { type: "string" },
      description: "3-5 suitable occasions (e.g. 'Date Night', 'Church', 'Business Casual', 'Weekend Casual', 'Travel').",
    },
    photo_source_type: {
      type: "string",
      enum: ["hanger", "flat_lay", "worn_by_other", "mannequin", "product"],
      description: "How the garment is photographed in the uploaded image.",
    },
    best_pairings_general: {
      type: "string",
      description: "2-3 concise sentences on what colors, cuts, layers, and shoes pair best with this piece.",
    },
    wardrobe_match_ids: {
      type: "array",
      items: { type: "string" },
      description: "Up to 5 exact UUIDs from the provided existing closet list that pair exceptionally well with this piece.",
    },
    wardrobe_match_notes: {
      type: "string",
      description: "1-2 sentences explaining how to pair this piece with the matched items from the user's closet (or empty if closet is empty).",
    },
    ai_summary: {
      type: "string",
      description: "Concise garment construction & visual detail summary (collar, lapels, hardware, drape, hem) useful for virtual try-on fidelity.",
    },
  },
  required: [
    "title",
    "category",
    "subcategory",
    "primary_color",
    "secondary_colors",
    "color_hex",
    "pattern",
    "style_tags",
    "formality",
    "fit",
    "brand",
    "brand_confidence",
    "fabric",
    "seasons",
    "occasions",
    "photo_source_type",
    "best_pairings_general",
    "wardrobe_match_ids",
    "wardrobe_match_notes",
    "ai_summary",
  ],
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const auth = await authenticateRequest(req);
    if ("error" in auth) {
      return jsonResponse({ error: auth.error }, auth.status);
    }
    const { user, admin, storageAdmin } = auth;

    const body = await req.json();
    const garmentId: string | undefined = body?.garment_id;
    const captureHint: string | undefined = body?.capture_hint;

    if (!garmentId) {
      return jsonResponse({ error: "garment_id is required" }, 400);
    }

    // Fetch garment and verify ownership
    const { data: garment, error: gErr } = await admin
      .from("garments")
      .select("*")
      .eq("id", garmentId)
      .eq("user_id", user.id)
      .single();

    if (gErr || !garment) {
      return jsonResponse({ error: "Garment not found" }, 404);
    }

    // Fetch up to 80 other garments for cross-wardrobe pairing recommendations
    const { data: otherGarments } = await admin
      .from("garments")
      .select("id, title, category, subcategory, primary_color, pattern, formality, fit, style_tags, storage_location")
      .eq("user_id", user.id)
      .neq("id", garmentId)
      .neq("availability", "archived")
      .order("created_at", { ascending: false })
      .limit(80);

    const existingList = (otherGarments ?? []).map((item) => ({
      id: item.id,
      title: item.title,
      category: item.category,
      subcategory: item.subcategory,
      color: item.primary_color,
      pattern: item.pattern,
      formality: item.formality,
      fit: item.fit,
      styles: item.style_tags,
    }));

    const validOtherIds = new Set(existingList.map((x) => x.id));

    // Download garment photo from private Storage
    const image = await downloadStorageAsBase64(storageAdmin, "outfit-media", garment.photo_path);

    const hintText = captureHint || garment.capture_hint || "";
    const prompt = [
      "You are an expert wardrobe archivist, menswear/womenswear stylist, and apparel construction specialist.",
      "Analyze the photographed clothing item with extreme accuracy.",
      hintText
        ? `IMPORTANT USER FOCUS HINT: "${hintText}". Focus your evaluation strictly on that target garment and ignore any other items or people in the photo.`
        : "If a person is wearing multiple items in this photo, identify the primary featured garment (or note it clearly).",
      "Inspect closely for brand clues: visible neck tags, chest logos, embroidery, hardware engravings, distinctive stitching, or silhouette signatures. Never fabricate a brand name if there is no real visual clue — leave brand empty and set brand_confidence to 'unknown'.",
      "For ai_summary, describe exact physical details (fabric texture, collar/lapel/neckline, cuffs, buttons/zippers, drape, hem length) so a virtual try-on renderer can reproduce this exact garment faithfully.",
      existingList.length > 0
        ? `EXISTING WARDROBE ITEMS (select up to 5 compatible UUIDs for wardrobe_match_ids from ONLY this list):\n${JSON.stringify(existingList)}`
        : "EXISTING WARDROBE ITEMS: None yet (return empty array for wardrobe_match_ids and empty string for wardrobe_match_notes).",
    ].join("\n\n");

    const { interaction, modelUsed } = await callGeminiWithFallback(
      VISION_MODELS,
      (model) => ({
        model,
        store: false,
        generation_config: { thinking_level: "low" },
        input: [
          { type: "text", text: prompt },
          { type: "image", mime_type: image.mime_type, data: image.data },
        ],
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: ANALYSIS_SCHEMA,
        },
      }),
    );

    const rawText = extractOutputText(interaction);
    if (!rawText) {
      return jsonResponse({ error: `Model (${modelUsed}) returned empty analysis response` }, 502);
    }

    const parsed = parseJsonResponse(rawText);

    const safeCategory = VALID_CATEGORIES.has(String(parsed.category)) ? String(parsed.category) : "other";
    const safeFormality = VALID_FORMALITY.has(String(parsed.formality)) ? String(parsed.formality) : "casual";
    const safeSourceType = VALID_SOURCE_TYPES.has(String(parsed.photo_source_type))
      ? String(parsed.photo_source_type)
      : garment.photo_source_type || "hanger";
    const safeBrandConfidence = VALID_BRAND_CONFIDENCE.has(String(parsed.brand_confidence))
      ? String(parsed.brand_confidence)
      : "unknown";
    const safeMatchIds = Array.isArray(parsed.wardrobe_match_ids)
      ? parsed.wardrobe_match_ids.filter((id: string) => validOtherIds.has(id)).slice(0, 5)
      : [];

    const hex = typeof parsed.color_hex === "string" && /^#[0-9A-Fa-f]{6}$/.test(parsed.color_hex)
      ? parsed.color_hex
      : "#6B645C";

    const updatePayload = {
      title: String(parsed.title || garment.title || "Untitled Garment").slice(0, 140),
      category: safeCategory,
      subcategory: (parsed.subcategory as string) || null,
      primary_color: (parsed.primary_color as string) || null,
      secondary_colors: Array.isArray(parsed.secondary_colors) ? parsed.secondary_colors.slice(0, 6) : [],
      color_hex: hex,
      pattern: (parsed.pattern as string) || null,
      style_tags: Array.isArray(parsed.style_tags) ? parsed.style_tags.slice(0, 8) : [],
      formality: safeFormality,
      fit: (parsed.fit as string) || null,
      brand: garment.brand_confidence === "user_verified" ? garment.brand : ((parsed.brand as string) || null),
      brand_confidence:
        garment.brand_confidence === "user_verified" ? "user_verified" : safeBrandConfidence,
      fabric: (parsed.fabric as string) || null,
      seasons: Array.isArray(parsed.seasons) && parsed.seasons.length > 0
        ? parsed.seasons
        : ["spring", "summer", "fall", "winter"],
      occasions: Array.isArray(parsed.occasions) ? parsed.occasions.slice(0, 8) : [],
      photo_source_type: safeSourceType,
      capture_hint: hintText || null,
      best_pairings_general: (parsed.best_pairings_general as string) || null,
      wardrobe_match_ids: safeMatchIds,
      wardrobe_match_notes: (parsed.wardrobe_match_notes as string) || null,
      ai_summary: (parsed.ai_summary as string) || null,
      ai_raw: { ...parsed, _model_used: modelUsed },
      analyzed_at: new Date().toISOString(),
    };

    const { data: updated, error: upErr } = await admin
      .from("garments")
      .update(updatePayload)
      .eq("id", garmentId)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (upErr) {
      return jsonResponse({ error: `Failed to save analysis: ${upErr.message}` }, 500);
    }

    return jsonResponse({ garment: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error analyzing garment";
    return jsonResponse({ error: message }, 500);
  }
});
