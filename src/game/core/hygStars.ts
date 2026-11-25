import { HYG_CATALOG_STARS } from "./hygStarData";

export interface ProjectedHygStar {
  x: number;
  y: number;
  r: number;
  mag: number;
  ci: number;
  name: string;
  baseColor: string;
  haloColor: string;
  baseAlpha: number;
  phase: number;
  twinkleSpeed: number;
  hasSpikes: boolean;
}

/**
 * Returns RGBA color based on astronomical B-V Color Index.
 */
export function getStarColorByCi(ci: number, alpha: number): { core: string; halo: string } {
  if (ci < 0.05) {
    // Optical Class O / B: Pearl-Silver White with ultra-subtle lavender aura (no cartoonish blue)
    return {
      core: `rgba(236, 234, 248, ${alpha})`,
      halo: `rgba(220, 212, 245, ${alpha * 0.35})`,
    };
  } else if (ci < 0.35) {
    // Brilliant Pure White (Class A: Sirius, Vega, Altair)
    return {
      core: `rgba(255, 255, 255, ${alpha})`,
      halo: `rgba(232, 224, 248, ${alpha * 0.38})`,
    };
  } else if (ci < 0.8) {
    // Warm Yellow / Solar (Class F / G: Capella, Alpha Cen A)
    return {
      core: `rgba(254, 240, 138, ${alpha})`,
      halo: `rgba(253, 224, 71, ${alpha * 0.4})`,
    };
  } else if (ci < 1.35) {
    // Golden Orange Giant (Class K: Arcturus, Aldebaran, Pollux)
    return {
      core: `rgba(253, 186, 116, ${alpha})`,
      halo: `rgba(251, 146, 60, ${alpha * 0.4})`,
    };
  } else {
    // Deep Red Supergiant (Class M: Betelgeuse, Antares)
    return {
      core: `rgba(252, 165, 165, ${alpha})`,
      halo: `rgba(239, 68, 68, ${alpha * 0.42})`,
    };
  }
}

/**
 * Projects real HYG catalog stars onto canvas view.
 */
export function generateHygStarfield(
  canvasWidth: number,
  canvasHeight: number,
  panX: number = 0,
  panY: number = 0
): ProjectedHygStar[] {
  const projected: ProjectedHygStar[] = [];

  // Margin padding so stars don't abruptly pop at edges
  const margin = 30;
  const viewW = canvasWidth + margin * 2;
  const viewH = canvasHeight + margin * 2;

  for (let i = 0; i < HYG_CATALOG_STARS.length; i++) {
    const [raNorm, decNorm, mag, ci, name] = HYG_CATALOG_STARS[i];

    // Exclude local sun / anomalously bright bodies (like Sol at mag -26.7)
    if (mag < -2.0 || name === "Sol") continue;

    // Compute coordinate mapping with wrapping
    let sx = (raNorm * viewW + panX) % viewW;
    if (sx < 0) sx += viewW;
    sx -= margin;

    let sy = (decNorm * viewH + panY) % viewH;
    if (sy < 0) sy += viewH;
    sy -= margin;

    // Crisp logarithmic radius scaling: bright stars ~2.2px, faint stars ~0.65px
    const r = Math.max(0.65, Math.min(2.4, 2.2 - mag * 0.35));

    // Alpha intensity based on magnitude
    const baseAlpha = Math.max(0.25, Math.min(0.95, 0.95 - (mag / 5.0) * 0.6));

    const colors = getStarColorByCi(ci, 1.0);
    const hasSpikes = mag <= 0.8;

    projected.push({
      x: sx,
      y: sy,
      r,
      mag,
      ci,
      name,
      baseColor: colors.core,
      haloColor: colors.halo,
      baseAlpha,
      phase: (i * 0.37 + mag * 1.8) % (Math.PI * 2),
      twinkleSpeed: 0.0018 + (mag / 5.0) * 0.0022,
      hasSpikes,
    });
  }

  return projected;
}
