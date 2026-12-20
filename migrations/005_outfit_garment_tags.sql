-- 005_outfit_garment_tags.sql
-- Add optional clothing tag / care label photo paths and extracted care instructions to garments

alter table outfit.garments
  add column if not exists tag_photo_paths text[] not null default '{}',
  add column if not exists care_instructions text;
