import { createClient } from "jsr:@supabase/supabase-js@2";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function guessMimeType(path: string, fallback = "image/jpeg"): string {
  const lower = path.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".heic")) return "image/heic";
  if (lower.endsWith(".heif")) return "image/heif";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  return fallback;
}

export async function authenticateRequest(req: Request) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return { error: "Missing Authorization header", status: 401 as const };
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const {
    data: { user },
    error: userErr,
  } = await userClient.auth.getUser();

  if (userErr || !user) {
    return { error: "Unauthorized", status: 401 as const };
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    db: { schema: "outfit" },
  });

  const storageAdmin = createClient(supabaseUrl, serviceRoleKey);

  return { user, admin, storageAdmin };
}

export async function downloadStorageAsBase64(
  // deno-lint-ignore no-explicit-any
  storageAdmin: any,
  bucket: string,
  path: string,
): Promise<{ data: string; mime_type: string }> {
  const { data: blob, error } = await storageAdmin.storage.from(bucket).download(path);
  if (error || !blob) {
    throw new Error(`Could not load media file (${path}): ${error?.message ?? "not found"}`);
  }
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const mime = blob.type && blob.type.startsWith("image/") ? blob.type : guessMimeType(path);
  return { data: uint8ToBase64(bytes), mime_type: mime };
}

export interface GeminiInteractionResponse {
  id?: string;
  status?: string;
  error?: { message?: string; code?: number };
  steps?: Array<{
    type?: string;
    content?: Array<{
      type?: string;
      text?: string;
      data?: string;
      mime_type?: string;
    }>;
  }>;
}

export async function callGeminiInteraction(
  payload: Record<string, unknown>,
  timeoutMs = 120_000,
): Promise<GeminiInteractionResponse> {
  const geminiKey = Deno.env.get("GEMINI_API_KEY");
  if (!geminiKey) {
    throw new Error("GEMINI_API_KEY secret is not configured in Supabase Edge Functions.");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": geminiKey,
        "Api-Revision": "2026-05-20",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const text = await res.text();
    let parsed: GeminiInteractionResponse;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error(`Gemini API returned non-JSON (${res.status}): ${text.slice(0, 300)}`);
    }

    if (!res.ok) {
      const msg =
        parsed?.error?.message ??
        (parsed as Record<string, unknown>)?.message ??
        text.slice(0, 400);
      console.error(`[gemini] HTTP ${res.status} on model=${payload.model}: ${msg}`);
      throw new Error(`Gemini API error (${res.status}) [${payload.model}]: ${msg}`);
    }

    if (parsed.status === "failed") {
      const msg = parsed.error?.message ?? "unknown reason";
      console.error(`[gemini] Interaction failed on model=${payload.model}: ${msg}`);
      throw new Error(`Gemini interaction failed [${payload.model}]: ${msg}`);
    }

    return parsed;
  } finally {
    clearTimeout(timer);
  }
}

export async function callGeminiWithFallback(
  models: string[],
  buildPayload: (model: string) => Record<string, unknown>,
  timeoutMs = 120_000,
): Promise<{ interaction: GeminiInteractionResponse; modelUsed: string }> {
  const errors: string[] = [];
  for (const model of models) {
    try {
      const interaction = await callGeminiInteraction(buildPayload(model), timeoutMs);
      return { interaction, modelUsed: model };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${model}: ${msg}`);
      console.error(`[gemini] Fallback after failure on ${model}: ${msg}`);
    }
  }
  throw new Error(errors.join(" | "));
}

export function parseJsonResponse(raw: string): Record<string, unknown> {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  return JSON.parse(cleaned);
}

export function extractOutputText(interaction: GeminiInteractionResponse): string {
  const chunks: string[] = [];
  for (const step of interaction.steps ?? []) {
    if (step.type !== "model_output") continue;
    for (const item of step.content ?? []) {
      if (item.type === "text" && item.text) {
        chunks.push(item.text);
      }
    }
  }
  return chunks.join("\n").trim();
}

export function extractOutputImage(
  interaction: GeminiInteractionResponse,
): { data: string; mime_type: string } | null {
  let found: { data: string; mime_type: string } | null = null;
  for (const step of interaction.steps ?? []) {
    if (step.type !== "model_output") continue;
    for (const item of step.content ?? []) {
      if (item.type === "image" && item.data) {
        found = {
          data: item.data,
          mime_type: item.mime_type || "image/jpeg",
        };
      }
    }
  }
  return found;
}
