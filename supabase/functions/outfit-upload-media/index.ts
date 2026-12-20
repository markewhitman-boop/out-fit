import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {
  authenticateRequest,
  corsHeaders,
  jsonResponse,
} from "../_shared/outfit.ts";

const ALLOWED_FOLDERS = new Set(["people", "garments"]);
const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BYTES = 20 * 1024 * 1024;

function extForMime(mime: string, fallback = "jpg"): string {
  switch (mime) {
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/heic":
      return "heic";
    case "image/heif":
      return "heif";
    case "image/jpeg":
      return "jpg";
    default:
      return fallback;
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
    const { user, storageAdmin } = auth;

    const form = await req.formData();
    const file = form.get("file");
    const folder = String(form.get("folder") || "");
    const entityId = String(form.get("entity_id") || "");
    const prefixRaw = String(form.get("prefix") || "").replace(/[^a-z0-9_-]/gi, "");

    if (!(file instanceof File)) {
      return jsonResponse({ error: "Missing image file" }, 400);
    }
    if (!ALLOWED_FOLDERS.has(folder)) {
      return jsonResponse({ error: "Invalid upload folder" }, 400);
    }
    if (!UUID_RE.test(entityId)) {
      return jsonResponse({ error: "Invalid entity_id" }, 400);
    }
    if (file.size <= 0 || file.size > MAX_BYTES) {
      return jsonResponse({ error: "Image must be between 1 byte and 20 MB" }, 400);
    }

    const mime = ALLOWED_MIME_TYPES.has(file.type) ? file.type : "image/jpeg";
    const ext = extForMime(mime);
    const filename = `${prefixRaw ? `${prefixRaw}-` : ""}${crypto.randomUUID()}.${ext}`;
    const path = `${user.id}/${folder}/${entityId}/${filename}`;

    const bytes = new Uint8Array(await file.arrayBuffer());

    const { error: uploadErr } = await storageAdmin.storage
      .from("outfit-media")
      .upload(path, bytes, {
        contentType: mime,
        upsert: false,
      });

    if (uploadErr) {
      return jsonResponse({ error: `Storage upload failed: ${uploadErr.message}` }, 500);
    }

    const { data: signed } = await storageAdmin.storage
      .from("outfit-media")
      .createSignedUrl(path, 60 * 60);

    return jsonResponse({
      path,
      signed_url: signed?.signedUrl ?? null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected upload error";
    return jsonResponse({ error: message }, 500);
  }
});
