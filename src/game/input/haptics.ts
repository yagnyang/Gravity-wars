import { CelestialBody, Vector2D } from "../core/types";
import {
  calculateAtmosphericDrag,
  calculateGravityAcceleration,
  DEFAULT_G,
  MIN_DISTANCE_SQ,
} from "../core/physics";
import { loadControllerConfig } from "./controllerConfig";

export interface HullStressTelemetry {
  /** 0..1 normalized total physical stress on comet hull */
  total: number;
  /** 0..1 tidal gravitational pull (stars, neutron stars, black holes) */
  gravityPull: number;
  /** 0..1 Kerr black hole ergosphere relativistic frame-drag */
  ergosphereDrag: number;
  /** 0..1 atmospheric aerobraking & gas-giant ring debris chatter */
  aerobrake: number;
  /** 0..1 plasma buffeting (pulsar plume, solar wind, cryo-vortex) */
  buffet: number;
  /** 0..1 magnetic repulsion pushback (dark repulsor / white hole) */
  magneticRepulsion: number;
}

export interface ContinuousHapticFrame {
  hull: HullStressTelemetry;
  maneuverMag: number; // 0..1 Right Stick steering magnitude
  speedThrottle: number; // -1..+1 LT+Right Stick boost/brake throttle
  speedShiftActive: boolean;
  ltPull: number; // 0..1 analog Left Trigger depth
  isOob: boolean;
  oobUrgency: number; // 0..1
}

interface HapticStep {
  duration: number;
  strong: number;
  weak: number;
  leftTrigger?: number;
  rightTrigger?: number;
  delay?: number; // Pause after this step before next step
}

