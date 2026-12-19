-- 001_outfit_init.sql
-- Out-Fit personal wardrobe & virtual try-on schema inside shared Supabase project (noahmore-memory)
-- Dedicated schema: outfit (strictly isolated from public, inventory, my_places, home_mgt)

create schema if not exists outfit;

grant usage on schema outfit to authenticated, service_role;

create or replace function outfit.touch_updated_at()
returns trigger
language plpgsql
set search_path = outfit, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. User profiles & preferences (multi-user + role ready from day one)
create table if not exists outfit.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  role text not null default 'member' check (role in ('admin', 'member', 'viewer')),
  default_image_model text not null default 'gemini-nano-banana-3'
    check (default_image_model in ('gemini-nano-banana-3', 'gemini-nano-banana-2.1')),
  default_image_size text not null default '2K'
    check (default_image_size in ('1K', '2K')),
  custom_storage_locations text[] not null default array[
    'Master Closet',
    'Dresser',
    'Hall Closet',
    'Attic',
    'Basement Storage',
    'Garment Bag',
    'Laundry / Dry Cleaner',
    'Travel Bag',
    'Loaned Out'
  ],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_outfit_user_profiles_updated on outfit.user_profiles;
create trigger trg_outfit_user_profiles_updated
  before update on outfit.user_profiles
  for each row execute function outfit.touch_updated_at();

