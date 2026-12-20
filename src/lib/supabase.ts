import { createClient } from "@supabase/supabase-js";

// Publishable client-side credentials for shared project noahmore-memory (strict RLS enforced per user in schema `outfit`)
export const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || "https://kcsjrdratfiahvweaftv.supabase.co";

export const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_g6P28IepSJSWbqMEnXKfhg_1sigozkI";

export const MEDIA_BUCKET = "outfit-media";

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  db: { schema: "outfit" },
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

export async function getSignedMediaUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  const now = Date.now();
  const cached = signedUrlCache.get(path);
  if (cached && cached.expiresAt > now + 60_000) {
    return cached.url;
  }

  const { data, error } = await supabase.storage
    .from(MEDIA_BUCKET)
    .createSignedUrl(path, 60 * 60);

  if (error || !data?.signedUrl) {
    return null;
  }

  signedUrlCache.set(path, {
    url: data.signedUrl,
    expiresAt: now + 55 * 60 * 1000,
  });
  return data.signedUrl;
}

export function clearSignedUrlCache(path?: string) {
  if (path) signedUrlCache.delete(path);
  else signedUrlCache.clear();
}

export async function uploadOutfitMedia(params: {
  blob: Blob;
  contentType: string;
  ext: string;
  folder: "people" | "garments";
  entityId: string;
  prefix?: string;
}): Promise<{ path: string; signedUrl: string | null }> {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    throw new Error("Please sign in first to upload photos.");
  }

  const form = new FormData();
  form.append(
    "file",
    new File([params.blob], `upload.${params.ext}`, { type: params.contentType }),
  );
  form.append("folder", params.folder);
  form.append("entity_id", params.entityId);
  if (params.prefix) form.append("prefix", params.prefix);

  const res = await fetch(`${SUPABASE_URL}/functions/v1/outfit-upload-media`, {
    method: "POST",
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${session.access_token}`,
    },
    body: form,
  });

  const text = await res.text();
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Upload failed (${res.status})`);
  }

  if (!res.ok || typeof json.path !== "string") {
    const msg =
      (typeof json.error === "string" && json.error) ||
      (typeof json.message === "string" && json.message) ||
      `Upload failed (${res.status})`;
    throw new Error(msg);
  }

  const signedUrl = typeof json.signed_url === "string" ? json.signed_url : null;
  if (signedUrl) {
    signedUrlCache.set(json.path, {
      url: signedUrl,
      expiresAt: Date.now() + 55 * 60 * 1000,
    });
  }

  return { path: json.path, signedUrl };
}

export async function invokeOutfitFunction<T = Record<string, unknown>>(
  functionName: "outfit-analyze-garment" | "outfit-recommend" | "outfit-visualize",
  payload: Record<string, unknown>,
): Promise<T> {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    throw new Error("Please sign in first to run AI styling.");
  }

  const res = await fetch(`${SUPABASE_URL}/functions/v1/${functionName}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify(payload),
  });

  const text = await res.text();
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Server returned invalid response (${res.status})`);
  }

  if (!res.ok) {
    const msg =
      (typeof json.error === "string" && json.error) ||
      (typeof json.message === "string" && json.message) ||
      `Request failed (${res.status})`;
    throw new Error(msg);
  }

  return json as T;
}
