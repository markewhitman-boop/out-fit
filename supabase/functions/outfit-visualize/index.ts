import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {
  authenticateRequest,
  base64ToUint8,
  callGeminiInteraction,
  corsHeaders,
  downloadStorageAsBase64,
  extractOutputImage,
  extractOutputText,
  jsonResponse,
} from "../_shared/outfit.ts";

const ALLOWED_MODELS = new Set(["gemini-nano-banana-3", "gemini-nano-banana-2.1"]);
const ALLOWED_SIZES = new Set(["1K", "2K"]);

function sourceExtractionNote(sourceType: string | null, captureHint: string | null): string {
  const hint = captureHint ? ` User focus note: "${captureHint}".` : "";
  switch (sourceType) {
    case "worn_by_other":
      return `This garment photo shows ANOTHER person wearing the item. Extract ONLY the described garment itself — completely discard that other person's face, body, hands, pose, background, and any other clothing they are wearing.${hint}`;
    case "hanger":
      return `This garment is photographed hanging on a hanger. Remove the hanger and background completely and reconstruct realistic 3D drape, shoulder structure, and natural gravity on the target person's body.${hint}`;
    case "flat_lay":
      return `This garment is photographed flat-lay. Lift it off the surface and reconstruct authentic 3D body contour, natural folds, and realistic fabric drape on the target person.${hint}`;
    case "mannequin":
      return `This garment is photographed on a mannequin. Remove the mannequin completely and drape the garment naturally onto the target person.${hint}`;
    default:
      return `Extract ONLY this garment with exact fabric texture, color, pattern scale, and construction details.${hint}`;
  }
}