interface PlayerHapticChannel {
  busyUntil: number;
  lastContinuousAt: number;
  timers: number[];
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Samples real-time physical hull stress acting on a flying comet from
 * gravity wells, Kerr ergospheres, atmospheric/ring aerobraking,
 * pulsar beams, solar winds, cryo-vortices, and dark repulsors.
 */
export function sampleHullStress(
  pos: Vector2D,
  vel: Vector2D,
  bodies: CelestialBody[],
  G: number = DEFAULT_G
): HullStressTelemetry {
  const grav = calculateGravityAcceleration(pos, bodies, G);
  const gravMag = Math.hypot(grav.x, grav.y);
  // Subtle onset above 130 px/s², peaks near 720 px/s²
  const gravityPull = clamp01((gravMag - 130) / 590);

  const drag = calculateAtmosphericDrag(pos, vel, bodies);
  const dragMag = Math.hypot(drag.x, drag.y);
  const aerobrake = clamp01(dragMag / 240);

  let ergosphereDrag = 0;
  let buffet = 0;
  let magneticRepulsion = 0;

  for (const body of bodies) {
    const rx = pos.x - body.pos.x;
    const ry = pos.y - body.pos.y;
    const distSq = rx * rx + ry * ry;
    if (distSq < MIN_DISTANCE_SQ) continue;
    const dist = Math.sqrt(distSq);

    // Kerr Black Hole ergosphere frame-drag stress
    if (body.type === "black_hole" && body.ergosphereRadius && dist < body.ergosphereRadius) {
      const t = clamp01(
        1 - (dist - body.radius) / Math.max(1, body.ergosphereRadius - body.radius)
      );
      ergosphereDrag = Math.max(ergosphereDrag, Math.pow(t, 1.15));
    }

    // Ice Giant Cryo-Vortex buffeting
    if (body.type === "ice_giant" && body.atmosphereRadius && dist < body.atmosphereRadius) {
      const t = clamp01(
        1 - (dist - body.radius) / Math.max(1, body.atmosphereRadius - body.radius)
      );
      buffet = Math.max(buffet, t * 0.65);
    }

    // Red Giant Solar Wind buffeting
    if (body.type === "red_giant" && body.windRadius && dist < body.windRadius) {
      const t = clamp01(1 - (dist - body.radius) / Math.max(1, body.windRadius - body.radius));
      buffet = Math.max(buffet, Math.pow(t, 1.1) * 0.85);
    }

    // Pulsar Relativistic Plasma Plume slam
    if (
      body.type === "pulsar" &&
      body.beamAngle !== undefined &&
      body.beamRange &&
      dist < body.beamRange &&
      dist > body.radius
    ) {
      const halfW = body.beamHalfWidth ?? 0.2;
      const angleToComet = Math.atan2(ry, rx);
      const d1 = Math.abs(normalizeAngle(angleToComet - body.beamAngle));
      const d2 = Math.abs(normalizeAngle(angleToComet - (body.beamAngle + Math.PI)));
      const minD = Math.min(d1, d2);
      if (minD < halfW) {
        const beamFocus = 1 - minD / halfW;
        const rangeFactor = 1 - (dist - body.radius) / Math.max(1, body.beamRange - body.radius);
        buffet = Math.max(buffet, clamp01(beamFocus * (0.5 + 0.5 * rangeFactor) * 1.15));
      }
    }

    // Dark Repulsor / White Hole magnetic pushback (Hall-effect resistance feel)
    if (body.type === "negative_sun" || body.type === "white_hole" || body.mass < 0) {
      const fieldR = body.radius * 3.4;
      if (dist < fieldR) {
        const t = clamp01(1 - (dist - body.radius) / Math.max(1, fieldR - body.radius));
        magneticRepulsion = Math.max(magneticRepulsion, Math.pow(t, 1.2));
      }
    }
  }

  const total = clamp01(
    Math.max(
      gravityPull * 0.85,
      ergosphereDrag * 0.95,
      aerobrake,
      buffet,
      magneticRepulsion * 0.88
    )
  );

  return {
    total,
    gravityPull,
    ergosphereDrag,
    aerobrake,
    buffet,
    magneticRepulsion,
  };
}

/**
 * Sends a single haptic pulse to a gamepad actuator, supporting both
 * standard dual-rumble and Xbox/DualSense impulse trigger-rumble when available.
 */
function dispatchActuatorPulse(
  gp: Gamepad | null | undefined,
  duration: number,
  strong: number,
  weak: number,
  leftTrigger: number = 0,
  rightTrigger: number = 0
) {
  if (!gp || !gp.connected) return;
  const cfg = loadControllerConfig();
  if (!cfg.vibrationEnabled) return;

  const actuator = (gp as any).vibrationActuator;
  if (!actuator || typeof actuator.playEffect !== "function") return;

  const dur = Math.max(12, Math.round(duration));
  const s = clamp01(strong);
  const w = clamp01(weak);
  const lt = clamp01(leftTrigger);
  const rt = clamp01(rightTrigger);

  // Use trigger-rumble if supported by browser & controller and trigger feedback is requested
  const effects: string[] = Array.isArray(actuator.effects) ? actuator.effects : [];
  if ((lt > 0.01 || rt > 0.01) && effects.includes("trigger-rumble")) {
    try {
      actuator
        .playEffect("trigger-rumble", {
          startDelay: 0,
          duration: dur,
          strongMagnitude: s,
          weakMagnitude: w,
          leftTrigger: lt,
          rightTrigger: rt,
        })
        .catch(() => {
          actuator
            .playEffect("dual-rumble", {
              startDelay: 0,
              duration: dur,
              strongMagnitude: s,
              weakMagnitude: w,
            })
            .catch(() => {});
        });
      return;
    } catch {}
  }

  try {
    actuator
      .playEffect("dual-rumble", {
        startDelay: 0,
        duration: dur,
        strongMagnitude: s,
        weakMagnitude: w,
      })
      .catch(() => {});
  } catch {}
}

/**
 * Isolated Dual-Player Tactile Haptic Engine (P1 & P2 independent channels).
 * Replaces game audio with multi-stage impulse waveforms, Hall-effect magnetic
 * detent ticks, and continuous physics-driven hull-stress vibrations.
 */
class TactileHapticEngine {
  private channels: Record<1 | 2, PlayerHapticChannel> = {
    1: { busyUntil: 0, lastContinuousAt: 0, timers: [] },
    2: { busyUntil: 0, lastContinuousAt: 0, timers: [] },
  };

  private clearTimers(player: 1 | 2) {
    const ch = this.channels[player];
    for (const id of ch.timers) {
      clearTimeout(id);
    }
    ch.timers = [];
  }

  /**
   * Plays a prioritized multi-step haptic waveform on a player's controller.
   * Overrides low-priority continuous flight rumbles until finished.
   */
  public playPattern(player: 1 | 2, gp: Gamepad | null | undefined, steps: HapticStep[]) {
    if (!gp || !gp.connected || steps.length === 0) return;
    const cfg = loadControllerConfig();
    if (!cfg.vibrationEnabled) return;

    this.clearTimers(player);
    const ch = this.channels[player];

    let offsetMs = 0;
    for (const step of steps) {
      const fire = () => {
        dispatchActuatorPulse(
          gp,
          step.duration,
          step.strong,
          step.weak,
          step.leftTrigger ?? 0,
          step.rightTrigger ?? 0
        );
      };
      if (offsetMs === 0) {
        fire();
      } else {
        const tid = window.setTimeout(fire, offsetMs);
        ch.timers.push(tid);
      }
      offsetMs += step.duration + (step.delay ?? 0);
    }

    ch.busyUntil = performance.now() + offsetMs;
  }