-- 2. People / models ("Me" and anyone else to dress virtually)
create table if not exists outfit.people (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  relationship text not null default 'Self',
  is_default boolean not null default false,
  default_fit_preference text not null default 'Natural / True to Size',
  body_notes text,
  primary_photo_path text,
  secondary_photo_path text,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_outfit_people_user on outfit.people (user_id, archived, is_default desc, created_at desc);

drop trigger if exists trg_outfit_people_updated on outfit.people;
create trigger trg_outfit_people_updated
  before update on outfit.people
  for each row execute function outfit.touch_updated_at();

-- 3. Garments (wardrobe inventory with AI evaluation + storage location + pairings)
create table if not exists outfit.garments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  owner_person_id uuid references outfit.people(id) on delete set null,
  title text not null,
  category text not null default 'top'
    check (category in ('top', 'bottom', 'outerwear', 'dress', 'shoes', 'accessory', 'activewear', 'suit_set', 'other')),
  subcategory text,
  primary_color text,
  secondary_colors text[] not null default '{}',
  color_hex text,
  pattern text,
  style_tags text[] not null default '{}',
  formality text not null default 'casual'
    check (formality in ('casual', 'smart_casual', 'business_casual', 'business_formal', 'formal', 'active')),
  fit text,
  size_label text,
  brand text,
  brand_confidence text not null default 'unknown'
    check (brand_confidence in ('high', 'medium', 'guessed', 'user_verified', 'unknown')),
  fabric text,
  seasons text[] not null default array['spring', 'summer', 'fall', 'winter'],
  occasions text[] not null default '{}',
  photo_path text not null,
  photo_source_type text not null default 'hanger'
    check (photo_source_type in ('hanger', 'flat_lay', 'worn_by_other', 'mannequin', 'product')),
  capture_hint text,
  storage_location text not null default 'Master Closet',
  storage_sublocation text,
  availability text not null default 'available'
    check (availability in ('available', 'seasonal_stored', 'laundry', 'tailoring', 'loaned', 'archived')),
  best_pairings_general text,
  wardrobe_match_ids uuid[] not null default '{}',
  wardrobe_match_notes text,
  ai_summary text,
  ai_raw jsonb,
  user_notes text,
  is_favorite boolean not null default false,
  analyzed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_outfit_garments_user on outfit.garments (user_id, availability, created_at desc);
create index if not exists idx_outfit_garments_category on outfit.garments (user_id, category);
create index if not exists idx_outfit_garments_storage on outfit.garments (user_id, storage_location);

drop trigger if exists trg_outfit_garments_updated on outfit.garments;
create trigger trg_outfit_garments_updated
  before update on outfit.garments
  for each row execute function outfit.touch_updated_at();

-- 4. Saved Outfits (AI-recommended or custom-built looks)
create table if not exists outfit.outfits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  person_id uuid references outfit.people(id) on delete set null,
  title text not null,
  occasion text not null default 'Everyday Casual',
  source text not null default 'manual' check (source in ('ai_recommended', 'manual')),
  garment_ids uuid[] not null default '{}',
  styling_rationale text,
  styling_tips text,
  lighting_preset text not null default 'Natural Daylight',
  fit_preset text not null default 'Natural / True to Size',
  styling_options text[] not null default '{}',
  background_preset text not null default 'Keep Original Background',
  framing_preset text not null default 'Full Body',
  custom_prompt_notes text,
  cover_render_id uuid,
  is_favorite boolean not null default false,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_outfit_outfits_user on outfit.outfits (user_id, archived, created_at desc);

drop trigger if exists trg_outfit_outfits_updated on outfit.outfits;
create trigger trg_outfit_outfits_updated
  before update on outfit.outfits
  for each row execute function outfit.touch_updated_at();

-- 5. Outfit Renders (photorealistic try-on images & multi-turn refinement history)
create table if not exists outfit.outfit_renders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  outfit_id uuid references outfit.outfits(id) on delete cascade,
  person_id uuid references outfit.people(id) on delete set null,
  garment_ids uuid[] not null default '{}',
  image_path text not null,
  model_used text not null,
  image_size text not null default '2K',
  gemini_interaction_id text,
  parent_render_id uuid references outfit.outfit_renders(id) on delete set null,
  lighting_preset text,
  fit_preset text,
  styling_options text[] not null default '{}',
  background_preset text,
  framing_preset text,
  custom_instruction text,
  model_notes text,
  is_favorite boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_outfit_renders_user on outfit.outfit_renders (user_id, created_at desc);
create index if not exists idx_outfit_renders_outfit on outfit.outfit_renders (outfit_id, created_at desc);

-- Table & sequence privileges
grant select, insert, update, delete on all tables in schema outfit to authenticated;
grant all on all tables in schema outfit to service_role;
grant usage, select on all sequences in schema outfit to authenticated, service_role;

alter default privileges in schema outfit
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema outfit
  grant all on tables to service_role;
alter default privileges in schema outfit
  grant usage, select on sequences to authenticated, service_role;

-- Row Level Security (strict per-user isolation)
alter table outfit.user_profiles enable row level security;
alter table outfit.people enable row level security;
alter table outfit.garments enable row level security;
alter table outfit.outfits enable row level security;
alter table outfit.outfit_renders enable row level security;

do $$
begin
  -- user_profiles
  if not exists (select 1 from pg_policies where schemaname='outfit' and tablename='user_profiles' and policyname='outfit_profiles_owner_all') then
    create policy outfit_profiles_owner_all on outfit.user_profiles
      for all to authenticated
      using (user_id = auth.uid())
      with check (user_id = auth.uid());
  end if;

  -- people
  if not exists (select 1 from pg_policies where schemaname='outfit' and tablename='people' and policyname='outfit_people_owner_all') then
    create policy outfit_people_owner_all on outfit.people
      for all to authenticated
      using (user_id = auth.uid())
      with check (user_id = auth.uid());
  end if;

  -- garments
  if not exists (select 1 from pg_policies where schemaname='outfit' and tablename='garments' and policyname='outfit_garments_owner_all') then
    create policy outfit_garments_owner_all on outfit.garments
      for all to authenticated
      using (user_id = auth.uid())
      with check (user_id = auth.uid());
  end if;

  -- outfits
  if not exists (select 1 from pg_policies where schemaname='outfit' and tablename='outfits' and policyname='outfit_outfits_owner_all') then
    create policy outfit_outfits_owner_all on outfit.outfits
      for all to authenticated
      using (user_id = auth.uid())
      with check (user_id = auth.uid());
  end if;

  -- outfit_renders
  if not exists (select 1 from pg_policies where schemaname='outfit' and tablename='outfit_renders' and policyname='outfit_renders_owner_all') then
    create policy outfit_renders_owner_all on outfit.outfit_renders
      for all to authenticated
      using (user_id = auth.uid())
      with check (user_id = auth.uid());
  end if;
end $$;
