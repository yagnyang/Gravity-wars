export interface ControllerConfig {
  deadzone: number; // 0.10 to 0.40 (default 0.20)
  sensitivity: number; // 0.3 to 2.0 (default 0.70)
  powerCurve: number; // 1.0 to 2.5 (default 1.7)
  smoothing: number; // 0.05 to 0.60 (default 0.38, 38/100)
  invertY: boolean;
  vibrationEnabled: boolean;
  fineAimDpad: boolean;
  precisionBumperMode: boolean; // Holding LB slows down aim by 65% for sniper precision
}

export const DEFAULT_CONTROLLER_CONFIG: ControllerConfig = {
  deadzone: 0.18,
  sensitivity: 0.75,
  powerCurve: 1.6,
  smoothing: 0.38, // Calibrated to 38 out of 100 for optimal initial aiming dampening
  invertY: false,
  vibrationEnabled: true,
  fineAimDpad: true,
  precisionBumperMode: true,
};

const STORAGE_KEY = "comet_controller_config_v2";

export function loadControllerConfig(): ControllerConfig {
  if (typeof window === "undefined") {
    return { ...DEFAULT_CONTROLLER_CONFIG };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("comet_controller_config_v1");
    if (raw) {
      const parsed = JSON.parse(raw);
      // Migrate legacy low damping (e.g. 20/100) to calibrated 38/100 range
      if (typeof parsed.smoothing === "number" && parsed.smoothing <= 0.25) {
        parsed.smoothing = 0.38;
      }
      return { ...DEFAULT_CONTROLLER_CONFIG, ...parsed };
    }
  } catch (e) {
    console.warn("Failed to load controller config from localStorage", e);
  }
  return { ...DEFAULT_CONTROLLER_CONFIG };
}

export function saveControllerConfig(config: Partial<ControllerConfig>): ControllerConfig {
  const current = loadControllerConfig();
  const updated: ControllerConfig = { ...current, ...config };
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch (e) {
      console.warn("Failed to save controller config to localStorage", e);
    }
  }
  return updated;
}

/**
 * Triggers safe haptic rumble if supported by Gamepad API.
 */
export function triggerHaptic(
  gamepad: Gamepad | null,
  options: {
    duration?: number;
    strongMagnitude?: number;
    weakMagnitude?: number;
  } = {}
) {
  if (!gamepad) return;
  const actuator = (gamepad as any).vibrationActuator;
  if (!actuator || typeof actuator.playEffect !== "function") return;

  try {
    actuator.playEffect("dual-rumble", {
      startDelay: 0,
      duration: options.duration ?? 100,
      weakMagnitude: options.weakMagnitude ?? 0.5,
      strongMagnitude: options.strongMagnitude ?? 0.5,
    }).catch(() => {});
  } catch {}
}
