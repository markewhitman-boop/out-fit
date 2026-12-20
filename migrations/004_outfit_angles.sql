-- 004_outfit_angles.sql
-- Track camera angle / orbit view for multi-angle virtual try-on renders

alter table outfit.outfit_renders
  add column if not exists camera_angle text not null default 'Front (0°)';
