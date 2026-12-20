export type GarmentCategory =
  | "top"
  | "bottom"
  | "outerwear"
  | "dress"
  | "shoes"
  | "accessory"
  | "activewear"
  | "suit_set"
  | "other";

export type GarmentFormality =
  | "casual"
  | "smart_casual"
  | "business_casual"
  | "business_formal"
  | "formal"
  | "active";

export type PhotoSourceType =
  | "hanger"
  | "flat_lay"
  | "worn_by_other"
  | "mannequin"
  | "product";

export type BrandConfidence =
  | "high"
  | "medium"
  | "guessed"
  | "user_verified"
  | "unknown";

export type GarmentAvailability =
  | "available"
  | "seasonal_stored"
  | "laundry"
  | "tailoring"
  | "loaned"
  | "archived";

export type ImageModelId = "gemini-nano-banana-3" | "gemini-nano-banana-2.1";
export type ImageSizeId = "1K" | "2K";

export interface UserProfile {
  user_id: string;
  display_name: string | null;
  role: "admin" | "member" | "viewer";
  default_image_model: ImageModelId;
  default_image_size: ImageSizeId;
  custom_storage_locations: string[];
  created_at: string;
  updated_at: string;
}

export interface Person {
  id: string;
  user_id: string;
  name: string;
  relationship: string;
  is_default: boolean;
  default_fit_preference: string;
  body_notes: string | null;
  primary_photo_path: string | null;
  secondary_photo_path: string | null;
  archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface Garment {
  id: string;
  user_id: string;
  owner_person_id: string | null;
  title: string;
  category: GarmentCategory;
  subcategory: string | null;
  primary_color: string | null;
  secondary_colors: string[];
  color_hex: string | null;
  pattern: string | null;
  style_tags: string[];
  formality: GarmentFormality;
  fit: string | null;
  size_label: string | null;
  brand: string | null;
  brand_confidence: BrandConfidence;
  fabric: string | null;
  care_instructions: string | null;
  seasons: string[];
  occasions: string[];
  photo_path: string;
  tag_photo_paths: string[];
  photo_source_type: PhotoSourceType;
  capture_hint: string | null;
  storage_location: string;
  storage_sublocation: string | null;
  availability: GarmentAvailability;
  best_pairings_general: string | null;
  wardrobe_match_ids: string[];
  wardrobe_match_notes: string | null;
  ai_summary: string | null;
  user_notes: string | null;
  is_favorite: boolean;
  analyzed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Outfit {
  id: string;
  user_id: string;
  person_id: string | null;
  title: string;
  occasion: string;
  source: "ai_recommended" | "manual";
  garment_ids: string[];
  styling_rationale: string | null;
  styling_tips: string | null;
  lighting_preset: string;
  fit_preset: string;
  styling_options: string[];
  background_preset: string;
  framing_preset: string;
  custom_prompt_notes: string | null;
  cover_render_id: string | null;
  is_favorite: boolean;
  archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface OutfitRender {
  id: string;
  user_id: string;
  outfit_id: string | null;
  person_id: string | null;
  garment_ids: string[];
  image_path: string;
  model_used: string;
  image_size: string;
  gemini_interaction_id: string | null;
  parent_render_id: string | null;
  camera_angle: string | null;
  lighting_preset: string | null;
  fit_preset: string | null;
  styling_options: string[];
  background_preset: string | null;
  framing_preset: string | null;
  custom_instruction: string | null;
  model_notes: string | null;
  is_favorite: boolean;
  created_at: string;
}

export interface RecommendedOutfit {
  title: string;
  garment_ids: string[];
  styling_rationale: string;
  styling_tips: string;
  suggested_lighting: string;
  suggested_fit: string;
  suggested_styling_options: string[];
  suggested_background: string;
}

export const DEFAULT_STORAGE_LOCATIONS = [
  "Master Closet",
  "Dresser",
  "Hall Closet",
  "Attic",
  "Basement Storage",
  "Garment Bag",
  "Laundry / Dry Cleaner",
  "Travel Bag",
  "Loaned Out",
];

export const GARMENT_CATEGORIES: Array<{ value: GarmentCategory; label: string }> = [
  { value: "top", label: "Tops" },
  { value: "bottom", label: "Bottoms" },
  { value: "outerwear", label: "Outerwear" },
  { value: "dress", label: "Dresses" },
  { value: "suit_set", label: "Suits & Sets" },
  { value: "shoes", label: "Shoes" },
  { value: "accessory", label: "Accessories" },
  { value: "activewear", label: "Activewear" },
  { value: "other", label: "Other" },
];

export const FORMALITY_OPTIONS: Array<{ value: GarmentFormality; label: string }> = [
  { value: "casual", label: "Casual" },
  { value: "smart_casual", label: "Smart Casual" },
  { value: "business_casual", label: "Business Casual" },
  { value: "business_formal", label: "Business Formal" },
  { value: "formal", label: "Formal" },
  { value: "active", label: "Active / Outdoor" },
];

export const PHOTO_SOURCE_OPTIONS: Array<{ value: PhotoSourceType; label: string; hint: string }> = [
  { value: "hanger", label: "On a Hanger", hint: "AI removes hanger & reconstructs 3D drape" },
  { value: "flat_lay", label: "Laid Flat", hint: "AI lifts flat garment onto natural body contours" },
  { value: "worn_by_other", label: "Worn by Someone Else", hint: "AI extracts only this garment & discards the other wearer" },
  { value: "mannequin", label: "Mannequin", hint: "AI transfers garment off mannequin" },
  { value: "product", label: "Store / Product Photo", hint: "Clean retail or catalog shot" },
];

export const AVAILABILITY_OPTIONS: Array<{ value: GarmentAvailability; label: string }> = [
  { value: "available", label: "Ready to Wear" },
  { value: "seasonal_stored", label: "Stored (Seasonal)" },
  { value: "laundry", label: "Laundry / Cleaners" },
  { value: "tailoring", label: "At Tailor" },
  { value: "loaned", label: "Loaned Out" },
  { value: "archived", label: "Archived" },
];

export const OCCASION_PRESETS = [
  "Everyday Casual",
  "Church / Sunday",
  "Date Night",
  "Business Casual",
  "Smart Dinner",
  "Wedding Guest",
  "Coastal Weekend",
  "Cold Weather Outdoor",
  "Travel Day",
  "Formal Event",
];

export const LIGHTING_PRESETS = [
  "Natural Daylight",
  "Golden Hour",
  "Soft Indoor Window",
  "Editorial Studio",
  "Warm Evening / Restaurant",
  "Overcast Outdoor",
];

export const FIT_PRESETS = [
  "Natural / True to Size",
  "Tailored / Fitted",
  "Relaxed / Loose",
  "Structured & Crisp",
  "Slimmer Silhouette",
];

export const STYLING_OPTIONS = [
  "Untucked",
  "Tucked In",
  "Half-Tuck",
  "Jacket Open",
  "Jacket Buttoned",
  "Sleeves Rolled",
  "Collar Open",
  "Belt Visible",
];

export const BACKGROUND_PRESETS = [
  "Keep Original Background",
  "Clean Neutral Studio",
  "Bright Home Interior",
  "Coastal Outdoor Street",
  "Warm Upscale Restaurant",
  "Modern Office / Lobby",
];

export const FRAMING_PRESETS = ["Full Body", "Three-Quarter (Knees Up)", "Upper Body"];

export const CAMERA_ANGLES = [
  { id: "Front (0°)", short: "Front", deg: 0 },
  { id: "3/4 Right (45° R)", short: "45° R", deg: 45 },
  { id: "Right Profile (90° R)", short: "90° R", deg: 90 },
  { id: "Back View (180°)", short: "Back", deg: 180 },
  { id: "Left Profile (90° L)", short: "90° L", deg: 270 },
  { id: "3/4 Left (45° L)", short: "45° L", deg: 315 },
] as const;