  /**
   * Continuous physics-driven hull stress + thruster + Hall-effect rumble.
   * Throttled to ~20Hz so motor inertia stays silky smooth without choking WebHID.
   */
  public updateContinuousFlight(
    player: 1 | 2,
    gp: Gamepad | null | undefined,
    frame: ContinuousHapticFrame,
    nowMs: number
  ) {
    if (!gp || !gp.connected) return;
    const ch = this.channels[player];
    if (nowMs < ch.busyUntil) return; // Never stomp high-priority impulse waveforms
    if (nowMs - ch.lastContinuousAt < 48) return;

    const { hull, maneuverMag, speedThrottle, speedShiftActive, ltPull, isOob, oobUrgency } = frame;

    // Low-frequency heavy hull motor: gravity tidal tug + ergosphere hum + retro-brake + solar heave
    const ergoThrob =
      hull.ergosphereDrag > 0.05
        ? hull.ergosphereDrag * (0.42 + 0.24 * Math.sin(nowMs * 0.022))
        : 0;
    const brakeWeight = speedShiftActive && speedThrottle < -0.04 ? -speedThrottle * 0.48 : 0;
    const boostBody = speedShiftActive && speedThrottle > 0.04 ? speedThrottle * 0.26 : 0;
    const oobFloor = isOob ? 0.08 + oobUrgency * 0.14 : 0;

    const strong = clamp01(
      hull.gravityPull * 0.34 +
        ergoThrob +
        hull.buffet * 0.32 +
        brakeWeight +
        boostBody +
        oobFloor
    );

    // High-frequency crisp buzz motor: aerobraking chatter + magnetic Hall-effect repulsion + overdrive whine + RCS trim
    const aeroJitter =
      hull.aerobrake > 0.05
        ? hull.aerobrake * (0.52 + 0.22 * Math.sin(nowMs * 0.09))
        : 0;
    const repulsorBuzz =
      hull.magneticRepulsion > 0.05
        ? hull.magneticRepulsion * (0.44 + 0.18 * Math.sin(nowMs * 0.065))
        : 0;
    const boostWhine = speedShiftActive && speedThrottle > 0.04 ? speedThrottle * 0.56 : 0;
    const brakeBuzz = speedShiftActive && speedThrottle < -0.04 ? -speedThrottle * 0.28 : 0;
    const steerTrim = !speedShiftActive && maneuverMag > 0.06 ? maneuverMag * 0.24 : 0;

    const weak = clamp01(
      aeroJitter +
        repulsorBuzz +
        hull.buffet * 0.46 +
        boostWhine +
        brakeBuzz +
        steerTrim
    );

    // Impulse trigger feedback when available (LT = magnetic throttle/brake tension, RT = boost/hull chatter)
    const ltTrig = clamp01(
      (speedShiftActive ? ltPull * Math.abs(speedThrottle) * 0.65 : 0) +
        hull.magneticRepulsion * 0.5
    );
    const rtTrig = clamp01(
      (speedShiftActive && speedThrottle > 0.05 ? speedThrottle * 0.55 : 0) +
        hull.aerobrake * 0.45
    );

    if (strong > 0.03 || weak > 0.03 || ltTrig > 0.03 || rtTrig > 0.03) {
      ch.lastContinuousAt = nowMs;
      dispatchActuatorPulse(gp, 62, strong, weak, ltTrig, rtTrig);
    }
  }

  // --- SIGNATURE HAPTIC WAVEFORMS (REPLACING AUDIO CUES) ---

  /** Crisp Hall-effect magnetic detent tick (speed notch, aim lock, UI confirm) */
  public playMagneticDetent(player: 1 | 2, gp: Gamepad | null | undefined, strength: number = 0.22) {
    const ch = this.channels[player];
    if (performance.now() < ch.busyUntil) return;
    dispatchActuatorPulse(gp, 18, strength * 0.35, strength, strength * 0.45, 0);
  }

  /** Coordinate lock magnetic snap */
  public playCoordinateLock(player: 1 | 2, gp: Gamepad | null | undefined) {
    this.playPattern(player, gp, [
      { duration: 30, strong: 0.28, weak: 0.52, delay: 22 },
      { duration: 38, strong: 0.44, weak: 0.26 },
    ]);
  }

  /** Launch ignition kick scaled to launch speed */
  public playLaunch(player: 1 | 2, gp: Gamepad | null | undefined, power: number) {
    const p = clamp01(power);
    this.playPattern(player, gp, [
      { duration: 45, strong: 0.32 + p * 0.35, weak: 0.55 + p * 0.35, rightTrigger: 0.6, delay: 10 },
      { duration: 115, strong: 0.52 + p * 0.42, weak: 0.42 + p * 0.35, rightTrigger: 0.85 },
    ]);
  }

