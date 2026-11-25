import { CelestialBody } from "./types";

export interface SpriteBounds {
  sx: number;
  sy: number;
  sWidth: number;
  sHeight: number;
}

/**
 * Pixel-exact normalized square crop boundaries for the 512x512 circular-alpha
 * astronomical assets located in /assets/planets/. Every texture has been
 * mathematically circle-fitted (diameter 504px, 4px anti-aliased margin) so all
 * heavenly bodies render with razor-sharp spherical geometry and zero halos.
 */
const NORMALIZED_512_BOUNDS: SpriteBounds = {
  sx: 4,
  sy: 4,
  sWidth: 504,
  sHeight: 504,
};

export const PLANET_SPRITE_BOUNDS: Record<string, SpriteBounds> = {
  // Bespoke NASA/astrophysical stars & exotic heavenly bodies
  "star_sun.png": NORMALIZED_512_BOUNDS,
  "star_red_giant.png": NORMALIZED_512_BOUNDS,
  "star_pulsar.png": NORMALIZED_512_BOUNDS,
  "dark_repulsor.png": NORMALIZED_512_BOUNDS,
  "ice_giant_1.png": NORMALIZED_512_BOUNDS,
  "ice_giant_2.png": NORMALIZED_512_BOUNDS,

  // Normalized planetary library
  "Dead_1.png": NORMALIZED_512_BOUNDS,
  "Dead_2.png": NORMALIZED_512_BOUNDS,
  "Dead_3.png": NORMALIZED_512_BOUNDS,
  "exotic_1.png": NORMALIZED_512_BOUNDS,
  "exotic_2.png": NORMALIZED_512_BOUNDS,
  "exotic_3.png": NORMALIZED_512_BOUNDS,
  "frozen_1.png": NORMALIZED_512_BOUNDS,
  "frozen_2.png": NORMALIZED_512_BOUNDS,
  "frozen_3.png": NORMALIZED_512_BOUNDS,
  "gas_1.png": NORMALIZED_512_BOUNDS,
  "gas_2.png": NORMALIZED_512_BOUNDS,
  "gas_3.png": NORMALIZED_512_BOUNDS,
  "habitable_1.png": NORMALIZED_512_BOUNDS,
  "habitable_2.png": NORMALIZED_512_BOUNDS,
  "ocean_1.png": NORMALIZED_512_BOUNDS,
  "ocean_2.png": NORMALIZED_512_BOUNDS,
  "ocean_3.png": NORMALIZED_512_BOUNDS,
  "potential_1.png": NORMALIZED_512_BOUNDS,
  "potential_2.png": NORMALIZED_512_BOUNDS,
  "rocky_1.png": NORMALIZED_512_BOUNDS,
  "rocky_2.png": NORMALIZED_512_BOUNDS,
  "rocky_3.png": NORMALIZED_512_BOUNDS,
  "schorched_1.png": NORMALIZED_512_BOUNDS,
  "schorched_2.png": NORMALIZED_512_BOUNDS,
  "scorched_1.png": NORMALIZED_512_BOUNDS,
  "scorched_2.png": NORMALIZED_512_BOUNDS,
  "toxic_1.png": NORMALIZED_512_BOUNDS,
  "toxic_2.png": NORMALIZED_512_BOUNDS,
  "toxic_3.png": NORMALIZED_512_BOUNDS,
  "volcanic_1.png": NORMALIZED_512_BOUNDS,
  "volcanic_2.png": NORMALIZED_512_BOUNDS,
};

// Preload unique active textures (skip duplicate legacy aliases to save memory/bandwidth)
const DUPLICATE_ALIASES = new Set([
  "potential_1.png",
  "potential_2.png",
  "schorched_1.png",
  "schorched_2.png",
]);

export const ALL_PLANET_TEXTURES: string[] = Object.keys(PLANET_SPRITE_BOUNDS)
  .filter((filename) => !DUPLICATE_ALIASES.has(filename))
  .map((filename) => `/assets/planets/${filename}`);

/**
 * Returns whether a celestial body is self-luminous (stars, pulsars, neutron stars, white holes)
 * and therefore must never receive a dark planetary shadow terminator.
 */
export function isSelfLuminousBody(type: CelestialBody["type"]): boolean {
  return (
    type === "sun" ||
    type === "red_giant" ||
    type === "pulsar" ||
    type === "neutron" ||
    type === "white_hole"
  );
}

/**
 * Returns the bounds for a sprite path, extracting the filename.
 */
export function getPlanetBounds(
  spritePath: string,
  img: HTMLImageElement
): SpriteBounds {
  const filename = spritePath.split("/").pop() || "";
  if (PLANET_SPRITE_BOUNDS[filename]) {
    return PLANET_SPRITE_BOUNDS[filename];
  }
  // Safe square crop fallback
  const minDim = Math.min(img.naturalWidth, img.naturalHeight);
  const size = Math.floor(minDim * 0.98);
  return {
    sx: Math.floor((img.naturalWidth - size) / 2),
    sy: Math.floor((img.naturalHeight - size) / 2),
    sWidth: size,
    sHeight: size,
  };
}

/**
 * Resolves celestial body sprite to high-fidelity assets in /assets/planets/.
 */
export function resolveBodySprite(b: CelestialBody): string {
  if (b.sprite && b.sprite.startsWith("/assets/planets/")) {
    return b.sprite;
  }

  switch (b.type) {
    case "sun":
      return "/assets/planets/star_sun.png";
    case "red_giant":
      return "/assets/planets/star_red_giant.png";
    case "negative_sun":
      return "/assets/planets/dark_repulsor.png";
    case "neutron":
    case "pulsar":
      return "/assets/planets/star_pulsar.png";
    case "gas_giant":
      return "/assets/planets/gas_1.png";
    case "ice_giant":
      return "/assets/planets/ice_giant_2.png";
    case "black_hole":
    case "white_hole":
      return ""; // Rendered procedurally with relativistic shaders
    case "planetoid":
      return "/assets/planets/rocky_1.png";
    case "booster":
      return "/assets/sprites/Circle Outline 64px - Stroke 10px.png";
    case "planet":
    default:
      if (b.atmosphereRadius && b.atmosphereRadius > 0) {
        return "/assets/planets/ice_giant_1.png";
      }
      return "/assets/planets/habitable_1.png";
  }
}
