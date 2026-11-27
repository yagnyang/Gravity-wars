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
  maneuverX?: number; // -1..+1 lateral steering bias for directional trigger feedback
  speedThrottle: number; // -1..+1 LT+Right Stick boost/brake throttle
  speedShiftActive: boolean;
  ltPull: number; // 0..1 analog Left Trigger depth
  hasFuel?: boolean; // false triggers dry empty-tank sputter when player tries to thrust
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
  lastAimTensionAt: number;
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

// Lightweight vibration-enabled cache (refreshed at most every 500ms to avoid localStorage thrash at 60Hz)
let cachedVibEnabled = true;
let cachedVibCheckedAt = 0;
function isVibrationEnabled(): boolean {
  const now = typeof performance !== "undefined" ? performance.now() : 0;
  if (now - cachedVibCheckedAt > 500) {
    cachedVibEnabled = loadControllerConfig().vibrationEnabled;
    cachedVibCheckedAt = now;
  }
  return cachedVibEnabled;
}

/**
 * Re-fetches the live Gamepad snapshot by index so delayed multi-step haptic
 * waveforms never fail against a stale Chromium Gamepad object.
 */
function resolveLiveGamepad(gp: Gamepad | null | undefined, fallbackIndex?: number): Gamepad | null {
  const idx = typeof fallbackIndex === "number" ? fallbackIndex : gp?.index;
  if (typeof navigator !== "undefined" && navigator.getGamepads && typeof idx === "number" && idx >= 0) {
    const live = navigator.getGamepads()[idx];
    if (live && live.connected) return live;
  }
  return gp && gp.connected ? gp : null;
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
  // Responsive onset above 90 px/s², saturating strongly near intense periapsis passes
  const gravityPull = clamp01((gravMag - 90) / 520);

  const drag = calculateAtmosphericDrag(pos, vel, bodies);
  const dragMag = Math.hypot(drag.x, drag.y);
  const aerobrake = clamp01(dragMag / 170);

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
      ergosphereDrag = Math.max(ergosphereDrag, Math.pow(t, 0.95));
    }

    // Ice Giant Cryo-Vortex buffeting
    if (body.type === "ice_giant" && body.atmosphereRadius && dist < body.atmosphereRadius) {
      const t = clamp01(
        1 - (dist - body.radius) / Math.max(1, body.atmosphereRadius - body.radius)
      );
      buffet = Math.max(buffet, Math.pow(t, 0.9) * 0.92);
    }

    // Red Giant Solar Wind buffeting
    if (body.type === "red_giant" && body.windRadius && dist < body.windRadius) {
      const t = clamp01(1 - (dist - body.radius) / Math.max(1, body.windRadius - body.radius));
      buffet = Math.max(buffet, Math.pow(t, 0.95) * 0.98);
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
        buffet = Math.max(buffet, clamp01(beamFocus * (0.65 + 0.55 * rangeFactor) * 1.25));
      }
    }

    // Dark Repulsor / White Hole magnetic pushback (Hall-effect resistance feel)
    if (body.type === "negative_sun" || body.type === "white_hole" || body.mass < 0) {
      const fieldR = body.radius * 3.8;
      if (dist < fieldR) {
        const t = clamp01(1 - (dist - body.radius) / Math.max(1, fieldR - body.radius));
        magneticRepulsion = Math.max(magneticRepulsion, Math.pow(t, 0.95));
      }
    }
  }

  const total = clamp01(
    Math.max(
      gravityPull * 0.92,
      ergosphereDrag,
      aerobrake,
      buffet,
      magneticRepulsion * 0.96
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
 * Sends a single haptic pulse to a gamepad actuator, supporting:
 * 1. Xbox / DualSense / Hall-effect impulse `trigger-rumble`
 * 2. Standard `dual-rumble`
 * 3. Legacy `hapticActuators[0].pulse` fallback
 */
function dispatchActuatorPulse(
  gp: Gamepad | null | undefined,
  duration: number,
  strong: number,
  weak: number,
  leftTrigger: number = 0,
  rightTrigger: number = 0,
  gpIndex?: number
) {
  const liveGp = resolveLiveGamepad(gp, gpIndex);
  if (!liveGp || !isVibrationEnabled()) return;

  const dur = Math.max(14, Math.round(duration));
  const s = clamp01(strong);
  const w = clamp01(weak);
  const lt = clamp01(leftTrigger);
  const rt = clamp01(rightTrigger);

  const actuator = (liveGp as any).vibrationActuator;
  if (actuator && typeof actuator.playEffect === "function") {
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
      return;
    } catch {}
  }

  // Fallback for Firefox / legacy Gamepad HapticActuator API
  const legacyActuators = (liveGp as any).hapticActuators;
  if (Array.isArray(legacyActuators) && legacyActuators[0]?.pulse) {
    try {
      legacyActuators[0].pulse(Math.max(s, w), dur).catch?.(() => {});
    } catch {}
  }
}

/**
 * Extreme Isolated Dual-Player Tactile & Hall-Effect Haptic Engine (P1 & P2 independent channels).
 * Delivers high-impact multi-stage waveforms for launch, checkpoints, orbit correction,
 * continuous hull-effect physics stress, level completion, collisions, and level failures.
 */
class TactileHapticEngine {
  private channels: Record<1 | 2, PlayerHapticChannel> = {
    1: { busyUntil: 0, lastContinuousAt: 0, lastAimTensionAt: 0, timers: [] },
    2: { busyUntil: 0, lastContinuousAt: 0, lastAimTensionAt: 0, timers: [] },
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
   * Re-fetches live gamepad snapshots on every step so multi-beat shocks never drop.
   */
  public playPattern(player: 1 | 2, gp: Gamepad | null | undefined, steps: HapticStep[]) {
    const liveGp = resolveLiveGamepad(gp);
    if (!liveGp || steps.length === 0 || !isVibrationEnabled()) return;

    const gpIndex = liveGp.index;
    this.clearTimers(player);
    const ch = this.channels[player];

    let offsetMs = 0;
    for (const step of steps) {
      const fire = () => {
        dispatchActuatorPulse(
          liveGp,
          step.duration,
          step.strong,
          step.weak,
          step.leftTrigger ?? 0,
          step.rightTrigger ?? 0,
          gpIndex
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
   * Hall-Effect Aim Charge Tension: felt while holding launch trigger [RT/A/RB]
   * right before release — progressive magnetic coil buildup scaled to launch speed.
   */
  public updateAimChargeTension(
    player: 1 | 2,
    gp: Gamepad | null | undefined,
    aimPower: number,
    nowMs: number
  ) {
    const liveGp = resolveLiveGamepad(gp);
    if (!liveGp || !isVibrationEnabled()) return;
    const ch = this.channels[player];
    if (nowMs < ch.busyUntil) return;
    if (nowMs - ch.lastAimTensionAt < 40) return;

    ch.lastAimTensionAt = nowMs;
    const p = clamp01(aimPower);
    const hum = 0.8 + 0.2 * Math.sin(nowMs * 0.045);
    dispatchActuatorPulse(
      liveGp,
      54,
      (0.22 + p * 0.42) * hum,
      (0.38 + p * 0.52) * hum,
      0.2 + p * 0.45,
      0.45 + p * 0.55,
      liveGp.index
    );
  }

  /**
   * EXTREME Continuous Physics-Driven Hull Effect + Orbit Path Correction Rumble.
   * Runs at ~28Hz so gravity wells, aerobraking, vortices, repulsors, and RCS
   * mid-flight orbit corrections surge vividly through both motors and impulse triggers.
   */
  public updateContinuousFlight(
    player: 1 | 2,
    gp: Gamepad | null | undefined,
    frame: ContinuousHapticFrame,
    nowMs: number
  ) {
    const liveGp = resolveLiveGamepad(gp);
    if (!liveGp || !isVibrationEnabled()) return;
    const ch = this.channels[player];
    if (nowMs < ch.busyUntil) return; // Never stomp high-priority impulse waveforms
    if (nowMs - ch.lastContinuousAt < 36) return;

    const {
      hull,
      maneuverMag,
      maneuverX = 0,
      speedThrottle,
      speedShiftActive,
      ltPull,
      hasFuel = true,
      isOob,
      oobUrgency,
    } = frame;

    const tryingToThrust =
      (speedShiftActive && Math.abs(speedThrottle) > 0.04) ||
      (!speedShiftActive && maneuverMag > 0.05);

    // --- 1. HULL-EFFECT ENVIRONMENTAL STRESS (EXTREME) ---
    const gravThrob =
      hull.gravityPull > 0.03
        ? hull.gravityPull * (0.68 + 0.22 * Math.sin(nowMs * 0.018))
        : 0;
    const ergoThrob =
      hull.ergosphereDrag > 0.03
        ? hull.ergosphereDrag * (0.78 + 0.22 * Math.sin(nowMs * 0.028))
        : 0;
    const aeroJitter =
      hull.aerobrake > 0.03
        ? hull.aerobrake * (0.74 + 0.26 * Math.sin(nowMs * 0.11))
        : 0;
    const repulsorBuzz =
      hull.magneticRepulsion > 0.03
        ? hull.magneticRepulsion * (0.72 + 0.24 * Math.sin(nowMs * 0.075))
        : 0;
    const buffetSlam =
      hull.buffet > 0.03
        ? hull.buffet * (0.76 + 0.24 * Math.cos(nowMs * 0.085))
        : 0;

    // --- 2. ORBIT PATH CORRECTION THRUSTERS (RCS STEERING + BOOST/BRAKE) ---
    let steerStrong = 0;
    let steerWeak = 0;
    let boostStrong = 0;
    let boostWeak = 0;
    let brakeStrong = 0;
    let brakeWeak = 0;
    let emptySputterWeak = 0;
    let emptySputterStrong = 0;

    if (tryingToThrust && hasFuel) {
      if (speedShiftActive) {
        if (speedThrottle > 0.04) {
          // Prograde Overdrive Boost: roaring dual-motor surge
          boostStrong = 0.52 + speedThrottle * 0.48;
          boostWeak = 0.72 + speedThrottle * 0.28;
        } else if (speedThrottle < -0.04) {
          // Retrograde Air-Brake: deep grinding deceleration rumble
          const b = -speedThrottle;
          brakeStrong = 0.68 + b * 0.32;
          brakeWeak = 0.48 + b * 0.48;
        }
      } else if (maneuverMag > 0.05) {
        // Right-stick 360° Orbital Path Correction: crisp RCS jet firing in BOTH motors
        const rcsPulse = 0.85 + 0.15 * Math.sin(nowMs * 0.095);
        steerStrong = (0.30 + maneuverMag * 0.54) * rcsPulse;
        steerWeak = (0.48 + maneuverMag * 0.52) * rcsPulse;
      }
    } else if (tryingToThrust && !hasFuel) {
      // Empty fuel tank dry metallic sputter so player immediately feels zero fuel
      const sputterGate = Math.sin(nowMs * 0.07) > 0.2 ? 1 : 0;
      emptySputterStrong = 0.18 * sputterGate;
      emptySputterWeak = 0.58 * sputterGate;
    }

    const oobFloor = isOob ? 0.22 + oobUrgency * 0.42 : 0;

    const strong = clamp01(
      Math.max(
        gravThrob * 0.82 + ergoThrob * 0.95 + buffetSlam * 0.78 + hull.aerobrake * 0.52 + oobFloor,
        steerStrong + gravThrob * 0.4,
        boostStrong,
        brakeStrong,
        emptySputterStrong
      )
    );

    const weak = clamp01(
      Math.max(
        aeroJitter * 0.96 + repulsorBuzz * 0.94 + buffetSlam * 0.92 + hull.gravityPull * 0.42,
        steerWeak,
        boostWeak,
        brakeWeak,
        emptySputterWeak
      )
    );

    // Directional Hall-effect impulse triggers:
    // - Steering left pulses Left Trigger; steering right pulses Right Trigger
    // - Braking loads Left Trigger heavily; Boosting loads Right Trigger heavily
    // - Repulsors / Aerobraking / Ergosphere load both triggers physically
    const steerLeftTrig = !speedShiftActive && hasFuel && maneuverX < -0.08 ? Math.min(1, -maneuverX * 0.95) : 0;
    const steerRightTrig = !speedShiftActive && hasFuel && maneuverX > 0.08 ? Math.min(1, maneuverX * 0.95) : 0;

    const ltTrig = clamp01(
      Math.max(
        speedShiftActive && hasFuel
          ? speedThrottle < -0.04
            ? 0.72 + -speedThrottle * 0.28
            : ltPull * Math.abs(speedThrottle) * 0.78
          : 0,
        steerLeftTrig,
        hull.magneticRepulsion * 0.88,
        hull.ergosphereDrag * 0.82,
        isOob ? 0.4 + oobUrgency * 0.5 : 0
      )
    );

    const rtTrig = clamp01(
      Math.max(
        speedShiftActive && hasFuel && speedThrottle > 0.04 ? 0.62 + speedThrottle * 0.38 : 0,
        steerRightTrig,
        hull.aerobrake * 0.85,
        hull.buffet * 0.78,
        hull.gravityPull * 0.55
      )
    );

    if (strong > 0.03 || weak > 0.03 || ltTrig > 0.03 || rtTrig > 0.03) {
      ch.lastContinuousAt = nowMs;
      dispatchActuatorPulse(liveGp, 52, strong, weak, ltTrig, rtTrig, liveGp.index);
    }
  }

  // --- EXTREME SIGNATURE HAPTIC WAVEFORMS ---

  /** Crisp Hall-effect magnetic detent tick (speed notch, aim gate lock, UI confirm) */
  public playMagneticDetent(player: 1 | 2, gp: Gamepad | null | undefined, strength: number = 0.42) {
    const ch = this.channels[player];
    if (performance.now() < ch.busyUntil) return;
    dispatchActuatorPulse(
      gp,
      24,
      clamp01(strength * 0.55),
      clamp01(strength * 1.15),
      clamp01(strength * 0.7),
      clamp01(strength * 0.7)
    );
  }

  /** Hall-effect magnetic snap when aiming trajectory aligns directly through a checkpoint! */
  public playTrajectoryGateLock(player: 1 | 2, gp: Gamepad | null | undefined, gatesAligned: number = 1) {
    const ch = this.channels[player];
    if (performance.now() < ch.busyUntil) return;
    const intensity = gatesAligned >= 3 ? 0.95 : gatesAligned === 2 ? 0.72 : 0.48;
    dispatchActuatorPulse(
      gp,
      gatesAligned >= 3 ? 42 : 26,
      intensity * 0.65,
      intensity,
      intensity * 0.8,
      intensity * 0.8
    );
  }

  /** Coordinate lock magnetic double-snap */
  public playCoordinateLock(player: 1 | 2, gp: Gamepad | null | undefined) {
    this.playPattern(player, gp, [
      { duration: 36, strong: 0.55, weak: 0.88, leftTrigger: 0.7, rightTrigger: 0.7, delay: 22 },
      { duration: 52, strong: 0.78, weak: 0.52, leftTrigger: 0.85, rightTrigger: 0.85 },
    ]);
  }

  /** EXTREME 3-stage Launch Ignition Slam scaled to launch speed */
  public playLaunch(player: 1 | 2, gp: Gamepad | null | undefined, power: number) {
    const p = clamp01(power);
    this.playPattern(player, gp, [
      // 1. Sharp plasma ignition crack
      {
        duration: 58,
        strong: 0.82 + p * 0.18,
        weak: 1.0,
        leftTrigger: 0.85,
        rightTrigger: 1.0,
        delay: 8,
      },
      // 2. Heavy full-body propulsion kick
      {
        duration: 165,
        strong: 0.90 + p * 0.10,
        weak: 0.82 + p * 0.18,
        leftTrigger: 0.72 + p * 0.25,
        rightTrigger: 1.0,
        delay: 10,
      },
      // 3. Afterburner thrust tail-off
      {
        duration: 105,
        strong: 0.48 + p * 0.22,
        weak: 0.58 + p * 0.22,
        rightTrigger: 0.55,
      },
    ]);
  }

  /** EXTREME Escalating Checkpoint Clear (Alpha = forceful double-snap, Bravo = intense triple-crescendo) */
  public playGateClear(player: 1 | 2, gp: Gamepad | null | undefined, gateOrder: number = 0) {
    if (gateOrder >= 1) {
      // Gate Bravo: aggressive 3-beat adrenaline crescendo before Omega
      this.playPattern(player, gp, [
        { duration: 55, strong: 0.82, weak: 0.95, leftTrigger: 0.8, rightTrigger: 0.9, delay: 32 },
        { duration: 68, strong: 0.94, weak: 1.0, leftTrigger: 0.9, rightTrigger: 1.0, delay: 32 },
        { duration: 115, strong: 1.0, weak: 1.0, leftTrigger: 0.95, rightTrigger: 1.0 },
      ]);
    } else {
      // Gate Alpha: punchy resonant double-slam
      this.playPattern(player, gp, [
        { duration: 58, strong: 0.78, weak: 0.92, leftTrigger: 0.7, rightTrigger: 0.85, delay: 36 },
        { duration: 96, strong: 0.94, weak: 1.0, leftTrigger: 0.85, rightTrigger: 0.95 },
      ]);
    }
  }

  /** Fuel nebula harvest energetic surge */
  public playFuelPickup(player: 1 | 2, gp: Gamepad | null | undefined) {
    this.playPattern(player, gp, [
      { duration: 48, strong: 0.48, weak: 0.82, leftTrigger: 0.6, rightTrigger: 0.6, delay: 28 },
      { duration: 82, strong: 0.74, weak: 0.98, leftTrigger: 0.8, rightTrigger: 0.8 },
    ]);
  }

  /** Wormhole gravitational collapse -> vacuum drop -> violent white-hole exit blast */
  public playWormholeTransit(player: 1 | 2, gp: Gamepad | null | undefined) {
    this.playPattern(player, gp, [
      { duration: 105, strong: 1.0, weak: 0.65, leftTrigger: 0.95, rightTrigger: 0.5, delay: 42 },
      { duration: 145, strong: 0.88, weak: 1.0, leftTrigger: 0.8, rightTrigger: 1.0, delay: 14 },
      { duration: 80, strong: 0.45, weak: 0.72, rightTrigger: 0.6 },
    ]);
  }

  /** Kerr Penrose slingshot relativistic whip-crack crescendo */
  public playPenroseSlingshot(player: 1 | 2, gp: Gamepad | null | undefined) {
    this.playPattern(player, gp, [
      { duration: 70, strong: 0.72, weak: 0.85, leftTrigger: 0.85, rightTrigger: 0.7, delay: 10 },
      { duration: 155, strong: 1.0, weak: 1.0, leftTrigger: 0.95, rightTrigger: 1.0, delay: 14 },
      { duration: 85, strong: 0.52, weak: 0.78, rightTrigger: 0.65 },
    ]);
  }

  /** Ion slipstream kinetic punch */
  public playIonBooster(player: 1 | 2, gp: Gamepad | null | undefined) {
    this.playPattern(player, gp, [
      { duration: 95, strong: 0.85, weak: 1.0, leftTrigger: 0.7, rightTrigger: 0.95 },
    ]);
  }

  /** Out-of-bounds escalating lub-dub heartbeat warning */
  public playOobHeartbeat(player: 1 | 2, gp: Gamepad | null | undefined, secondsLeft: number) {
    const urgency = secondsLeft <= 1 ? 1.0 : secondsLeft <= 2 ? 0.84 : 0.64;
    this.playPattern(player, gp, [
      {
        duration: 58,
        strong: 0.72 * urgency,
        weak: 0.52 * urgency,
        leftTrigger: 0.82 * urgency,
        rightTrigger: 0.82 * urgency,
        delay: 58,
      },
      {
        duration: 82,
        strong: 1.0 * urgency,
        weak: 0.82 * urgency,
        leftTrigger: 1.0 * urgency,
        rightTrigger: 1.0 * urgency,
      },
    ]);
  }

  /** Final 5-second session clock urgency pulse */
  public playTimerUrgencyTick(player: 1 | 2, gp: Gamepad | null | undefined, secondsLeft: number) {
    const ch = this.channels[player];
    if (performance.now() < ch.busyUntil) return;
    const urgency = clamp01(1 - (secondsLeft - 1) * 0.16);
    dispatchActuatorPulse(
      gp,
      58,
      0.55 + urgency * 0.45,
      0.65 + urgency * 0.35,
      0.6 + urgency * 0.4,
      0.6 + urgency * 0.4
    );
  }

  /** EXTREME 4-stage Catastrophic Hull-Shatter Collision Shockwave + Debris Rattle */
  public playCrashImpact(player: 1 | 2, gp: Gamepad | null | undefined) {
    this.playPattern(player, gp, [
      // 1. Maximum impact detonation across every motor & trigger
      { duration: 200, strong: 1.0, weak: 1.0, leftTrigger: 1.0, rightTrigger: 1.0, delay: 14 },
      // 2. Secondary structural hull rupture
      { duration: 145, strong: 0.94, weak: 0.98, leftTrigger: 0.92, rightTrigger: 0.92, delay: 18 },
      // 3. Shattering debris rattle
      { duration: 115, strong: 0.68, weak: 0.86, leftTrigger: 0.62, rightTrigger: 0.62, delay: 22 },
      // 4. Residual hull shudder fade
      { duration: 105, strong: 0.36, weak: 0.54, leftTrigger: 0.3, rightTrigger: 0.3 },
    ]);
  }

  /** EXTREME 3-stage Descending Power-Down Thud on Level Fail / Timeout / Round Defeat */
  public playLevelFailed(player: 1 | 2, gp: Gamepad | null | undefined) {
    this.playPattern(player, gp, [
      { duration: 170, strong: 1.0, weak: 0.88, leftTrigger: 1.0, rightTrigger: 1.0, delay: 68 },
      { duration: 190, strong: 0.85, weak: 0.64, leftTrigger: 0.78, rightTrigger: 0.78, delay: 68 },
      { duration: 260, strong: 0.62, weak: 0.38, leftTrigger: 0.5, rightTrigger: 0.5 },
    ]);
  }

  /** EXTREME 4-stage Triumphant Omega Level Completion Fanfare */
  public playVictory(player: 1 | 2, gp: Gamepad | null | undefined) {
    this.playPattern(player, gp, [
      // 1. Instant Omega lock slam
      { duration: 72, strong: 0.92, weak: 1.0, leftTrigger: 0.88, rightTrigger: 1.0, delay: 38 },
      // 2. Rising harmonic beat
      { duration: 82, strong: 0.86, weak: 1.0, leftTrigger: 0.82, rightTrigger: 0.95, delay: 38 },
      // 3. Full-blast celebratory swell
      { duration: 240, strong: 1.0, weak: 1.0, leftTrigger: 1.0, rightTrigger: 1.0, delay: 22 },
      // 4. Shimmering harmonic tail
      { duration: 120, strong: 0.48, weak: 0.78, leftTrigger: 0.5, rightTrigger: 0.65 },
    ]);
  }

  /** Pre-duel countdown tactile tick / launch gong */
  public playCountdownTick(player: 1 | 2, gp: Gamepad | null | undefined, isFinal: boolean) {
    if (isFinal) {
      this.playPattern(player, gp, [
        { duration: 210, strong: 1.0, weak: 1.0, leftTrigger: 0.95, rightTrigger: 0.95 },
      ]);
    } else {
      this.playPattern(player, gp, [
        { duration: 55, strong: 0.58, weak: 0.76, leftTrigger: 0.5, rightTrigger: 0.5 },
      ]);
    }
  }

  /** Clean UI / controller allocation feedback pulse */
  public playAllocatePulse(player: 1 | 2, gp: Gamepad | null | undefined) {
    this.playPattern(player, gp, [
      { duration: 60, strong: 0.65, weak: 0.88, leftTrigger: 0.65, rightTrigger: 0.65, delay: 28 },
      { duration: 92, strong: 0.88, weak: 0.96, leftTrigger: 0.85, rightTrigger: 0.85 },
    ]);
  }
}

export const haptics = new TactileHapticEngine();
