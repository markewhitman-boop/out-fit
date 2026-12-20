import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {
  authenticateRequest,
  callGeminiWithFallback,
  corsHeaders,
  extractOutputText,
  jsonResponse,
  parseJsonResponse,
} from "../_shared/outfit.ts";

const STYLIST_MODELS = ["gemini-4-neon", "gemini-helium", "gemini-3.5-flash-lite"];

const RECOMMEND_SCHEMA = {
  type: "object",
  properties: {
    outfits: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: {
            type: "string",
            description: "Memorable outfit name (3-6 words, e.g. 'Coastal Smart-Casual Layers').",
          },
          garment_ids: {
            type: "array",
            items: { type: "string" },
            description: "Exact UUIDs of the wardrobe garments selected for this complete outfit.",
          },
          styling_rationale: {
            type: "string",
            description: "2 sentences explaining why these pieces work together in color, proportion, texture, and formality for the occasion.",
          },
          styling_tips: {
            type: "string",
            description: "Practical wearing tips (tucking, sleeve roll, layering open vs buttoned, collar, shoes).",
          },
          suggested_lighting: {
            type: "string",
            enum: [
              "Natural Daylight",
              "Golden Hour",
              "Soft Indoor Window",
              "Editorial Studio",
              "Warm Evening / Restaurant",
              "Overcast Outdoor",
            ],
          },
          suggested_fit: {
            type: "string",
            enum: [
              "Natural / True to Size",
              "Tailored / Fitted",
              "Relaxed / Loose",
              "Structured & Crisp",
              "Slimmer Silhouette",
            ],
          },
          suggested_styling_options: {
            type: "array",
            items: { type: "string" },
            description: "1-3 concrete styling tags like 'Untucked', 'Tucked In', 'Jacket Open', 'Sleeves Rolled'.",
          },
          suggested_background: {
            type: "string",
            enum: [
              "Keep Original Background",
              "Clean Neutral Studio",
              "Bright Home Interior",
              "Coastal Outdoor Street",
              "Warm Upscale Restaurant",
              "Modern Office / Lobby",
            ],
          },
        },
        required: [
          "title",
          "garment_ids",
          "styling_rationale",
          "styling_tips",
          "suggested_lighting",
          "suggested_fit",
          "suggested_styling_options",
          "suggested_background",
        ],
      },
    },
    wardrobe_gap_note: {
      type: "string",
      description: "Optional brief note if the wardrobe is missing a key category (e.g., no shoes or no bottoms uploaded yet).",
    },
  },
  required: ["outfits", "wardrobe_gap_note"],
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
    const { user, admin } = auth;

    const body = await req.json();
    const personId: string | null = body?.person_id ?? null;
    const occasion: string = String(body?.occasion || "Everyday Casual").slice(0, 120);
    const weather: string = String(body?.weather || "").slice(0, 80);
    const vibe: string = String(body?.vibe || "").slice(0, 120);
    const excludeUnavailable: boolean = body?.exclude_unavailable !== false;
    const storageLocations: string[] = Array.isArray(body?.storage_locations)
      ? body.storage_locations
      : [];
    const anchorGarmentIds: string[] = Array.isArray(body?.anchor_garment_ids)
      ? body.anchor_garment_ids
      : [];
    const count = Math.min(Math.max(Number(body?.count) || 3, 1), 5);

    // Fetch person context if provided
    let personContext = "";
    if (personId) {
      const { data: person } = await admin
        .from("people")
        .select("name, relationship, default_fit_preference, body_notes")
        .eq("id", personId)
        .eq("user_id", user.id)
        .single();
      if (person) {
        personContext = `Target person: ${person.name} (${person.relationship}). Preferred fit: ${person.default_fit_preference || "Natural"}. Notes: ${person.body_notes || "None"}.`;
      }
    }

    // Fetch eligible garments from user's wardrobe
    let query = admin
      .from("garments")
      .select(
        "id, title, category, subcategory, primary_color, secondary_colors, pattern, style_tags, formality, fit, brand, fabric, seasons, occasions, storage_location, availability, ai_summary, best_pairings_general, user_notes",
      )
      .eq("user_id", user.id)
      .neq("availability", "archived")
      .order("is_favorite", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(120);

    if (excludeUnavailable) {
      query = query.eq("availability", "available");
    }
    if (storageLocations.length > 0) {
      query = query.in("storage_location", storageLocations);
    }

    const { data: garments, error: gErr } = await query;
    if (gErr) {
      return jsonResponse({ error: `Failed to read wardrobe: ${gErr.message}` }, 500);
    }

    const eligible = garments ?? [];
    if (eligible.length === 0) {
      return jsonResponse(
        {
          error:
            "No eligible wardrobe items matched your current filters. Add clothing pieces or broaden your storage/availability filter.",
        },
        400,
      );
    }

    const validIds = new Set(eligible.map((g) => g.id));
    const validAnchors = anchorGarmentIds.filter((id) => validIds.has(id));

    const prompt = [
      "You are a world-class personal stylist building real, wearable outfits STRICTLY from the user's owned wardrobe inventory below.",
      `Occasion: ${occasion}`,
      weather ? `Weather / Season context: ${weather}` : "",
      vibe ? `Desired vibe / direction: ${vibe}` : "",
      personContext,
      validAnchors.length > 0
        ? `MUST INCLUDE these anchor garment UUIDs in every recommended outfit: ${JSON.stringify(validAnchors)}`
        : "",
      `Generate ${count} distinct, cohesive outfit options (fewer only if the wardrobe has very few items).`,
      "RULES:",
      "1. ONLY use exact UUIDs from the WARDROBE INVENTORY list below. Never invent or guess IDs.",
      "2. Combine logical non-conflicting slots (e.g., one top + one bottom, or one dress/suit_set, plus optional outerwear, shoes, and accessories). Do NOT combine two incompatible items in the same slot (like two pairs of pants).",
      "3. Pay close attention to color harmony, texture contrast, formality balance, and practical comfort.",
      "4. If the user's closet is missing a category (e.g. only tops uploaded so far), still create the best partial look possible from available pieces and mention what's missing in wardrobe_gap_note.",
      `WARDROBE INVENTORY (${eligible.length} pieces):\n${JSON.stringify(eligible)}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    const { interaction, modelUsed } = await callGeminiWithFallback(
      STYLIST_MODELS,
      (model) => ({
        model,
        store: false,
        generation_config: { thinking_level: "low" },
        input: [{ type: "text", text: prompt }],
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: RECOMMEND_SCHEMA,
        },
      }),
    );

    const rawText = extractOutputText(interaction);
    if (!rawText) {
      return jsonResponse({ error: `Stylist (${modelUsed}) returned empty response` }, 502);
    }

    const parsed = parseJsonResponse(rawText);
    const cleanedOutfits = (Array.isArray(parsed.outfits) ? parsed.outfits : [])
      .map((o: Record<string, unknown>) => {
        const ids = Array.isArray(o.garment_ids)
          ? [...new Set((o.garment_ids as string[]).filter((id) => validIds.has(id)))]
          : [];
        return {
          title: String(o.title || `${occasion} Look`),
          garment_ids: ids,
          styling_rationale: String(o.styling_rationale || ""),
          styling_tips: String(o.styling_tips || ""),
          suggested_lighting: String(o.suggested_lighting || "Natural Daylight"),
          suggested_fit: String(o.suggested_fit || "Natural / True to Size"),
          suggested_styling_options: Array.isArray(o.suggested_styling_options)
            ? (o.suggested_styling_options as string[]).slice(0, 4)
            : [],
          suggested_background: String(o.suggested_background || "Keep Original Background"),
        };
      })
      .filter((o: { garment_ids: string[] }) => o.garment_ids.length > 0);

    return jsonResponse({
      outfits: cleanedOutfits,
      wardrobe_gap_note: String(parsed.wardrobe_gap_note || ""),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error generating outfits";
    return jsonResponse({ error: message }, 500);
  }
});