  /** Gate clear crisp ascending double-tap */
  public playGateClear(player: 1 | 2, gp: Gamepad | null | undefined, gateOrder: number = 0) {
    const boost = gateOrder >= 1 ? 0.16 : 0;
    this.playPattern(player, gp, [
      { duration: 48, strong: 0.3 + boost, weak: 0.62 + boost, delay: 42 },
      { duration: 72, strong: 0.48 + boost, weak: 0.82, rightTrigger: 0.5 },
    ]);
  }

  /** Fuel nebula harvest shimmer pulse */
  public playFuelPickup(player: 1 | 2, gp: Gamepad | null | undefined) {
    this.playPattern(player, gp, [
      { duration: 38, strong: 0.2, weak: 0.48, delay: 32 },
      { duration: 55, strong: 0.35, weak: 0.72 },
    ]);
  }

  /** Wormhole gravitational collapse -> vacuum gap -> white-hole exit snap */
  public playWormholeTransit(player: 1 | 2, gp: Gamepad | null | undefined) {
    this.playPattern(player, gp, [
      { duration: 85, strong: 0.9, weak: 0.35, leftTrigger: 0.75, delay: 45 },
      { duration: 105, strong: 0.55, weak: 1.0, rightTrigger: 0.9 },
    ]);
  }

  /** Kerr Penrose slingshot relativistic whip-crack crescendo */
  public playPenroseSlingshot(player: 1 | 2, gp: Gamepad | null | undefined) {
    this.playPattern(player, gp, [
      { duration: 60, strong: 0.42, weak: 0.52, leftTrigger: 0.55, delay: 12 },
      { duration: 120, strong: 0.88, weak: 0.95, rightTrigger: 0.92 },
    ]);
  }

  /** Ion slipstream kinetic punch */
  public playIonBooster(player: 1 | 2, gp: Gamepad | null | undefined) {
    this.playPattern(player, gp, [
      { duration: 75, strong: 0.52, weak: 0.86, rightTrigger: 0.65 },
    ]);
  }

  /** Out-of-bounds escalating lub-dub heartbeat warning */
  public playOobHeartbeat(player: 1 | 2, gp: Gamepad | null | undefined, secondsLeft: number) {
    const urgency = secondsLeft <= 1 ? 1.0 : secondsLeft <= 2 ? 0.72 : 0.48;
    this.playPattern(player, gp, [
      { duration: 48, strong: 0.48 * urgency, weak: 0.28 * urgency, leftTrigger: 0.55 * urgency, delay: 65 },
      { duration: 64, strong: 0.78 * urgency, weak: 0.52 * urgency, leftTrigger: 0.8 * urgency },
    ]);
  }

  /** Heavy hull-shatter crash shockwave + debris decay rattle */
  public playCrashImpact(player: 1 | 2, gp: Gamepad | null | undefined) {
    this.playPattern(player, gp, [
      { duration: 150, strong: 1.0, weak: 0.95, leftTrigger: 1.0, rightTrigger: 1.0, delay: 18 },
      { duration: 110, strong: 0.65, weak: 0.78, delay: 22 },
      { duration: 85, strong: 0.3, weak: 0.45 },
    ]);
  }

  /** Triumphant Omega victory triple cadence */
  public playVictory(player: 1 | 2, gp: Gamepad | null | undefined) {
    this.playPattern(player, gp, [
      { duration: 55, strong: 0.35, weak: 0.7, delay: 48 },
      { duration: 65, strong: 0.55, weak: 0.85, delay: 48 },
      { duration: 165, strong: 0.88, weak: 0.95, leftTrigger: 0.6, rightTrigger: 0.85 },
    ]);
  }

  /** Pre-duel countdown tactile tick / launch gong */
  public playCountdownTick(player: 1 | 2, gp: Gamepad | null | undefined, isFinal: boolean) {
    if (isFinal) {
      this.playPattern(player, gp, [
        { duration: 170, strong: 0.82, weak: 0.88, leftTrigger: 0.7, rightTrigger: 0.7 },
      ]);
    } else {
      this.playPattern(player, gp, [{ duration: 42, strong: 0.34, weak: 0.52 }]);
    }
  }

  /** Clean UI / controller allocation feedback pulse */
  public playAllocatePulse(player: 1 | 2, gp: Gamepad | null | undefined) {
    this.playPattern(player, gp, [
      { duration: 52, strong: 0.45, weak: 0.72, delay: 30 },
      { duration: 75, strong: 0.68, weak: 0.85 },
    ]);
  }
}

export const haptics = new TactileHapticEngine();
