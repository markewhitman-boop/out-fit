# Out-Fit Architecture & Decisions Log

## System Overview

| Layer | Implementation |
|---|---|
| Front end | Vite + React 19 + TypeScript + Tailwind CSS v4 (mobile-first PWA) |
| Hosting | GitHub Pages via `.github/workflows/deploy.yml` (`base: "./"`) |
| Database | Shared Supabase Postgres `noahmore-memory` (`kcsjrdratfiahvweaftv`), dedicated `outfit` schema |
| Auth | Supabase Auth (Email/Password + Magic Link), strict `user_id = auth.uid()` RLS on every table |
| Media Storage | Private bucket `outfit-media` with folder RLS (`{user_id}/garments`, `{user_id}/people`, `{user_id}/renders`) |
| AI Vision & Styling | Supabase Edge Functions calling Gemini Interactions API (`v1beta`, `Api-Revision: 2026-05-20`) using server-side `GEMINI_API_KEY` secret |

## Architectural Decisions Log

1. **Dedicated `outfit` schema inside shared `noahmore-memory` project:** Consolidates personal apps cleanly without touching `public`, `inventory`, `my_places`, or `home_mgt`. `003_outfit_expose_schema.sql` dynamically appends `outfit` to `pgrst.db_schemas`.
2. **Gemini Interactions API (`gemini-4-hydrogen` + `gemini-nano-banana-3` / `gemini-nano-banana-2.1`):**
   - One server-side `GEMINI_API_KEY` powers both structured garment evaluation / outfit matching and photorealistic multi-garment virtual try-on.
   - `outfit-visualize` stores each render's `gemini_interaction_id`, allowing surgical follow-up edits ("Refine This Render") via `previous_interaction_id` so the user's face and pose remain consistent while adjusting lighting, fit, tucking, or swapping a piece.
   - Garment photos explicitly carry `photo_source_type` (`hanger`, `flat_lay`, `worn_by_other`, `mannequin`, `product`) plus optional `capture_hint`, instructing Nano Banana 3 to strip away hangers or another person's body/clothing.
3. **Edge Function JWT verification (`--no-verify-jwt` + explicit `auth.getUser()`):** Matches the working pattern on `noahmore-memory` so `sb_publishable_*` keys and user sessions authenticate reliably without gateway JWT mismatch errors.
4. **Archive, never delete:** Garments, people, and saved looks use soft-archiving (`availability = 'archived'` or `archived = true`) to protect wardrobe history.
5. **Server-side media upload via `outfit-upload-media` Edge Function:** On the shared `noahmore-memory` project, another app's `storage.objects` `INSERT` policy (`northstar_private_objects_owner_insert_aal2`) references `archive_noahmore.source_registrations` inline, causing Postgres to reject direct browser `authenticated` storage inserts with `permission denied for table source_registrations`. Routing Out-Fit photo uploads through `outfit-upload-media` verifies the user's JWT, enforces `${user.id}/{folder}/{entity_id}/...` ownership and image MIME/size limits, and writes cleanly via `service_role` without touching Northstar's schema or policies.

## Supabase Dashboard Settings Checklist

SQL migrations cannot update Auth redirect URLs. Confirm in **Supabase Dashboard -> Authentication -> URL Configuration -> Redirect URLs**:
- `https://markewhitman-boop.github.io/out-fit/`
- `https://markewhitman-boop.github.io/out-fit/*`
- `http://localhost:5173/` (optional for local dev)

Verify in **Supabase Dashboard -> Settings -> API -> Exposed schemas**:
- `public, graphql_public, inventory, my_places, home_mgt, outfit`

## Open Items / Future Enhancements

- Bulk multi-photo closet import queue (snap 10 pieces in a row and analyze in background).
- Seasonal packing list generator (e.g., "3-day coastal trip capsule from my closet").
- Optional household sharing role (`outfit.user_profiles.role` is already provisioned for future multi-member family closets).
