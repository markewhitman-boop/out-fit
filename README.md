# Out-Fit — Personal Wardrobe & Photorealistic Try-On Studio

Mobile-first iPhone web app for cataloging clothing, tracking exact storage locations (Closet, Attic, Dresser, etc.), recommending occasion-based outfits from what you actually own, and generating photorealistic virtual try-on renders of yourself or others.

- **Live App (GitHub Pages):** `https://markewhitman-boop.github.io/out-fit/`
- **Backend:** Shared Supabase project `noahmore-memory` (`kcsjrdratfiahvweaftv`), isolated in dedicated schema `outfit` + private bucket `outfit-media`
- **AI Engine (Server-side Edge Functions):**
  - `outfit-analyze-garment` (`gemini-4-hydrogen`): Evaluates color, pattern, style, fit, brand/maker, fabric, occasions, photo source type (hanger / flat lay / worn by someone else), and best pairings (general + matched items already in your closet).
  - `outfit-recommend` (`gemini-4-hydrogen`): Builds occasion-driven outfits strictly from your eligible wardrobe inventory, respecting storage location and availability filters.
  - `outfit-visualize` (`gemini-nano-banana-3` default, `gemini-nano-banana-2.1` selectable): Generates photorealistic try-on images from person reference photo(s) + garment photos (extracting garments off hangers or off other people) and supports multi-turn refinements (`previous_interaction_id`) for lighting, fit, tuck/layering, background, framing, and garment swaps.

## Local Development

```powershell
npm install
npm run dev
```

## Build

```powershell
npm run build
```

## Supabase Migrations & Functions

All migrations live in [`migrations/`](./migrations) and are applied to `noahmore-memory`:
1. `001_outfit_init.sql` — `outfit` schema, tables (`user_profiles`, `people`, `garments`, `outfits`, `outfit_renders`), triggers, and strict per-user RLS policies.
2. `002_outfit_storage.sql` — Private `outfit-media` bucket + per-user folder RLS (`{user_id}/...`).
3. `003_outfit_expose_schema.sql` — Appends `outfit` to PostgREST `pgrst.db_schemas` without altering existing schemas.

Edge Functions live in [`supabase/functions/`](./supabase/functions):
- `outfit-analyze-garment`
- `outfit-recommend`
- `outfit-visualize`

See [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) for the decisions log, dashboard settings checklist, and deployment notes.