function angleDirective(cameraAngle: string): string {
  switch (cameraAngle) {
    case "3/4 Right (45° R)":
      return "CAMERA ANGLE — 3/4 RIGHT VIEW (45°): Show the subject turned 45 degrees so their right side and shoulder are closer to the camera while their face remains clearly recognizable in a natural three-quarter turn. Show realistic side-chest drape, sleeve contour, lapel angle, and trouser profile.";
    case "Right Profile (90° R)":
      return "CAMERA ANGLE — RIGHT SIDE PROFILE (90°): Orbit the camera 90 degrees to the subject's right side for a clean full side-profile view. Keep the exact same person, hair profile, posture, outfit, lighting, and setting. Clearly show sleeve length, jacket/shirt hang front-to-back, trouser silhouette, and shoe profile.";
    case "Back View (180°)":
      return "CAMERA ANGLE — FULL BACK VIEW (180°): Orbit the camera 180 degrees directly behind the subject to show the complete rear view of the exact same person wearing the exact same outfit in the exact same room/setting and lighting. Accurately render the back of the head/hair, shoulder yoke, collar/back seams, jacket vents or shirttail hem, trouser seat/pockets/hems, and heels of shoes.";
    case "Left Profile (90° L)":
      return "CAMERA ANGLE — LEFT SIDE PROFILE (90°): Orbit the camera 90 degrees to the subject's left side for a clean full side-profile view. Keep the exact same person, hair profile, posture, outfit, lighting, and setting. Clearly show sleeve length, front-to-back garment drape, trouser silhouette, and shoe profile.";
    case "3/4 Left (45° L)":
      return "CAMERA ANGLE — 3/4 LEFT VIEW (45°): Show the subject turned 45 degrees so their left side and shoulder are closer to the camera while their face remains clearly recognizable in a natural three-quarter turn. Show realistic side-chest drape, sleeve contour, lapel angle, and trouser profile.";
    default:
      return "CAMERA ANGLE — FRONT VIEW (0°): Natural straight-on front view facing the camera.";
  }
}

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
    const personId: string | undefined = body?.person_id;
    const garmentIds: string[] = Array.isArray(body?.garment_ids) ? body.garment_ids : [];
    const outfitId: string | null = body?.outfit_id ?? null;
    const refineRenderId: string | null = body?.refine_render_id ?? null;

    const model = ALLOWED_MODELS.has(body?.model) ? body.model : "gemini-nano-banana-3";
    const imageSize = ALLOWED_SIZES.has(body?.image_size) ? body.image_size : "2K";

    const lightingPreset = String(body?.lighting_preset || "Natural Daylight");
    const fitPreset = String(body?.fit_preset || "Natural / True to Size");
    const stylingOptions: string[] = Array.isArray(body?.styling_options)
      ? body.styling_options.map(String)
      : [];
    const backgroundPreset = String(body?.background_preset || "Keep Original Background");
    const framingPreset = String(body?.framing_preset || "Full Body");
    const cameraAngle = String(body?.camera_angle || "Front (0°)");
    const customInstruction = String(body?.custom_instruction || "").trim();

    if (!personId) {
      return jsonResponse({ error: "person_id is required" }, 400);
    }
    if (garmentIds.length === 0) {
      return jsonResponse({ error: "Select at least one garment to visualize" }, 400);
    }
    if (garmentIds.length > 8) {
      return jsonResponse({ error: "Select up to 8 garments per try-on render" }, 400);
    }

    // Load target person (verify ownership)
    const { data: person, error: pErr } = await admin
      .from("people")
      .select("*")
      .eq("id", personId)
      .eq("user_id", user.id)
      .single();

    if (pErr || !person) {
      return jsonResponse({ error: "Person profile not found" }, 404);
    }
    if (!person.primary_photo_path) {
      return jsonResponse(
        { error: `Please upload a reference photo for ${person.name} first.` },
        400,
      );
    }

    // Load selected garments (verify ownership)
    const { data: garments, error: gErr } = await admin
      .from("garments")
      .select("*")
      .eq("user_id", user.id)
      .in("id", garmentIds);

    if (gErr || !garments || garments.length === 0) {
      return jsonResponse({ error: "Selected garments not found" }, 404);
    }

    // Preserve requested order
    const garmentMap = new Map(garments.map((g) => [g.id, g]));
    const orderedGarments = garmentIds
      .map((id) => garmentMap.get(id))
      .filter((g): g is NonNullable<typeof g> => Boolean(g));

    // Check if we can chain a conversational refinement from an existing render
    let parentRender: {
      id: string;
      gemini_interaction_id: string | null;
      model_used: string;
      garment_ids: string[];
    } | null = null;

    if (refineRenderId) {
      const { data: prev } = await admin
        .from("outfit_renders")
        .select("id, gemini_interaction_id, model_used, garment_ids")
        .eq("id", refineRenderId)
        .eq("user_id", user.id)
        .single();
      if (prev && prev.gemini_interaction_id && prev.model_used === model) {
        parentRender = prev;
      }
    }

    const inputParts: Array<Record<string, unknown>> = [];
    let usePreviousInteractionId: string | undefined;

    if (parentRender?.gemini_interaction_id) {
      // Multi-turn conversational refinement!
      usePreviousInteractionId = parentRender.gemini_interaction_id;

      // Include any newly added garments that weren't in the previous render
      const prevSet = new Set(parentRender.garment_ids ?? []);
      const addedGarments = orderedGarments.filter((g) => !prevSet.has(g.id));

      const addedDescriptions: string[] = [];
      for (const g of addedGarments) {
        const img = await downloadStorageAsBase64(storageAdmin, "outfit-media", g.photo_path);
        inputParts.push({ type: "image", mime_type: img.mime_type, data: img.data });
        addedDescriptions.push(
          `- NEW GARMENT TO SWAP/ADD: ${g.title} (${g.category}${g.subcategory ? ` / ${g.subcategory}` : ""}, ${g.primary_color || ""} ${g.pattern || ""}, ${g.fabric || ""}). ${sourceExtractionNote(g.photo_source_type, g.capture_hint)} Details: ${g.ai_summary || ""}`,
        );
      }

      const fullGarmentSummary = orderedGarments
        .map(
          (g) =>
            `- ${g.title} (${g.category}, ${g.primary_color || ""} ${g.pattern || ""}, ${g.fit || "regular"} fit)`,
        )
        .join("\n");

      const refinePrompt = [
        "Refine the previous virtual try-on photograph while STRICTLY preserving the exact same person's identity, facial features, hair, skin tone, body proportions, exact garments, fabric textures, and photorealistic camera look.",
        angleDirective(cameraAngle),
        "Apply these styling, lighting, fit, and composition settings:",
        `- Camera Angle: ${cameraAngle}`,
        `- Lighting: ${lightingPreset}`,
        `- Fit & Drape: ${fitPreset}`,
        `- Styling Details: ${stylingOptions.length > 0 ? stylingOptions.join(", ") : "Natural styling"}`,
        `- Background / Setting: ${backgroundPreset}`,
        `- Camera Framing: ${framingPreset}`,
        customInstruction ? `- Specific User Refinement Request: ${customInstruction}` : "",
        `Active outfit pieces to be visibly worn:\n${fullGarmentSummary}`,
        addedDescriptions.length > 0 ? addedDescriptions.join("\n") : "",
        "Ensure natural fabric folds, accurate shadows matching the requested lighting, consistent room/background perspective for this camera angle, clean seams, and zero artificial collage artifacts. Output a single ultra-realistic photograph.",
      ]
        .filter(Boolean)
        .join("\n\n");

      inputParts.unshift({ type: "text", text: refinePrompt });
    } else {
      // Fresh full photorealistic virtual try-on render from original person + garment photos
      const primaryPersonImg = await downloadStorageAsBase64(
        storageAdmin,
        "outfit-media",
        person.primary_photo_path,
      );

      let secondaryPersonImg: { data: string; mime_type: string } | null = null;
      if (person.secondary_photo_path) {
        try {
          secondaryPersonImg = await downloadStorageAsBase64(
            storageAdmin,
            "outfit-media",
            person.secondary_photo_path,
          );
        } catch {
          secondaryPersonImg = null;
        }
      }

      const garmentImages: Array<{
        garment: (typeof orderedGarments)[number];
        image: { data: string; mime_type: string };
      }> = [];

      for (const g of orderedGarments) {
        const img = await downloadStorageAsBase64(storageAdmin, "outfit-media", g.photo_path);
        garmentImages.push({ garment: g, image: img });
      }

      let refIndex = 1;
      const manifestLines: string[] = [];

      // Attach person image(s)
      manifestLines.push(
        `IMAGE ${refIndex} — TARGET PERSON PRIMARY REFERENCE (${person.name}): Lock this person's exact face, facial structure, expression, hair, skin tone, age, height, body build, and natural proportions.${person.body_notes ? ` Notes: ${person.body_notes}.` : ""}`,
      );
      refIndex++;

      if (secondaryPersonImg) {
        manifestLines.push(
          `IMAGE ${refIndex} — TARGET PERSON SECONDARY REFERENCE (${person.name}): Additional angle/likeness reference for facial and hair accuracy.`,
        );
        refIndex++;
      }

      // Attach garment images
      for (const entry of garmentImages) {
        const g = entry.garment;
        manifestLines.push(
          `IMAGE ${refIndex} — GARMENT TO WEAR: "${g.title}" | Category: ${g.category}${g.subcategory ? ` (${g.subcategory})` : ""} | Color/Pattern: ${g.primary_color || "as shown"}${g.pattern ? `, ${g.pattern}` : ""} | Fabric: ${g.fabric || "as shown"} | Brand/Style: ${g.brand || "as shown"} | Cut: ${g.fit || "as shown"}. ${sourceExtractionNote(g.photo_source_type, g.capture_hint)} Construction details: ${g.ai_summary || "Preserve exact texture, trim, hardware, and color."}`,
        );
        refIndex++;
      }

      const tryOnPrompt = [
        "VIRTUAL TRY-ON PHOTOGRAPHY DIRECTIVE — ULTRA-PHOTOREALISTIC OUTPUT",
        `Generate a single, authentic, candid-quality photograph of ${person.name} wearing the exact wardrobe items supplied in the garment reference images.`,
        "IMAGE REFERENCE MANIFEST:",
        manifestLines.join("\n"),
        "STRICT VISUAL FIDELITY RULES:",
        "1. IDENTITY LOCK: The person in the output MUST be unmistakably the exact person from Image 1 (same face, hair, skin tone, body shape, hands). Do not beautify, alter age, or morph facial features.",
        "2. EXACT GARMENT TRANSFER: Replicate every garment's exact color tone, weave/fabric texture, print scale, collar/lapel shape, buttons/zippers, logos, and hem length from its garment photo. Ignore all hangers, tags, backdrops, or other models from the garment photos.",
        "3. PHYSICAL REALISM: Render true-to-life garment layering (e.g., shirt collar and cuffs interacting realistically with outerwear/sweaters), natural fabric gravity, soft creases at elbows/waist/knees, realistic waist tucking, and consistent contact shadows.",
        "4. UNSPECIFIED SLOTS: If the user selected only partial clothing (for example, only a jacket or only a top without pants/shoes), pair it seamlessly with understated neutral basics (or retain the person's existing lower/upper clothing from Image 1) so the photo looks completely natural.",
        "5. PHOTOGRAPHY & STYLING CONTROLS:",
        `   - ${angleDirective(cameraAngle)}`,
        `   - Lighting: ${lightingPreset}`,
        `   - Fit & Drape: ${fitPreset}`,
        `   - Styling Details: ${stylingOptions.length > 0 ? stylingOptions.join(", ") : "Natural relaxed styling"}`,
        `   - Setting / Background: ${backgroundPreset === "Keep Original Background" ? "Keep the natural environment and lighting ambiance consistent with Image 1's setting" : backgroundPreset}`,
        `   - Framing: ${framingPreset} (vertical 3:4 portrait, shot on a 50mm lens, natural skin texture, zero CGI gloss or AI plastic sheen)`,
        customInstruction ? `   - Custom User Instruction: ${customInstruction}` : "",
      ]
        .filter(Boolean)
        .join("\n\n");

      inputParts.push({ type: "text", text: tryOnPrompt });
      inputParts.push({
        type: "image",
        mime_type: primaryPersonImg.mime_type,
        data: primaryPersonImg.data,
      });
      if (secondaryPersonImg) {
        inputParts.push({
          type: "image",
          mime_type: secondaryPersonImg.mime_type,
          data: secondaryPersonImg.data,
        });
      }
      for (const entry of garmentImages) {
        inputParts.push({
          type: "image",
          mime_type: entry.image.mime_type,
          data: entry.image.data,
        });
      }
    }

    const buildVisualizePayload = (targetModel: string): Record<string, unknown> => {
      const reqBody: Record<string, unknown> = {
        model: targetModel,
        store: true,
        input: inputParts,
        response_modalities: ["text", "image"],
        generation_config: {
          thinking_level: "high",
        },
        response_format:
          targetModel === "gemini-nano-banana-3"
            ? {
                type: "image",
                aspect_ratio: "3:4",
                image_size: imageSize,
                mime_type: "image/jpeg",
              }
            : {
                type: "image",
                aspect_ratio: "3:4",
                image_size: imageSize,
              },
      };
      if (usePreviousInteractionId && targetModel === model) {
        reqBody.previous_interaction_id = usePreviousInteractionId;
      }
      return reqBody;
    };

    const candidateModels =
      usePreviousInteractionId
        ? [model]
        : [
            model,
            model === "gemini-nano-banana-3" ? "gemini-nano-banana-2.1" : "gemini-nano-banana-3",
            "gemini-3-pro-image",
          ];

    let interaction;
    let effectiveModel = model;
    const vizErrors: string[] = [];
    for (const candidate of candidateModels) {
      try {
        interaction = await callGeminiInteraction(buildVisualizePayload(candidate), 145_000);
        effectiveModel = candidate;
        break;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        vizErrors.push(`${candidate}: ${msg}`);
        console.error(`[outfit-visualize] Failed on ${candidate}: ${msg}`);
      }
    }
    if (!interaction) {
      throw new Error(vizErrors.join(" | "));
    }
    const outImage = extractOutputImage(interaction);
    const modelNotes = extractOutputText(interaction);

    if (!outImage?.data) {
      return jsonResponse(
        {
          error:
            modelNotes ||
            "Image generation did not return an image. Try adjusting lighting/custom notes or switching model.",
        },
        502,
      );
    }

    // Store rendered try-on photo in private Storage bucket under user's folder
    const renderId = crypto.randomUUID();
    const ext = outImage.mime_type.includes("png") ? "png" : "jpg";
    const imagePath = `${user.id}/renders/${renderId}.${ext}`;
    const bytes = base64ToUint8(outImage.data);

    const { error: uploadErr } = await storageAdmin.storage
      .from("outfit-media")
      .upload(imagePath, bytes, {
        contentType: outImage.mime_type,
        upsert: false,
      });

    if (uploadErr) {
      return jsonResponse({ error: `Failed to save render image: ${uploadErr.message}` }, 500);
    }

    const { data: renderRow, error: insertErr } = await admin
      .from("outfit_renders")
      .insert({
        id: renderId,
        user_id: user.id,
        outfit_id: outfitId,
        person_id: personId,
        garment_ids: orderedGarments.map((g) => g.id),
        image_path: imagePath,
        model_used: effectiveModel,
        image_size: imageSize,
        gemini_interaction_id: interaction.id ?? null,
        parent_render_id: parentRender?.id ?? null,
        camera_angle: cameraAngle,
        lighting_preset: lightingPreset,
        fit_preset: fitPreset,
        styling_options: stylingOptions,
        background_preset: backgroundPreset,
        framing_preset: framingPreset,
        custom_instruction: customInstruction || null,
        model_notes: modelNotes || null,
      })
      .select("*")
      .single();

    if (insertErr) {
      return jsonResponse({ error: `Failed to save render record: ${insertErr.message}` }, 500);
    }

    // If linked to a saved outfit, update its cover_render_id & latest visualization preferences
    if (outfitId) {
      await admin
        .from("outfits")
        .update({
          cover_render_id: renderId,
          garment_ids: orderedGarments.map((g) => g.id),
          lighting_preset: lightingPreset,
          fit_preset: fitPreset,
          styling_options: stylingOptions,
          background_preset: backgroundPreset,
          framing_preset: framingPreset,
          custom_prompt_notes: customInstruction || null,
        })
        .eq("id", outfitId)
        .eq("user_id", user.id);
    }

    const { data: signed } = await storageAdmin.storage
      .from("outfit-media")
      .createSignedUrl(imagePath, 60 * 60);

    return jsonResponse({
      render: renderRow,
      signed_url: signed?.signedUrl ?? null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error generating try-on render";
    return jsonResponse({ error: message }, 500);
  }
});
