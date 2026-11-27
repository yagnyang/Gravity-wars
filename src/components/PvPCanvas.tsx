"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  CelestialBody,
  CometEntity,
  FuelCheckpoint,
  GoalEntity,
  Vector2D,
} from "../game/core/types";
import {
  checkCollisionsAndBounds,
  DEFAULT_OOB_TIME,
  evaluateFuelCheckpoints,
  evaluateGoals,
  stepCometPhysics,
  updateCelestialBodies,
  WormholeTransitResult,
} from "../game/core/physics";
import { predictTrajectory, TrajectoryResult } from "../game/core/trajectory";
import { ControlDevice, PvPInputManager } from "../game/input/pvpInputManager";
import { PvPArena } from "../game/pvp/arenaGenerator";
import {
  ALL_PLANET_TEXTURES,
  getPlanetBounds,
  isSelfLuminousBody,
  resolveBodySprite,
} from "../game/core/planetAssets";
import { audio } from "../game/core/audio";
import { loadControllerConfig } from "../game/input/controllerConfig";
import { haptics, HullStressTelemetry, sampleHullStress } from "../game/input/haptics";
import { generateHygStarfield, ProjectedHygStar } from "../game/core/hygStars";
import confetti from "canvas-confetti";

export interface PvPScore {
  p1: number;
  p2: number;
}

export type RoundWinner = "p1" | "p2" | "draw" | "failed" | null;

export interface PlayerTelemetryData {
  fuel: number;
  maxFuel?: number;
  velocity: number;
  status: string;
  checkpointsCompleted?: number;
  totalCheckpoints?: number;
  activeCheckpointName?: string;
  outOfBoundsRemaining?: number | null;
  fuelFlash?: boolean;
}

interface FloatingNotice {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface PvPCanvasProps {
  arena: PvPArena;
  p1GamepadIndex?: number;
  p2GamepadIndex?: number | null;
  singleControllerMode?: boolean;
  onP1StateChange: (state: PlayerTelemetryData) => void;
  onP2StateChange: (state: PlayerTelemetryData) => void;
  onRoundEnd: (winner: RoundWinner, details: string) => void;
  onRestartRequest: () => void;
  onRetryRequest?: () => void;
  onMenuRequest?: () => void;
  onBriefingRequest?: () => void;
  isPaused: boolean;
  isRoundOver?: boolean;
  roundWinner?: RoundWinner;
  onTimerUpdate?: (secondsLeft: number) => void;
  roundTimerSeconds?: number;
  // Backward compatibility
  p1Mode?: ControlDevice;
  p2Mode?: ControlDevice;
}

interface CosmicDustItem {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
}

interface WarpPulseEffect {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
  kind: "entry" | "exit" | "penrose";
}

export const PvPCanvas: React.FC<PvPCanvasProps> = ({
  arena,
  p1GamepadIndex = 0,
  p2GamepadIndex = null,
  singleControllerMode = true,
  onP1StateChange,
  onP2StateChange,
  onRoundEnd,
  onRestartRequest,
  onRetryRequest,
  onMenuRequest,
  onBriefingRequest,
  isPaused,
  isRoundOver = false,
  roundWinner = null,
  onTimerUpdate,
  roundTimerSeconds = 60,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Deterministic initial dimensions to avoid Next.js SSR/hydration mismatch on <canvas>
  const [dimensions, setDimensions] = useState<{ width: number; height: number; dpr: number }>({
    width: 1200,
    height: 700,
    dpr: 1,
  });

  useEffect(() => {
    const handleResize = () => {
      const canvas = canvasRef.current;
      const cssW = Math.max(1, Math.round(canvas?.clientWidth || window.innerWidth));
      const cssH = Math.max(1, Math.round(canvas?.clientHeight || window.innerHeight));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      setDimensions((prev) =>
        prev.width === cssW && prev.height === cssH && prev.dpr === dpr
          ? prev
          : { width: cssW, height: cssH, dpr }
      );
    };
    handleResize();
    window.addEventListener("resize", handleResize);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && canvasRef.current) {
      ro = new ResizeObserver(handleResize);
      ro.observe(canvasRef.current);
    }
    return () => {
      window.removeEventListener("resize", handleResize);
      ro?.disconnect();
    };
  }, []);

  // Separate comet entities for Player 1 and Player 2
  const p1CometRef = useRef<CometEntity>({
    pos: { ...arena.startPos },
    vel: { x: 0, y: 0 },
    mass: 1.0,
    radius: 6,
    fuel: arena.initialFuel,
    maxFuel: arena.initialFuel,
    state: "aiming",
    flightTime: 0,
    trail: [],
    sparks: [],
    portalCooldown: 0,
    boosterCooldowns: {},
    slingshotCooldowns: {},
    outOfBoundsTimer: 0,
    maxOutOfBoundsTime: DEFAULT_OOB_TIME,
  });

  const p2CometRef = useRef<CometEntity>({
    pos: { x: arena.startPos.x + 600, y: arena.startPos.y },
    vel: { x: 0, y: 0 },
    mass: 1.0,
    radius: 6,
    fuel: arena.initialFuel,
    maxFuel: arena.initialFuel,
    state: "aiming",
    flightTime: 0,
    trail: [],
    sparks: [],
    portalCooldown: 0,
    boosterCooldowns: {},
    slingshotCooldowns: {},
    outOfBoundsTimer: 0,
    maxOutOfBoundsTime: DEFAULT_OOB_TIME,
  });

  // Bodies for Player 1 (0..600) and Player 2 (600..1200)
  const p1BodiesRef = useRef<CelestialBody[]>(
    JSON.parse(JSON.stringify(arena.celestialBodies))
  );

  const p2BodiesRef = useRef<CelestialBody[]>(
    arena.celestialBodies.map((b) => ({
      ...JSON.parse(JSON.stringify(b)),
      pos: { x: b.pos.x + 600, y: b.pos.y },
      orbitCenter: b.orbitCenter
        ? { x: b.orbitCenter.x + 600, y: b.orbitCenter.y }
        : undefined,
    }))
  );

  // Sequential Course Checkpoints (Alpha Gate, Bravo Gate, Omega Beacon)
  const arenaCheckpoints =
    arena.checkpoints && arena.checkpoints.length > 0
      ? arena.checkpoints
      : [arena.goal];

  const p1CheckpointsRef = useRef<GoalEntity[]>(
    JSON.parse(JSON.stringify(arenaCheckpoints))
  );
  const p2CheckpointsRef = useRef<GoalEntity[]>(
    arenaCheckpoints.map((cp) => ({
      ...JSON.parse(JSON.stringify(cp)),
      pos: { x: cp.pos.x + 600, y: cp.pos.y },
    }))
  );

  // Anytime-Collectible Fuel Recharge Checkpoints
  const arenaFuelCheckpoints = arena.fuelCheckpoints || [];
  const p1FuelCheckpointsRef = useRef<FuelCheckpoint[]>(
    JSON.parse(JSON.stringify(arenaFuelCheckpoints))
  );
  const p2FuelCheckpointsRef = useRef<FuelCheckpoint[]>(
    arenaFuelCheckpoints.map((fp) => ({
      ...JSON.parse(JSON.stringify(fp)),
      pos: { x: fp.pos.x + 600, y: fp.pos.y },
    }))
  );

  // Floating aerospace notifications, lensing pulses & alert tracking
  const p1NoticesRef = useRef<FloatingNotice[]>([]);
  const p2NoticesRef = useRef<FloatingNotice[]>([]);
  const p1PulsesRef = useRef<WarpPulseEffect[]>([]);
  const p2PulsesRef = useRef<WarpPulseEffect[]>([]);
  const p1LastOobSecRef = useRef<number>(99);
  const p2LastOobSecRef = useRef<number>(99);
  const p1FuelFlashUntilRef = useRef<number>(0);
  const p2FuelFlashUntilRef = useRef<number>(0);
  const p1CrashSoundPlayedRef = useRef<boolean>(false);
  const p2CrashSoundPlayedRef = useRef<boolean>(false);

  // Per-player isolated visual hull stress & sector micro-shake (zero crosstalk)
  const ZERO_HULL: HullStressTelemetry = {
    total: 0,
    gravityPull: 0,
    ergosphereDrag: 0,
    aerobrake: 0,
    buffet: 0,
    magneticRepulsion: 0,
  };
  const p1ShakeRef = useRef<number>(0);
  const p2ShakeRef = useRef<number>(0);
  const p1HullStressRef = useRef<HullStressTelemetry>({ ...ZERO_HULL });
  const p2HullStressRef = useRef<HullStressTelemetry>({ ...ZERO_HULL });
  const p1LastAlignedGatesRef = useRef<number>(0);
  const p2LastAlignedGatesRef = useRef<number>(0);

  const inputManagerRef = useRef<PvPInputManager | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(performance.now());
  const hygStarsRef = useRef<ProjectedHygStar[]>([]);
  const p1SectorStarsRef = useRef<Array<{ x: number; y: number; r: number; baseAlpha: number; phase: number; speed: number }>>([]);
  const p2SectorStarsRef = useRef<Array<{ x: number; y: number; r: number; baseAlpha: number; phase: number; speed: number }>>([]);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const roundResolvedRef = useRef<boolean>(false);

  // 60-second strict stage timer & mid-stage crash respawn timers
  const roundTimerRef = useRef<number>(roundTimerSeconds);
  const lastReportedTimerSecRef = useRef<number>(Math.ceil(roundTimerSeconds));
  const p1RespawnTimerRef = useRef<number>(0);
  const p2RespawnTimerRef = useRef<number>(0);

  // Update input manager configuration & live callbacks (never stale)
  useEffect(() => {
    if (inputManagerRef.current) {
      inputManagerRef.current.p1GamepadIndex = p1GamepadIndex;
      inputManagerRef.current.p2GamepadIndex = p2GamepadIndex;
      inputManagerRef.current.singleControllerMode = singleControllerMode;
      inputManagerRef.current.splitX = dimensions.width / 2;
      inputManagerRef.current.setConfig(loadControllerConfig());
      inputManagerRef.current.onRestartRequest = onRestartRequest;
      inputManagerRef.current.onRetryRequest = onRetryRequest;
      inputManagerRef.current.onMenuRequest = onMenuRequest;
      inputManagerRef.current.onBriefingRequest = onBriefingRequest;
    }
  }, [
    p1GamepadIndex,
    p2GamepadIndex,
    singleControllerMode,
    dimensions.width,
    onRestartRequest,
    onRetryRequest,
    onMenuRequest,
    onBriefingRequest,
  ]);

  const getImage = (src: string): HTMLImageElement | null => {
    let img = imageCacheRef.current.get(src);
    if (!img) {
      img = new Image();
      img.src = src;
      imageCacheRef.current.set(src, img);
    }
    return img.complete && img.naturalWidth > 0 ? img : null;
  };

  // Preload textures
  useEffect(() => {
    const list = [...ALL_PLANET_TEXTURES, "/assets/sprites/starfieldHD.png"];
    list.forEach((src) => getImage(src));
  }, []);

  // Initialize Pitch-Black Sector Point-Size Starfields (for Dimming/Brightening & Black Hole Lensing)
  useEffect(() => {
    const hashSeed = (i: number, salt: number) => {
      let n = Math.imul(i, 374761393) + Math.imul(salt, 668265263) + Math.imul(arena.seed, 1442695041);
      n = (n ^ (n >>> 13)) >>> 0;
      n = Math.imul(n, 1274126177) >>> 0;
      return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
    };

    const p1Stars: Array<{ x: number; y: number; r: number; baseAlpha: number; phase: number; speed: number }> = [];
    for (let i = 0; i < 420; i++) {
      p1Stars.push({
        x: -180 + hashSeed(i, 11) * 960,
        y: -100 + hashSeed(i, 23) * 900,
        r: 0.55 + Math.pow(hashSeed(i, 37), 2.1) * 1.05,
        baseAlpha: 0.25 + hashSeed(i, 51) * 0.72,
        phase: hashSeed(i, 67) * Math.PI * 2,
        speed: 0.0012 + hashSeed(i, 83) * 0.0032,
      });
    }
    p1SectorStarsRef.current = p1Stars;
    p2SectorStarsRef.current = p1Stars.map((s) => ({ ...s, x: s.x + 600 }));
    hygStarsRef.current = generateHygStarfield(
      Math.max(1, dimensions.width),
      Math.max(1, dimensions.height)
    );
  }, [dimensions.width, dimensions.height, arena.seed]);

  // Main Simulation & Render Loop
  useEffect(() => {
    if (!inputManagerRef.current) {
      inputManagerRef.current = new PvPInputManager();
    }
    inputManagerRef.current.p1GamepadIndex = p1GamepadIndex;
    inputManagerRef.current.p2GamepadIndex = p2GamepadIndex;
    inputManagerRef.current.singleControllerMode = singleControllerMode;
    inputManagerRef.current.splitX = dimensions.width / 2;
    inputManagerRef.current.onRestartRequest = onRestartRequest;
    inputManagerRef.current.onRetryRequest = onRetryRequest;
    inputManagerRef.current.onMenuRequest = onMenuRequest;
    inputManagerRef.current.onBriefingRequest = onBriefingRequest;

    let isRunning = true;

    const gameLoop = (currentTime: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const dt = Math.min(0.05, (currentTime - lastTimeRef.current) / 1000);
      lastTimeRef.current = currentTime;

      const p1 = p1CometRef.current;
      const p2 = p2CometRef.current;
      const p1Bodies = p1BodiesRef.current;
      const p2Bodies = p2BodiesRef.current;
      const p1Checkpoints = p1CheckpointsRef.current;
      const p2Checkpoints = p2CheckpointsRef.current;
      const p1FuelCheckpoints = p1FuelCheckpointsRef.current;
      const p2FuelCheckpoints = p2FuelCheckpointsRef.current;
      const p1Notices = p1NoticesRef.current;
      const p2Notices = p2NoticesRef.current;
      const p1Pulses = p1PulsesRef.current;
      const p2Pulses = p2PulsesRef.current;
      const input = inputManagerRef.current!;

      const lockComet = (
        comet: CometEntity,
        playerIndex: 1 | 2,
        hullRef: React.MutableRefObject<HullStressTelemetry>
      ) => {
        if (comet.state === "aiming" || comet.state === "flying") {
          comet.state = "locked";
          comet.vel = { x: 0, y: 0 };
          comet.outOfBoundsTimer = 0;
        }
        hullRef.current = { ...ZERO_HULL };
        input.lockPlayer(playerIndex);
      };

      const respawnPlayerComet = (playerIndex: 1 | 2) => {
        if (roundResolvedRef.current || isRoundOver || roundTimerRef.current <= 0) return;
        const isP1 = playerIndex === 1;
        const comet = isP1 ? p1 : p2;
        const checkpoints = isP1 ? p1Checkpoints : p2Checkpoints;
        const fuelPods = isP1 ? p1FuelCheckpoints : p2FuelCheckpoints;
        const notices = isP1 ? p1Notices : p2Notices;
        const offsetX = isP1 ? 0 : 600;

        comet.pos = { x: arena.startPos.x + offsetX, y: arena.startPos.y };
        comet.vel = { x: 0, y: 0 };
        comet.fuel = arena.initialFuel;
        comet.maxFuel = arena.initialFuel;
        comet.state = "aiming";
        comet.flightTime = 0;
        comet.trail = [];
        comet.portalCooldown = 0;
        comet.boosterCooldowns = {};
        comet.slingshotCooldowns = {};
        comet.outOfBoundsTimer = 0;
        comet.crashReason = undefined;

        for (const cp of checkpoints) {
          cp.completed = false;
          cp.completedTime = undefined;
          cp.currentOrbitTime = 0;
        }
        for (const fp of fuelPods) {
          fp.collected = false;
          fp.collectedTime = undefined;
        }

        if (isP1) {
          p1CrashSoundPlayedRef.current = false;
          p1LastOobSecRef.current = 99;
          p1RespawnTimerRef.current = 0;
          p1HullStressRef.current = { ...ZERO_HULL };
        } else {
          p2CrashSoundPlayedRef.current = false;
          p2LastOobSecRef.current = 99;
          p2RespawnTimerRef.current = 0;
          p2HullStressRef.current = { ...ZERO_HULL };
        }

        input.resetPlayerForRespawn(playerIndex);
        spawnNotice(notices, comet.pos, "RELAUNCH READY", isP1 ? "#ffffff" : "#e9d5ff");
      };

      input.onPlayerRelaunch = (playerIndex: 1 | 2) => {
        respawnPlayerComet(playerIndex);
      };

      const roundLocked = roundResolvedRef.current || isRoundOver;
      let p1Action = input.getIdleAction(1);
      let p2Action = input.getIdleAction(2);

      if (isPaused) {
        input.syncPausedState();
      } else if (roundLocked) {
        // Round already won / resolved: strictly freeze & lock out both comets so neither can trigger or fly
        roundResolvedRef.current = true;
        lockComet(p1, 1, p1HullStressRef);
        lockComet(p2, 2, p2HullStressRef);
        input.pollRoundOverNavigation(roundWinner === "failed");

        const shakeDecay = Math.exp(-11 * dt);
        p1ShakeRef.current = p1ShakeRef.current > 0.08 ? p1ShakeRef.current * shakeDecay : 0;
        p2ShakeRef.current = p2ShakeRef.current > 0.08 ? p2ShakeRef.current * shakeDecay : 0;
        updateSparks(p1, dt);
        updateSparks(p2, dt);
        updateNotices(p1Notices, dt);
        updateNotices(p2Notices, dt);
        updatePulses(p1Pulses, dt);
        updatePulses(p2Pulses, dt);

        const p1CompletedCount = p1Checkpoints.filter((c) => c.completed).length;
        const p2CompletedCount = p2Checkpoints.filter((c) => c.completed).length;
        const activeP1Cp = p1Checkpoints.find((c) => !c.completed);
        const activeP2Cp = p2Checkpoints.find((c) => !c.completed);

        onP1StateChange({
          fuel: Math.round(p1.fuel),
          maxFuel: p1.maxFuel,
          velocity: 0,
          status:
            p1.state === "goal_reached"
              ? "ORBIT_CLEAR"
              : p1.state === "locked"
              ? "LOCKED"
              : p1.state === "out_of_bounds"
              ? "SIGNAL_LOST"
              : "IMPACT",
          checkpointsCompleted: p1CompletedCount,
          totalCheckpoints: p1Checkpoints.length,
          activeCheckpointName: activeP1Cp?.name || "ALL GATES CLEAR",
          outOfBoundsRemaining: null,
          fuelFlash: false,
        });

        onP2StateChange({
          fuel: Math.round(p2.fuel),
          maxFuel: p2.maxFuel,
          velocity: 0,
          status:
            p2.state === "goal_reached"
              ? "ORBIT_CLEAR"
              : p2.state === "locked"
              ? "LOCKED"
              : p2.state === "out_of_bounds"
              ? "SIGNAL_LOST"
              : "IMPACT",
          checkpointsCompleted: p2CompletedCount,
          totalCheckpoints: p2Checkpoints.length,
          activeCheckpointName: activeP2Cp?.name || "ALL GATES CLEAR",
          outOfBoundsRemaining: null,
          fuelFlash: false,
        });
      } else {
        p1Action = input.getP1Action(p1.pos, p1.state, dt);
        p2Action = input.getP2Action(p2.pos, p2.state, dt);

        // Update orbiting bodies & pulsar beam rotations
        updateCelestialBodies(p1Bodies, dt);
        updateCelestialBodies(p2Bodies, dt);

        // Shared Mid-Flight Analog Maneuver & LT+Right-Stick Speed Control Solver
        const computeMidFlightThrust = (
          comet: CometEntity,
          action: ReturnType<PvPInputManager["getP1Action"]>,
          sparkColor: string
        ): Vector2D => {
          const thrust: Vector2D = { x: 0, y: 0 };
          const speed = Math.hypot(comet.vel.x, comet.vel.y);
          if (comet.fuel <= 0 || speed <= 5) return thrust;

          const fwd = { x: comet.vel.x / speed, y: comet.vel.y / speed };
          // Right-of-heading unit vector in screen coordinates (+x right, +y down)
          const rightPerp = { x: -fwd.y, y: fwd.x };
          const maneuverAccel = 300;
          const speedAccel = 430;

          if (action.speedShiftActive) {
            // 1. LT + Right Stick UP/DOWN: Analog Mid-Flight Speed Increase (+) & Decrease (-)
            const throttle = action.speedThrottle;
            if (throttle > 0.02) {
              const mag = throttle * speedAccel;
              thrust.x += fwd.x * mag;
              thrust.y += fwd.y * mag;
              emitSparks(comet, fwd, -1, "#ffffff");
              if (throttle > 0.55) {
                emitSparks(comet, fwd, -1, "#c084fc");
              }
            } else if (throttle < -0.02 && speed > 22) {
              // Clamp retro-braking smoothly so comet slows down without reversing backward
              const maxSafeDecel = Math.max(0, (speed - 22) / Math.max(dt, 0.008));
              const mag = Math.min(-throttle * speedAccel, maxSafeDecel);
              thrust.x -= fwd.x * mag;
              thrust.y -= fwd.y * mag;
              emitSparks(comet, fwd, 1, "#e9d5ff");
            }

            // Subtle X-axis steering trim while speed-shifting
            const trim = action.maneuverVector.x;
            if (Math.abs(trim) > 0.04) {
              const trimMag = trim * 165;
              thrust.x += rightPerp.x * trimMag;
              thrust.y += rightPerp.y * trimMag;
              emitSparks(comet, rightPerp, trim > 0 ? -1 : 1, sparkColor);
            }
          } else {
            // 2. Right Stick alone: Pure 360° Screen-Directional Orbital Maneuvering
            const mx = action.maneuverVector.x;
            const my = action.maneuverVector.y;
            if (Math.hypot(mx, my) > 0.04) {
              // Project stick onto perpendicular axis so comet curves toward stick direction at any heading
              const latProj = mx * rightPerp.x + my * rightPerp.y;
              if (Math.abs(latProj) > 0.04) {
                const mag = latProj * maneuverAccel;
                thrust.x += rightPerp.x * mag;
                thrust.y += rightPerp.y * mag;
                emitSparks(comet, rightPerp, latProj > 0 ? -1 : 1, sparkColor);
              }
            }
          }

          const totalThrust = Math.hypot(thrust.x, thrust.y);
          if (totalThrust > 5) {
            const effort = Math.min(1.38, totalThrust / 300);
            comet.fuel = Math.max(0, comet.fuel - 26 * effort * dt);
          }

          return thrust;
        };

        // --- PHASE 1: FLYING PHYSICS & MARKER EVALUATION (BEFORE ALLOWING ANY NEW LAUNCHES) ---
        if (p1.state === "flying") {
          const thrust1 = computeMidFlightThrust(p1, p1Action, "#ffffff");

          stepCometPhysics(p1, p1Bodies, thrust1, dt, arena.gravityConstant);
          checkCollisionsAndBounds(p1, p1Bodies, arena.bounds, dt, {
            onPortalTransit: (transit: WormholeTransitResult) => {
              emitRadialBurst(p1, transit.entryPos, "#f59e0b", 16);
              emitRadialBurst(p1, transit.exitPos, "#e9d5ff", 18);
              spawnPulse(p1Pulses, transit.entryPos, transit.entryBody.radius, transit.entryBody.radius * 3.6, "#f59e0b", "entry");
              spawnPulse(p1Pulses, transit.exitPos, transit.exitBody.radius, transit.exitBody.radius * 4.2, "#e9d5ff", "exit");
              spawnNotice(p1Notices, transit.exitPos, "WORMHOLE +12 FUEL", "#e9d5ff");
              p1FuelFlashUntilRef.current = currentTime + 900;
              p1ShakeRef.current = Math.max(p1ShakeRef.current, 6.8);
              audio.playWormholeSound();
              haptics.playWormholeTransit(1, inputManagerRef.current?.getGamepadForPlayer(1));
            },
            onPenroseSlingshot: (body, addedFuel) => {
              emitRadialBurst(p1, body.pos, "#c084fc", 18);
              spawnPulse(p1Pulses, body.pos, body.radius * 1.1, body.radius * 3.8, "#c084fc", "penrose");
              spawnNotice(
                p1Notices,
                body.pos,
                addedFuel > 0 ? `PENROSE +${addedFuel} FUEL` : "PENROSE SLINGSHOT",
                "#e9d5ff"
              );
              if (addedFuel > 0) p1FuelFlashUntilRef.current = currentTime + 900;
              p1ShakeRef.current = Math.max(p1ShakeRef.current, 6.2);
              audio.playPenroseSlingshotSound();
              haptics.playPenroseSlingshot(1, inputManagerRef.current?.getGamepadForPlayer(1));
            },
            onBoosterHit: (body) => {
              emitRadialBurst(p1, body.pos, "#c084fc", 12);
              spawnNotice(p1Notices, body.pos, "ION SLIPSTREAM", "#e9d5ff");
              p1ShakeRef.current = Math.max(p1ShakeRef.current, 4.0);
              haptics.playIonBooster(1, inputManagerRef.current?.getGamepadForPlayer(1));
            },
          });

          // Sample real-time hull stress & drive continuous tactile vibrations + micro-sparks
          const p1Hull = sampleHullStress(p1.pos, p1.vel, p1Bodies, arena.gravityConstant);
          p1HullStressRef.current = p1Hull;
          if (p1.state === "flying") {
            const gp1 = inputManagerRef.current?.getGamepadForPlayer(1);
            haptics.updateContinuousFlight(
              1,
              gp1,
              {
                hull: p1Hull,
                maneuverMag: Math.hypot(p1Action.maneuverVector.x, p1Action.maneuverVector.y),
                maneuverX: p1Action.maneuverVector.x,
                speedThrottle: p1Action.speedThrottle,
                speedShiftActive: p1Action.speedShiftActive,
                ltPull: p1Action.rawLt,
                hasFuel: p1.fuel > 0,
                isOob: p1.outOfBoundsTimer > 0,
                oobUrgency: Math.min(1, p1.outOfBoundsTimer / Math.max(0.1, p1.maxOutOfBoundsTime)),
              },
              currentTime
            );
            // Shed heated hull-friction micro-sparks during aerobraking or intense plasma buffeting
            if ((p1Hull.aerobrake > 0.25 || p1Hull.buffet > 0.4) && Math.random() < 0.42) {
              const spd1 = Math.hypot(p1.vel.x, p1.vel.y);
              if (spd1 > 10) {
                emitSparks(p1, { x: p1.vel.x / spd1, y: p1.vel.y / spd1 }, -1, "#e9d5ff");
              }
            }
          }

          // Out-of-bounds escalating lub-dub heartbeat vibration (3, 2, 1)
          if (p1.state === "flying" && p1.outOfBoundsTimer > 0) {
            const remSec = Math.ceil(Math.max(0, p1.maxOutOfBoundsTime - p1.outOfBoundsTimer));
            if (remSec < p1LastOobSecRef.current && remSec >= 1) {
              p1LastOobSecRef.current = remSec;
              p1ShakeRef.current = Math.max(p1ShakeRef.current, remSec <= 1 ? 3.5 : 2.0);
              audio.playOobWarningBeep(remSec);
              haptics.playOobHeartbeat(1, inputManagerRef.current?.getGamepadForPlayer(1), remSec);
            }
          } else {
            p1LastOobSecRef.current = 99;
          }

          const p1CurrentState = p1.state as string;
          if ((p1CurrentState === "crashed" || p1CurrentState === "out_of_bounds") && !p1CrashSoundPlayedRef.current) {
            p1CrashSoundPlayedRef.current = true;
            p1ShakeRef.current = Math.max(p1ShakeRef.current, 12.5);
            audio.playCrashSound();
            if (p1CurrentState === "out_of_bounds") {
              haptics.playLevelFailed(1, inputManagerRef.current?.getGamepadForPlayer(1));
            } else {
              haptics.playCrashImpact(1, inputManagerRef.current?.getGamepadForPlayer(1));
            }
          }

          if (p1CurrentState === "flying") {
            // Anytime-collectible Fuel Checkpoints
            evaluateFuelCheckpoints(p1, p1FuelCheckpoints, (fuelCp, added) => {
              emitRadialBurst(p1, fuelCp.pos, "#c084fc", 16);
              spawnNotice(
                p1Notices,
                fuelCp.pos,
                added > 0 ? `+${added} FUEL` : "FUEL FULL",
                "#e9d5ff"
              );
              p1FuelFlashUntilRef.current = currentTime + 900;
              p1ShakeRef.current = Math.max(p1ShakeRef.current, 2.2);
              audio.playFuelRechargeSound();
              haptics.playFuelPickup(1, inputManagerRef.current?.getGamepadForPlayer(1));
            });

            const p1Result = evaluateGoals(p1, p1Bodies, p1Checkpoints, dt, (clearedGate) => {
              p1ShakeRef.current = Math.max(p1ShakeRef.current, 2.8);
              audio.playCheckpointSound(clearedGate.order ?? 0);
              haptics.playGateClear(
                1,
                inputManagerRef.current?.getGamepadForPlayer(1),
                clearedGate.order ?? 0
              );
            });
            if (p1Result) {
              p1.state = "goal_reached";
              p1ShakeRef.current = Math.max(p1ShakeRef.current, 4.5);
              audio.playGoalSound();
              haptics.playVictory(1, inputManagerRef.current?.getGamepadForPlayer(1));
              confetti({
                particleCount: 70,
                spread: 60,
                origin: { x: 0.25, y: 0.5 },
                colors: ["#ffffff", "#e9d5ff", "#a855f7", "#c084fc"],
              });
            }
          }
        } else if (p1.state !== "aiming") {
          p1HullStressRef.current = { ...ZERO_HULL };
        }

        if (p2.state === "flying") {
          const thrust2 = computeMidFlightThrust(p2, p2Action, "#c084fc");

          const p2Bounds = {
            minX: arena.bounds.minX + 600,
            maxX: arena.bounds.maxX + 600,
            minY: arena.bounds.minY,
            maxY: arena.bounds.maxY,
          };

          stepCometPhysics(p2, p2Bodies, thrust2, dt, arena.gravityConstant);
          checkCollisionsAndBounds(p2, p2Bodies, p2Bounds, dt, {
            onPortalTransit: (transit: WormholeTransitResult) => {
              emitRadialBurst(p2, transit.entryPos, "#f59e0b", 16);
              emitRadialBurst(p2, transit.exitPos, "#e9d5ff", 18);
              spawnPulse(p2Pulses, transit.entryPos, transit.entryBody.radius, transit.entryBody.radius * 3.6, "#f59e0b", "entry");
              spawnPulse(p2Pulses, transit.exitPos, transit.exitBody.radius, transit.exitBody.radius * 4.2, "#e9d5ff", "exit");
              spawnNotice(p2Notices, transit.exitPos, "WORMHOLE +12 FUEL", "#e9d5ff");
              p2FuelFlashUntilRef.current = currentTime + 900;
              p2ShakeRef.current = Math.max(p2ShakeRef.current, 6.8);
              audio.playWormholeSound();
              haptics.playWormholeTransit(2, inputManagerRef.current?.getGamepadForPlayer(2));
            },
            onPenroseSlingshot: (body, addedFuel) => {
              emitRadialBurst(p2, body.pos, "#c084fc", 18);
              spawnPulse(p2Pulses, body.pos, body.radius * 1.1, body.radius * 3.8, "#c084fc", "penrose");
              spawnNotice(
                p2Notices,
                body.pos,
                addedFuel > 0 ? `PENROSE +${addedFuel} FUEL` : "PENROSE SLINGSHOT",
                "#e9d5ff"
              );
              if (addedFuel > 0) p2FuelFlashUntilRef.current = currentTime + 900;
              p2ShakeRef.current = Math.max(p2ShakeRef.current, 6.2);
              audio.playPenroseSlingshotSound();
              haptics.playPenroseSlingshot(2, inputManagerRef.current?.getGamepadForPlayer(2));
            },
            onBoosterHit: (body) => {
              emitRadialBurst(p2, body.pos, "#c084fc", 12);
              spawnNotice(p2Notices, body.pos, "ION SLIPSTREAM", "#e9d5ff");
              p2ShakeRef.current = Math.max(p2ShakeRef.current, 4.0);
              haptics.playIonBooster(2, inputManagerRef.current?.getGamepadForPlayer(2));
            },
          });

          // Sample real-time hull stress & drive continuous tactile vibrations + micro-sparks
          const p2Hull = sampleHullStress(p2.pos, p2.vel, p2Bodies, arena.gravityConstant);
          p2HullStressRef.current = p2Hull;
          if (p2.state === "flying") {
            const gp2 = inputManagerRef.current?.getGamepadForPlayer(2);
            haptics.updateContinuousFlight(
              2,
              gp2,
              {
                hull: p2Hull,
                maneuverMag: Math.hypot(p2Action.maneuverVector.x, p2Action.maneuverVector.y),
                maneuverX: p2Action.maneuverVector.x,
                speedThrottle: p2Action.speedThrottle,
                speedShiftActive: p2Action.speedShiftActive,
                ltPull: p2Action.rawLt,
                hasFuel: p2.fuel > 0,
                isOob: p2.outOfBoundsTimer > 0,
                oobUrgency: Math.min(1, p2.outOfBoundsTimer / Math.max(0.1, p2.maxOutOfBoundsTime)),
              },
              currentTime
            );
            if ((p2Hull.aerobrake > 0.25 || p2Hull.buffet > 0.4) && Math.random() < 0.42) {
              const spd2 = Math.hypot(p2.vel.x, p2.vel.y);
              if (spd2 > 10) {
                emitSparks(p2, { x: p2.vel.x / spd2, y: p2.vel.y / spd2 }, -1, "#c084fc");
              }
            }
          }

          // Out-of-bounds escalating lub-dub heartbeat vibration (3, 2, 1)
          if (p2.state === "flying" && p2.outOfBoundsTimer > 0) {
            const remSec = Math.ceil(Math.max(0, p2.maxOutOfBoundsTime - p2.outOfBoundsTimer));
            if (remSec < p2LastOobSecRef.current && remSec >= 1) {
              p2LastOobSecRef.current = remSec;
              p2ShakeRef.current = Math.max(p2ShakeRef.current, remSec <= 1 ? 3.5 : 2.0);
              audio.playOobWarningBeep(remSec);
              haptics.playOobHeartbeat(2, inputManagerRef.current?.getGamepadForPlayer(2), remSec);
            }
          } else {
            p2LastOobSecRef.current = 99;
          }

          const p2CurrentState = p2.state as string;
          if ((p2CurrentState === "crashed" || p2CurrentState === "out_of_bounds") && !p2CrashSoundPlayedRef.current) {
            p2CrashSoundPlayedRef.current = true;
            p2ShakeRef.current = Math.max(p2ShakeRef.current, 12.5);
            audio.playCrashSound();
            if (p2CurrentState === "out_of_bounds") {
              haptics.playLevelFailed(2, inputManagerRef.current?.getGamepadForPlayer(2));
            } else {
              haptics.playCrashImpact(2, inputManagerRef.current?.getGamepadForPlayer(2));
            }
          }

          if (p2CurrentState === "flying") {
            evaluateFuelCheckpoints(p2, p2FuelCheckpoints, (fuelCp, added) => {
              emitRadialBurst(p2, fuelCp.pos, "#c084fc", 16);
              spawnNotice(
                p2Notices,
                fuelCp.pos,
                added > 0 ? `+${added} FUEL` : "FUEL FULL",
                "#e9d5ff"
              );
              p2FuelFlashUntilRef.current = currentTime + 900;
              p2ShakeRef.current = Math.max(p2ShakeRef.current, 2.2);
              audio.playFuelRechargeSound();
              haptics.playFuelPickup(2, inputManagerRef.current?.getGamepadForPlayer(2));
            });

            const p2Result = evaluateGoals(p2, p2Bodies, p2Checkpoints, dt, (clearedGate) => {
              p2ShakeRef.current = Math.max(p2ShakeRef.current, 2.8);
              audio.playCheckpointSound(clearedGate.order ?? 0);
              haptics.playGateClear(
                2,
                inputManagerRef.current?.getGamepadForPlayer(2),
                clearedGate.order ?? 0
              );
            });
            if (p2Result) {
              p2.state = "goal_reached";
              p2ShakeRef.current = Math.max(p2ShakeRef.current, 4.5);
              audio.playGoalSound();
              haptics.playVictory(2, inputManagerRef.current?.getGamepadForPlayer(2));
              confetti({
                particleCount: 70,
                spread: 60,
                origin: { x: 0.75, y: 0.5 },
                colors: ["#c084fc", "#ffffff", "#e9d5ff", "#9333ea"],
              });
            }
          }
        } else if (p2.state !== "aiming") {
          p2HullStressRef.current = { ...ZERO_HULL };
        }

        // --- PHASE 2: IMMEDIATE OPPONENT LOCKOUT ON FULL MARKER COMPLETION ---
        const gp1Now = inputManagerRef.current?.getGamepadForPlayer(1);
        const gp2Now = inputManagerRef.current?.getGamepadForPlayer(2);
        if (!roundResolvedRef.current) {
          if (p1.state === "goal_reached" && p2.state === "goal_reached") {
            roundResolvedRef.current = true;
            input.lockPlayer(1);
            input.lockPlayer(2);
            onRoundEnd("draw", "SYNCHRONOUS ORBIT! ROUND DRAW");
          } else if (p1.state === "goal_reached") {
            roundResolvedRef.current = true;
            // Immediately freeze & lock Player 2 so they CANNOT trigger or fly their comet
            lockComet(p2, 2, p2HullStressRef);
            input.lockPlayer(1);
            p2Action = input.getIdleAction(2);
            haptics.playLevelFailed(2, gp2Now);
            onRoundEnd("p1", "PLAYER 1 CLEARED ALL MARKERS FIRST!");
          } else if (p2.state === "goal_reached") {
            roundResolvedRef.current = true;
            // Immediately freeze & lock Player 1 so they CANNOT trigger or fly their comet
            lockComet(p1, 1, p1HullStressRef);
            input.lockPlayer(2);
            p1Action = input.getIdleAction(1);
            haptics.playLevelFailed(1, gp1Now);
            onRoundEnd("p2", "PLAYER 2 CLEARED ALL MARKERS FIRST!");
          }
        }

        // --- PHASE 3: AIMING & LAUNCH (STRICTLY BLOCKED ONCE ROUND IS RESOLVED) ---
        const lz = arena.launchZone || { minX: 54, maxX: 142, minY: 548, maxY: 636 };
        if (!roundResolvedRef.current) {
          if (p1.state === "aiming") {
            // Dynamic (X, Y) Coordinate Positioning via D-Pad strictly within Bounded Launch Area
            if (p1Action.posDelta.x !== 0 || p1Action.posDelta.y !== 0) {
              p1.pos.x = Math.max(
                lz.minX + 8,
                Math.min(lz.maxX - 8, p1.pos.x + p1Action.posDelta.x)
              );
              p1.pos.y = Math.max(
                lz.minY + 8,
                Math.min(lz.maxY - 8, p1.pos.y + p1Action.posDelta.y)
              );
            }

            if (p1Action.requestLaunch && p1Action.aimPower > 0.02) {
              const launchSpeed = p1Action.aimPower * 420 + 80;
              p1.vel = {
                x: p1Action.aimVector.x * launchSpeed,
                y: p1Action.aimVector.y * launchSpeed,
              };
              p1.state = "flying";
              p1ShakeRef.current = Math.max(p1ShakeRef.current, 4.2 + p1Action.aimPower * 3.8);
              audio.playLaunchSound(p1Action.aimPower);
              haptics.playLaunch(1, inputManagerRef.current?.getGamepadForPlayer(1), p1Action.aimPower);
            }
            p1HullStressRef.current = { ...ZERO_HULL };
          }

          if (p2.state === "aiming") {
            // Dynamic (X, Y) Coordinate Positioning via D-Pad strictly within Bounded Launch Area
            if (p2Action.posDelta.x !== 0 || p2Action.posDelta.y !== 0) {
              p2.pos.x = Math.max(
                lz.minX + 600 + 8,
                Math.min(lz.maxX + 600 - 8, p2.pos.x + p2Action.posDelta.x)
              );
              p2.pos.y = Math.max(
                lz.minY + 8,
                Math.min(lz.maxY - 8, p2.pos.y + p2Action.posDelta.y)
              );
            }

            if (p2Action.requestLaunch && p2Action.aimPower > 0.02) {
              const launchSpeed = p2Action.aimPower * 420 + 80;
              p2.vel = {
                x: p2Action.aimVector.x * launchSpeed,
                y: p2Action.aimVector.y * launchSpeed,
              };
              p2.state = "flying";
              p2ShakeRef.current = Math.max(p2ShakeRef.current, 4.2 + p2Action.aimPower * 3.8);
              audio.playLaunchSound(p2Action.aimPower);
              haptics.playLaunch(2, inputManagerRef.current?.getGamepadForPlayer(2), p2Action.aimPower);
            }
            p2HullStressRef.current = { ...ZERO_HULL };
          }
        }

        // Smooth exponential decay of independent sector micro-shakes
        const shakeDecay = Math.exp(-11 * dt);
        p1ShakeRef.current = p1ShakeRef.current > 0.08 ? p1ShakeRef.current * shakeDecay : 0;
        p2ShakeRef.current = p2ShakeRef.current > 0.08 ? p2ShakeRef.current * shakeDecay : 0;

        // --- STRICT 60-SECOND STAGE CLOCK (STARTS IMMEDIATELY WHEN STAGE IS ACTIVE) ---
        if (!roundResolvedRef.current && roundTimerRef.current > 0) {
          roundTimerRef.current = Math.max(0, roundTimerRef.current - dt);
          const displaySec = Math.ceil(roundTimerRef.current);
          if (displaySec !== lastReportedTimerSecRef.current) {
            lastReportedTimerSecRef.current = displaySec;
            onTimerUpdate?.(displaySec);
            if (displaySec > 0 && displaySec <= 5) {
              audio.playCountdownBeep(false);
              haptics.playTimerUrgencyTick(1, inputManagerRef.current?.getGamepadForPlayer(1), displaySec);
              haptics.playTimerUrgencyTick(2, inputManagerRef.current?.getGamepadForPlayer(2), displaySec);
            } else if (displaySec === 0) {
              audio.playCountdownBeep(true);
            }
          }
        }

        // --- PHASE 4: MID-STAGE AUTO-RESPAWN ON CRASH & STRICT 1-MINUTE TIMEOUT ARBITRATION ---
        const p1CompletedCount = p1Checkpoints.filter((c) => c.completed).length;
        const p2CompletedCount = p2Checkpoints.filter((c) => c.completed).length;

        if (!roundResolvedRef.current) {
          const p1State = p1.state as string;
          const p2State = p2.state as string;
          const p1Failed = p1State === "crashed" || p1State === "out_of_bounds";
          const p2Failed = p2State === "crashed" || p2State === "out_of_bounds";
          const timeExpired = roundTimerRef.current <= 0;
          const gp1 = gp1Now;
          const gp2 = gp2Now;

          if (timeExpired) {
            // 1-minute stage clock expired with no full marker completion: lock both comets, 0 points, advance stage
            roundResolvedRef.current = true;
            lockComet(p1, 1, p1HullStressRef);
            lockComet(p2, 2, p2HullStressRef);
            haptics.playLevelFailed(1, gp1);
            haptics.playLevelFailed(2, gp2);
            onRoundEnd("draw", "TIME UP (1:00) — NO STAGE COMPLETION");
          } else {
            // Still time left in the 1-minute stage: automatically respawn crashed/OOB comets so pilots can retry!
            if (p1Failed) {
              if (p1RespawnTimerRef.current <= 0) {
                p1RespawnTimerRef.current = 0.65;
                spawnNotice(
                  p1Notices,
                  p1.pos,
                  p1State === "out_of_bounds" ? "OOB — RELAUNCHING" : "IMPACT — RELAUNCHING",
                  "#e9d5ff"
                );
              } else {
                p1RespawnTimerRef.current -= dt;
                if (p1RespawnTimerRef.current <= 0) {
                  respawnPlayerComet(1);
                }
              }
            }

            if (p2Failed && !singleControllerMode) {
              if (p2RespawnTimerRef.current <= 0) {
                p2RespawnTimerRef.current = 0.65;
                spawnNotice(
                  p2Notices,
                  p2.pos,
                  p2State === "out_of_bounds" ? "OOB — RELAUNCHING" : "IMPACT — RELAUNCHING",
                  "#e9d5ff"
                );
              } else {
                p2RespawnTimerRef.current -= dt;
                if (p2RespawnTimerRef.current <= 0) {
                  respawnPlayerComet(2);
                }
              }
            }
          }
        }

        // Update telemetry for HUD with Checkpoints Progression & OOB Countdown
        const speed1 = Math.round(Math.sqrt(p1.vel.x * p1.vel.x + p1.vel.y * p1.vel.y));
        const speed2 = Math.round(Math.sqrt(p2.vel.x * p2.vel.x + p2.vel.y * p2.vel.y));

        const activeP1Cp = p1Checkpoints.find((c) => !c.completed);
        const activeP2Cp = p2Checkpoints.find((c) => !c.completed);

        const p1OobRem =
          p1.state === "flying" && p1.outOfBoundsTimer > 0
            ? Math.max(0, p1.maxOutOfBoundsTime - p1.outOfBoundsTimer)
            : null;
        const p2OobRem =
          p2.state === "flying" && p2.outOfBoundsTimer > 0
            ? Math.max(0, p2.maxOutOfBoundsTime - p2.outOfBoundsTimer)
            : null;

        onP1StateChange({
          fuel: Math.round(p1.fuel),
          maxFuel: p1.maxFuel,
          velocity: speed1,
          status:
            p1.state === "aiming"
              ? "READY"
              : p1.state === "flying"
              ? p1OobRem !== null
                ? `OOB ${p1OobRem.toFixed(1)}s`
                : "FLYING"
              : p1.state === "goal_reached"
              ? "ORBIT_CLEAR"
              : p1.state === "locked"
              ? "LOCKED"
              : p1.state === "out_of_bounds"
              ? "SIGNAL_LOST"
              : "IMPACT",
          checkpointsCompleted: p1CompletedCount,
          totalCheckpoints: p1Checkpoints.length,
          activeCheckpointName: activeP1Cp?.name || "ALL GATES CLEAR",
          outOfBoundsRemaining: p1OobRem,
          fuelFlash: currentTime < p1FuelFlashUntilRef.current,
        });

        onP2StateChange({
          fuel: Math.round(p2.fuel),
          maxFuel: p2.maxFuel,
          velocity: speed2,
          status:
            p2.state === "aiming"
              ? singleControllerMode
                ? "STANDBY"
                : "READY"
              : p2.state === "flying"
              ? p2OobRem !== null
                ? `OOB ${p2OobRem.toFixed(1)}s`
                : "FLYING"
              : p2.state === "goal_reached"
              ? "ORBIT_CLEAR"
              : p2.state === "locked"
              ? "LOCKED"
              : p2.state === "out_of_bounds"
              ? "SIGNAL_LOST"
              : "IMPACT",
          checkpointsCompleted: p2CompletedCount,
          totalCheckpoints: p2Checkpoints.length,
          activeCheckpointName: activeP2Cp?.name || "ALL GATES CLEAR",
          outOfBoundsRemaining: p2OobRem,
          fuelFlash: currentTime < p2FuelFlashUntilRef.current,
        });

        updateSparks(p1, dt);
        updateSparks(p2, dt);
        updateNotices(p1Notices, dt);
        updateNotices(p2Notices, dt);
        updatePulses(p1Pulses, dt);
        updatePulses(p2Pulses, dt);
      }

      // Sync canvas backing buffer directly to actual CSS size * live DPR (prevents SSR/DPI zoom offset)
      const cssW = Math.max(1, Math.round(canvas.clientWidth || dimensions.width));
      const cssH = Math.max(1, Math.round(canvas.clientHeight || dimensions.height));
      const liveDpr =
        typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1;
      const bufW = Math.round(cssW * liveDpr);
      const bufH = Math.round(cssH * liveDpr);
      if (canvas.width !== bufW || canvas.height !== bufH) {
        canvas.width = bufW;
        canvas.height = bufH;
      }

      // Render edge to edge frame
      renderPvPEdgeToEdge(
        ctx,
        cssW,
        cssH,
        liveDpr,
        p1,
        p2,
        p1Bodies,
        p2Bodies,
        p1Checkpoints,
        p2Checkpoints,
        p1FuelCheckpoints,
        p2FuelCheckpoints,
        p1Notices,
        p2Notices,
        p1Pulses,
        p2Pulses,
        p1Action,
        p2Action,
        currentTime
      );

      if (isRunning) {
        animFrameRef.current = requestAnimationFrame(gameLoop);
      }
    };

    animFrameRef.current = requestAnimationFrame(gameLoop);

    return () => {
      isRunning = false;
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
      inputManagerRef.current?.destroy();
    };
  }, [
    arena,
    isPaused,
    isRoundOver,
    roundWinner,
    dimensions.width,
    dimensions.height,
    dimensions.dpr,
    p1GamepadIndex,
    p2GamepadIndex,
    singleControllerMode,
    onP1StateChange,
    onP2StateChange,
    onRoundEnd,
    onRestartRequest,
    onRetryRequest,
    onMenuRequest,
    onBriefingRequest,
    onTimerUpdate,
  ]);

  const emitSparks = (comet: CometEntity, dir: Vector2D, sign: number, color: string) => {
    for (let i = 0; i < 2; i++) {
      const spread = (Math.random() - 0.5) * 0.7;
      const spd = Math.random() * 80 + 40;
      comet.sparks.push({
        x: comet.pos.x,
        y: comet.pos.y,
        vx: (dir.x * sign + spread) * spd,
        vy: (dir.y * sign + spread) * spd,
        color: Math.random() > 0.4 ? color : "#ffffff",
        life: 0.22,
        maxLife: 0.22,
        size: Math.random() * 2.5 + 1.2,
      });
    }
  };

  const emitRadialBurst = (
    comet: CometEntity,
    origin: Vector2D,
    color: string,
    count: number = 14
  ) => {
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const spd = 65 + Math.random() * 115;
      comet.sparks.push({
        x: origin.x,
        y: origin.y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        color: i % 3 === 0 ? "#ffffff" : color,
        life: 0.45,
        maxLife: 0.45,
        size: 1.6 + Math.random() * 2.2,
      });
    }
  };

  const spawnNotice = (
    list: FloatingNotice[],
    origin: Vector2D,
    text: string,
    color: string
  ) => {
    list.push({
      x: origin.x,
      y: origin.y - 12,
      text,
      color,
      life: 1.1,
      maxLife: 1.1,
    });
  };

  const updateNotices = (list: FloatingNotice[], dt: number) => {
    for (let i = list.length - 1; i >= 0; i--) {
      const n = list[i];
      n.y -= 28 * dt;
      n.life -= dt;
      if (n.life <= 0) {
        list.splice(i, 1);
      }
    }
  };

  const spawnPulse = (
    list: WarpPulseEffect[],
    origin: Vector2D,
    radius: number,
    maxRadius: number,
    color: string,
    kind: "entry" | "exit" | "penrose"
  ) => {
    list.push({
      x: origin.x,
      y: origin.y,
      radius,
      maxRadius,
      color,
      life: 0.65,
      maxLife: 0.65,
      kind,
    });
  };

  const updatePulses = (list: WarpPulseEffect[], dt: number) => {
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.life -= dt;
      if (p.life <= 0) {
        list.splice(i, 1);
      }
    }
  };

  const updateSparks = (comet: CometEntity, dt: number) => {
    for (let i = comet.sparks.length - 1; i >= 0; i--) {
      const s = comet.sparks[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      if (s.life <= 0) {
        comet.sparks.splice(i, 1);
      }
    }
  };

  // --- VOLUMETRIC SMUDGE HELPERS ---
  const drawSoftSmudge = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    rgb: string,
    alpha: number
  ) => {
    if (radius <= 0.2 || alpha <= 0.002) return;
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, `rgba(${rgb}, ${alpha})`);
    g.addColorStop(0.45, `rgba(${rgb}, ${alpha * 0.42})`);
    g.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  };

  // --- PITCH-BLACK POINT-SIZE STARFIELD WITH REAL BLACK HOLE GRAVITATIONAL LENSING ---
  const renderSectorPointStars = (
    ctx: CanvasRenderingContext2D,
    stars: Array<{ x: number; y: number; r: number; baseAlpha: number; phase: number; speed: number }>,
    bodies: CelestialBody[],
    timeMs: number
  ) => {
    const blackHoles = bodies.filter((b) => b.type === "black_hole");
    ctx.save();

    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const dimBright = 0.2 + 0.8 * (0.5 + 0.5 * Math.sin(timeMs * s.speed + s.phase));
      const alpha = Math.max(0.05, Math.min(1, s.baseAlpha * dimBright));

      let drawX = s.x;
      let drawY = s.y;
      let lensedStrength = 0;
      let lensAngle = 0;
      let lensRadius = 0;
      let bhX = 0;
      let bhY = 0;
      let swallowed = false;

      for (let b = 0; b < blackHoles.length; b++) {
        const bh = blackHoles[b];
        const dx = drawX - bh.pos.x;
        const dy = drawY - bh.pos.y;
        const dist = Math.hypot(dx, dy);
        const rs = bh.radius;
        const lensRange = rs * 5.2;

        if (dist < lensRange) {
          if (dist < rs * 0.42) {
            swallowed = true;
            break;
          }
          const einsteinR = rs * 1.48;
          const falloff = 1 - dist / lensRange;
          const smoothFalloff = falloff * falloff * (3 - 2 * falloff);
          const lensedDist = (dist + Math.sqrt(dist * dist + 4 * einsteinR * einsteinR)) * 0.5;
          const blendedDist = dist + (lensedDist - dist) * smoothFalloff;
          const safeDist = Math.max(rs * 1.06, blendedDist);

          const ang = Math.atan2(dy, dx);
          drawX = bh.pos.x + Math.cos(ang) * safeDist;
          drawY = bh.pos.y + Math.sin(ang) * safeDist;

          if (smoothFalloff > lensedStrength) {
            lensedStrength = smoothFalloff;
            lensAngle = ang;
            lensRadius = safeDist;
            bhX = bh.pos.x;
            bhY = bh.pos.y;
          }
        }
      }

      if (swallowed) continue;

      if (lensedStrength > 0.22 && lensRadius > 2) {
        const arcHalf = Math.min(0.55, lensedStrength * 0.42);
        const magBoost = Math.min(1, alpha * (1 + lensedStrength * 0.7));
        ctx.strokeStyle = `rgba(255, 255, 255, ${magBoost})`;
        ctx.lineWidth = s.r * (1.15 + lensedStrength * 0.65);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(bhX, bhY, lensRadius, lensAngle - arcHalf, lensAngle + arcHalf);
        ctx.stroke();

        if (lensedStrength > 0.48) {
          ctx.strokeStyle = `rgba(233, 213, 255, ${magBoost * 0.45})`;
          ctx.lineWidth = s.r * 0.95;
          ctx.beginPath();
          ctx.arc(
            bhX,
            bhY,
            lensRadius * 0.68,
            lensAngle + Math.PI - arcHalf * 0.65,
            lensAngle + Math.PI + arcHalf * 0.65
          );
          ctx.stroke();
        }
      } else {
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
        ctx.beginPath();
        ctx.arc(drawX, drawY, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  };

  // --- SECTOR VIEWPORT HELPER (SHARED P1 / P2 RENDER PIPELINE) ---
  const renderSectorView = (
    ctx: CanvasRenderingContext2D,
    clipX: number,
    clipW: number,
    totalH: number,
    translateX: number,
    translateY: number,
    scale: number,
    sectorOffsetX: number,
    bounds: { minX: number; maxX: number; minY: number; maxY: number },
    launchZone: { minX: number; maxX: number; minY: number; maxY: number },
    comet: CometEntity,
    ghostComet: CometEntity,
    ghostOffsetX: number,
    ghostLabel: string,
    ghostRgb: string,
    bodies: CelestialBody[],
    fuelCheckpoints: FuelCheckpoint[],
    checkpoints: GoalEntity[],
    notices: FloatingNotice[],
    pulses: WarpPulseEffect[],
    action: any,
    themeColor: string,
    timeMs: number,
    shakeIntensity: number,
    hullStress: HullStressTelemetry
  ) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(clipX, 0, clipW, totalH);
    ctx.clip();

    // Independent per-sector physical micro-shake (impacts + continuous hull shudder)
    const hullJitter =
      comet.state === "flying"
        ? Math.max(hullStress.aerobrake * 1.4, hullStress.buffet * 1.6, hullStress.ergosphereDrag * 1.1)
        : 0;
    const totalShake = shakeIntensity + hullJitter;
    const shakeX =
      totalShake > 0.08
        ? (Math.sin(timeMs * 0.083) * 0.6 + (Math.random() - 0.5) * 0.8) * totalShake
        : 0;
    const shakeY =
      totalShake > 0.08
        ? (Math.cos(timeMs * 0.097) * 0.6 + (Math.random() - 0.5) * 0.8) * totalShake
        : 0;

    ctx.translate(translateX + shakeX, translateY + shakeY);
    ctx.scale(scale, scale);
    ctx.translate(sectorOffsetX, 0);

    // 0. Pitch-Black Space Point-Size Stars (Dimming & Brightening + Gravitational Bending Around Black Holes)
    const sectorStars = themeColor === "#ffffff" ? p1SectorStarsRef.current : p2SectorStarsRef.current;
    renderSectorPointStars(ctx, sectorStars, bodies, timeMs);

    // 1. Sector Perimeter (Crisp Player-Tinted Frame, Thin Neon Glow on OOB)
    renderSectorBounds(
      ctx,
      bounds,
      comet.outOfBoundsTimer,
      comet.maxOutOfBoundsTime,
      timeMs,
      themeColor
    );

    // 2. Ethereal Launch Zone Mist Pad
    renderLaunchZone(
      ctx,
      launchZone,
      comet.state === "aiming",
      action.positionConfirmed,
      timeMs,
      comet.state === "locked"
    );

    // 3. Real-Space Celestial Bodies (Original /assets/planets/ Textures + Lensing Black Holes)
    renderBodiesList(ctx, bodies, timeMs);

    // 4. Lensing / Penrose / Wormhole Volumetric Pulses
    renderWarpPulses(ctx, pulses);

    // 5. Fuel Nebula Pockets
    renderFuelCheckpointsList(ctx, fuelCheckpoints, timeMs);

    // 6. Opponent Ghost Orb Smudge (Soft Volumetric Ghost, No Cartoon Circle)
    if (ghostComet.state === "flying") {
      const gx = ghostComet.pos.x + ghostOffsetX;
      const gy = ghostComet.pos.y;
      ctx.save();
      drawSoftSmudge(ctx, gx, gy, 11, ghostRgb, 0.28);
      drawSoftSmudge(ctx, gx, gy, 4.2, "255, 255, 255", 0.55);
      ctx.font = "8.5px monospace";
      ctx.fillStyle = `rgba(${ghostRgb}, 0.8)`;
      ctx.textAlign = "center";
      ctx.fillText(ghostLabel, gx, gy - 11);
      ctx.restore();
    }

    // 7. Stardust Bead Trajectory Preview (+ Hall-Effect Aim Gate-Lock Feedback)
    renderPlayerTrajectory(
      ctx,
      comet,
      bodies,
      bounds,
      arena.gravityConstant,
      action,
      themeColor,
      timeMs,
      checkpoints,
      themeColor === "#ffffff" ? 1 : 2
    );

    // 8. Clean Checkpoint Location Markers (Rendered ABOVE bodies & trajectories, zero circles over them!)
    renderCheckpointsList(ctx, checkpoints, themeColor, timeMs);

    // 9. Comet Smudge Tail, Sparks, Nucleus (+ Hull Stress Shimmer), Aim Plume, Notices & Minimal OOB Timer
    renderCometTail(ctx, comet, themeColor);
    renderSparksList(ctx, comet.sparks);
    renderWhitishGreyComet(ctx, comet, bodies, timeMs, themeColor, action, hullStress);
    renderAimVector(ctx, comet, action, themeColor, timeMs);
    renderFloatingNotices(ctx, notices);
    renderOutOfBoundsWarning(ctx, comet, bounds, timeMs);

    ctx.restore();
  };

  // --- EDGE TO EDGE RENDERING ---
  const renderPvPEdgeToEdge = (
    ctx: CanvasRenderingContext2D,
    totalW: number,
    totalH: number,
    dpr: number,
    p1: CometEntity,
    p2: CometEntity,
    p1Bodies: CelestialBody[],
    p2Bodies: CelestialBody[],
    p1Checkpoints: GoalEntity[],
    p2Checkpoints: GoalEntity[],
    p1FuelCheckpoints: FuelCheckpoint[],
    p2FuelCheckpoints: FuelCheckpoint[],
    p1Notices: FloatingNotice[],
    p2Notices: FloatingNotice[],
    p1Pulses: WarpPulseEffect[],
    p2Pulses: WarpPulseEffect[],
    p1Action: any,
    p2Action: any,
    timeMs: number
  ) => {
    // 0. HiDPI transform reset so all logical coordinates stay 1:1 with CSS pixels
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Pure Pitch-Black Space Backdrop
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, totalW, totalH);

    // Dynamic split-screen viewport transform with safe insets for top HUD, bottom dock, and center divider
    const halfW = Math.floor(totalW / 2);
    const rightW = totalW - halfW;
    const topSafe = totalH < 720 ? 74 : 88;
    const bottomSafe = totalH < 720 ? 68 : 84;
    const sideGutter = Math.max(12, Math.min(26, Math.round(halfW * 0.03)));
    const availW = Math.max(120, halfW - sideGutter * 2);
    const availH = Math.max(120, totalH - topSafe - bottomSafe);

    const scale = Math.min(availW / 600, availH / 700);
    const offsetX = sideGutter + (availW - 600 * scale) / 2;
    const offsetY = topSafe + (availH - 700 * scale) / 2;

    const lz1 = arena.launchZone || { minX: 54, maxX: 142, minY: 548, maxY: 636 };
    const lz2 = {
      minX: lz1.minX + 600,
      maxX: lz1.maxX + 600,
      minY: lz1.minY,
      maxY: lz1.maxY,
    };
    const p2Bounds = {
      minX: arena.bounds.minX + 600,
      maxX: arena.bounds.maxX + 600,
      minY: arena.bounds.minY,
      maxY: arena.bounds.maxY,
    };

    // Player 1 Sector (Left 0..halfW — Pure White Theme)
    renderSectorView(
      ctx,
      0,
      halfW,
      totalH,
      offsetX,
      offsetY,
      scale,
      0,
      arena.bounds,
      lz1,
      p1,
      p2,
      -600,
      "P2",
      "192, 132, 252",
      p1Bodies,
      p1FuelCheckpoints,
      p1Checkpoints,
      p1Notices,
      p1Pulses,
      p1Action,
      "#ffffff",
      timeMs,
      p1ShakeRef.current,
      p1HullStressRef.current
    );

    // Player 2 Sector (Right halfW..totalW — Electric Purple Theme)
    renderSectorView(
      ctx,
      halfW,
      rightW,
      totalH,
      halfW + offsetX,
      offsetY,
      scale,
      -600,
      p2Bounds,
      lz2,
      p2,
      p1,
      600,
      "P1",
      "255, 255, 255",
      p2Bodies,
      p2FuelCheckpoints,
      p2Checkpoints,
      p2Notices,
      p2Pulses,
      p2Action,
      "#c084fc",
      timeMs,
      p2ShakeRef.current,
      p2HullStressRef.current
    );

    // Refined Obsidian-Purple Split Divider
    renderSplitDivider(ctx, halfW, totalH, timeMs);
  };

  // --- SPLIT DIVIDER (OBSIDIAN-PURPLE HAIRLINE & SMUDGE PULSE) ---
  const renderSplitDivider = (
    ctx: CanvasRenderingContext2D,
    splitX: number,
    height: number,
    timeMs: number
  ) => {
    ctx.save();
    const glowGrad = ctx.createLinearGradient(splitX - 10, 0, splitX + 10, 0);
    glowGrad.addColorStop(0, "rgba(168, 85, 247, 0.0)");
    glowGrad.addColorStop(0.5, "rgba(168, 85, 247, 0.22)");
    glowGrad.addColorStop(1, "rgba(168, 85, 247, 0.0)");
    ctx.fillStyle = glowGrad;
    ctx.fillRect(splitX - 10, 0, 20, height);

    ctx.strokeStyle = "rgba(192, 132, 252, 0.34)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(splitX + 0.5, 0);
    ctx.lineTo(splitX + 0.5, height);
    ctx.stroke();

    const pulseY = (timeMs * 0.055) % height;
    drawSoftSmudge(ctx, splitX, pulseY, 9, "192, 132, 252", 0.4);
    drawSoftSmudge(ctx, splitX, pulseY, 2.5, "255, 255, 255", 0.9);
    ctx.restore();
  };

  // --- SPRITE IMAGE-TO-COLOR PALETTE MAP (AUTHENTIC ASTRONOMICAL TONES, ZERO NEON BLUE) ---
  const SPRITE_COLOR_PALETTES: Record<string, { r: number; g: number; b: number; hex: string }> = {
    "star_sun.png": { r: 252, g: 205, b: 108, hex: "#fccd6c" },
    "star_red_giant.png": { r: 238, g: 102, b: 42, hex: "#ee662a" },
    "star_pulsar.png": { r: 232, g: 218, b: 255, hex: "#e8daff" },
    "dark_repulsor.png": { r: 168, g: 85, b: 247, hex: "#a855f7" },
    "ice_giant_1.png": { r: 226, g: 222, b: 228, hex: "#e2dee4" },
    "ice_giant_2.png": { r: 204, g: 198, b: 220, hex: "#ccc6dc" },
    "Dead_1.png": { r: 158, g: 146, b: 158, hex: "#9e929e" },
    "Dead_2.png": { r: 168, g: 156, b: 164, hex: "#a89ca4" },
    "Dead_3.png": { r: 175, g: 170, b: 192, hex: "#afaac0" },
    "exotic_1.png": { r: 185, g: 90, b: 190, hex: "#b95abe" },
    "exotic_2.png": { r: 145, g: 85, b: 195, hex: "#9155c3" },
    "exotic_3.png": { r: 150, g: 95, b: 220, hex: "#965fdc" },
    "gas_1.png": { r: 204, g: 172, b: 146, hex: "#ccac92" },
    "gas_2.png": { r: 198, g: 164, b: 148, hex: "#c6a494" },
    "gas_3.png": { r: 196, g: 168, b: 162, hex: "#c4a8a2" },
    "habitable_1.png": { r: 120, g: 160, b: 148, hex: "#78a094" },
    "habitable_2.png": { r: 132, g: 168, b: 156, hex: "#84a89c" },
    "rocky_1.png": { r: 192, g: 136, b: 92, hex: "#c0885c" },
    "rocky_2.png": { r: 188, g: 132, b: 84, hex: "#bc8454" },
    "rocky_3.png": { r: 215, g: 134, b: 68, hex: "#d78644" },
    "scorched_1.png": { r: 215, g: 88, b: 52, hex: "#d75834" },
    "scorched_2.png": { r: 195, g: 64, b: 48, hex: "#c34030" },
    "toxic_1.png": { r: 178, g: 176, b: 118, hex: "#b2b076" },
    "toxic_2.png": { r: 186, g: 180, b: 122, hex: "#bab47a" },
    "toxic_3.png": { r: 172, g: 174, b: 118, hex: "#acae76" },
    "volcanic_1.png": { r: 204, g: 68, b: 46, hex: "#cc442e" },
    "volcanic_2.png": { r: 214, g: 92, b: 42, hex: "#d65c2a" },
    "ocean_1.png": { r: 186, g: 188, b: 208, hex: "#babcd0" },
    "ocean_2.png": { r: 196, g: 194, b: 216, hex: "#c4c2d8" },
    "ocean_3.png": { r: 178, g: 182, b: 204, hex: "#b2b6cc" },
    "frozen_1.png": { r: 208, g: 212, b: 222, hex: "#d0d4de" },
    "frozen_2.png": { r: 214, g: 216, b: 226, hex: "#d6d8e2" },
    "frozen_3.png": { r: 218, g: 220, b: 230, hex: "#dadce6" },
  };

  const getBodyAtmosphereColor = (body: CelestialBody): { r: number; g: number; b: number; hex: string } => {
    const sprite = body.sprite || "";
    const filename = sprite.split("/").pop() || "";
    if (filename && SPRITE_COLOR_PALETTES[filename]) {
      return SPRITE_COLOR_PALETTES[filename];
    }
    if (body.color && body.color.startsWith("#")) {
      const hex = body.color.slice(1);
      const r = parseInt(hex.slice(0, 2), 16) || 192;
      const g = parseInt(hex.slice(2, 4), 16) || 132;
      const b = parseInt(hex.slice(4, 6), 16) || 252;
      // Sanitize any blue dominance to pearlescent amethyst
      if (b > r + 30 && b > g + 30) {
        return { r: 210, g: 205, b: 220, hex: "#d2cddc" };
      }
      return { r, g, b, hex: body.color };
    }
    return { r: 192, g: 132, b: 252, hex: "#c084fc" };
  };

  // --- WARP / PENROSE LENSING PULSES (SOFT VOLUMETRIC SHELLS, ZERO STROKE LINES) ---
  const renderWarpPulses = (
    ctx: CanvasRenderingContext2D,
    pulses: WarpPulseEffect[]
  ) => {
    for (const p of pulses) {
      const progress = 1 - Math.max(0, Math.min(1, p.life / p.maxLife));
      const curR = p.radius + (p.maxRadius - p.radius) * progress;
      const alpha = (1 - progress) * 0.45;
      const band = Math.max(6, curR * 0.28);
      const rgb =
        p.kind === "entry"
          ? "245, 158, 11"
          : p.kind === "penrose"
          ? "192, 132, 252"
          : "233, 213, 255";

      const g = ctx.createRadialGradient(
        p.x,
        p.y,
        Math.max(0, curR - band),
        p.x,
        p.y,
        curR + band
      );
      g.addColorStop(0, `rgba(${rgb}, 0)`);
      g.addColorStop(0.5, `rgba(${rgb}, ${alpha})`);
      g.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, curR + band, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  // --- CELESTIAL BODIES LIST WITH PHOTOREALISTIC VOLUMETRIC SMUDGE RENDERING ---
  const renderBodiesList = (
    ctx: CanvasRenderingContext2D,
    bodies: CelestialBody[],
    timeMs: number
  ) => {
    // 0. Einstein-Rosen Wormhole Quantum Dust Bokeh Motes (Zero dashed lines!)
    for (const b of bodies) {
      if (b.type === "black_hole" && b.linkedBodyId) {
        const wh = bodies.find((w) => w.id === b.linkedBodyId && w.type === "white_hole");
        if (wh) {
          ctx.save();
          const dx = wh.pos.x - b.pos.x;
          const dy = wh.pos.y - b.pos.y;
          const midX = (b.pos.x + wh.pos.x) * 0.5 - dy * 0.08;
          const midY = (b.pos.y + wh.pos.y) * 0.5 + dx * 0.08;

          const moteCount = 8;
          for (let m = 0; m < moteCount; m++) {
            const t = ((timeMs * 0.00028 + m / moteCount) % 1.0);
            const omt = 1 - t;
            const px = omt * omt * b.pos.x + 2 * omt * t * midX + t * t * wh.pos.x;
            const py = omt * omt * b.pos.y + 2 * omt * t * midY + t * t * wh.pos.y;
            const fade = Math.sin(t * Math.PI);
            const rgb = t < 0.35 ? "245, 158, 11" : t < 0.72 ? "192, 132, 252" : "245, 243, 255";
            drawSoftSmudge(ctx, px, py, 5.5 + fade * 3.0, rgb, 0.22 * fade);
            drawSoftSmudge(ctx, px, py, 1.8, "255, 255, 255", 0.48 * fade);
          }
          ctx.restore();
        }
      }
    }

    for (const b of bodies) {
      const spritePath = resolveBodySprite(b);
      const planetImg = spritePath ? getImage(spritePath) : null;
      const atmoCol = getBodyAtmosphereColor(b);

      // 1. Orbiting Zodiacal Dust Wake Arc (Soft trailing smudge motes, NO dashed circle!)
      if (b.orbitCenter && b.orbitRadius && b.orbitAngle !== undefined) {
        ctx.save();
        const dir = (b.orbitSpeed ?? 1) >= 0 ? 1 : -1;
        const wakeCount = 9;
        for (let w = 1; w <= wakeCount; w++) {
          const ang = b.orbitAngle - dir * w * 0.12;
          const wx = b.orbitCenter.x + Math.cos(ang) * b.orbitRadius;
          const wy = b.orbitCenter.y + Math.sin(ang) * b.orbitRadius;
          const fade = 1 - w / (wakeCount + 1);
          drawSoftSmudge(ctx, wx, wy, 4.5 * fade + 1.5, "216, 180, 254", 0.14 * fade);
        }
        ctx.restore();
      }

      // === SPECIAL RENDERER A: PURE BLACK HOLE WITH ACTUAL GRAVITATIONAL BENDING VISUAL ===
      if (b.type === "black_hole") {
        ctx.save();
        const ergoR = b.ergosphereRadius ?? b.radius * 3.5;
        const spinDir = b.spinDirection ?? 1;
        const isWormhole = !!b.linkedBodyId;

        // A1. Subtle Gravitational Well & Spacetime Curvature Gradient (No loud orange disk)
        const lensOuter = isWormhole ? b.radius * 2.6 : ergoR;
        const wellGrad = ctx.createRadialGradient(b.pos.x, b.pos.y, b.radius * 0.9, b.pos.x, b.pos.y, lensOuter);
        wellGrad.addColorStop(0, "rgba(0, 0, 0, 1)");
        wellGrad.addColorStop(0.26, isWormhole ? "rgba(192, 132, 252, 0.16)" : "rgba(226, 232, 240, 0.08)");
        wellGrad.addColorStop(0.62, isWormhole ? "rgba(147, 51, 234, 0.06)" : "rgba(168, 85, 247, 0.04)");
        wellGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = wellGrad;
        ctx.beginPath();
        ctx.arc(b.pos.x, b.pos.y, lensOuter, 0, Math.PI * 2);
        ctx.fill();

        // A2. Curved Gravitational Light-Bending Smudge Arcs Wrapping Around the Horizon
        const arcCount = isWormhole ? 5 : 8;
        const baseSpin = timeMs * 0.00055 * spinDir;
        for (let i = 0; i < arcCount; i++) {
          const ringFrac = 0.12 + (i / arcCount) * 0.92;
          const arcR = b.radius * (1.12 + ringFrac * (isWormhole ? 0.85 : 1.32));
          const startAng = baseSpin * (1.7 - ringFrac * 0.6) + i * 1.37;
          const span = 0.55 + (i % 3) * 0.3;
          const alpha = (1 - ringFrac * 0.65) * (isWormhole ? 0.34 : 0.26);
          const steps = 10;
          for (let s = 0; s <= steps; s++) {
            const f = s / steps;
            const bell = Math.sin(f * Math.PI);
            const ang = startAng + f * span;
            const sx = b.pos.x + Math.cos(ang) * arcR;
            const sy = b.pos.y + Math.sin(ang) * arcR;
            const smudgeR = 3.0 + (1 - ringFrac) * 2.2;
            const rgb = isWormhole
              ? i % 2 === 0
                ? "192, 132, 252"
                : "255, 255, 255"
              : i % 3 === 0
              ? "226, 232, 240"
              : "192, 132, 252";
            drawSoftSmudge(ctx, sx, sy, smudgeR, rgb, alpha * bell);
          }
        }

        // A3. Subtle Warped Einstein Photon-Sphere Smudge Ring
        const photonRing = ctx.createRadialGradient(
          b.pos.x,
          b.pos.y,
          b.radius * 0.94,
          b.pos.x,
          b.pos.y,
          b.radius * 1.34
        );
        photonRing.addColorStop(0, "rgba(0, 0, 0, 0)");
        photonRing.addColorStop(
          0.38,
          isWormhole ? "rgba(233, 213, 255, 0.58)" : "rgba(255, 255, 255, 0.44)"
        );
        photonRing.addColorStop(
          0.7,
          isWormhole ? "rgba(168, 85, 247, 0.24)" : "rgba(192, 132, 252, 0.16)"
        );
        photonRing.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = photonRing;
        ctx.beginPath();
        ctx.arc(b.pos.x, b.pos.y, b.radius * 1.34, 0, Math.PI * 2);
        ctx.fill();

        // A4. Pure Pitch-Black Schwarzschild Event Horizon Core
        ctx.fillStyle = "#000000";
        ctx.beginPath();
        ctx.arc(b.pos.x, b.pos.y, b.radius, 0, Math.PI * 2);
        ctx.fill();

        // Minimalist Tag
        ctx.font = "bold 9px -apple-system, BlinkMacSystemFont, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillStyle = "rgba(255, 255, 255, 0.82)";
        ctx.fillText(b.name.toUpperCase(), b.pos.x, b.pos.y + b.radius + 10);
        ctx.font = "7px monospace";
        ctx.fillStyle = b.linkedBodyId
          ? "rgba(233, 213, 255, 0.78)"
          : "rgba(216, 180, 254, 0.7)";
        ctx.fillText(
          b.linkedBodyId
            ? `WORMHOLE IN [${b.pairLabel || "A"}]`
            : `SINGULARITY ${spinDir > 0 ? "CW" : "CCW"}`,
          b.pos.x,
          b.pos.y + b.radius + 21
        );
        ctx.restore();
        continue;
      }

      // === SPECIAL RENDERER B: WHITE HOLE (PHOTOREALISTIC RELATIVISTIC RADIANT SINGULARITY) ===
      if (b.type === "white_hole") {
        ctx.save();
        const repRadius = b.radius * 3.5;

        // Outer subtle spacetime outflow aura
        const whHalo = ctx.createRadialGradient(
          b.pos.x,
          b.pos.y,
          b.radius * 0.5,
          b.pos.x,
          b.pos.y,
          repRadius
        );
        whHalo.addColorStop(0, "rgba(255, 255, 255, 0.92)");
        whHalo.addColorStop(0.24, "rgba(243, 232, 255, 0.56)");
        whHalo.addColorStop(0.52, "rgba(192, 132, 252, 0.22)");
        whHalo.addColorStop(0.8, "rgba(107, 33, 168, 0.06)");
        whHalo.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = whHalo;
        ctx.beginPath();
        ctx.arc(b.pos.x, b.pos.y, repRadius, 0, Math.PI * 2);
        ctx.fill();

        // Volumetric expanding light shells (soft smudges, zero harsh strokes)
        const phase = (timeMs * 0.0011) % 1.0;
        for (let r = 0; r < 3; r++) {
          const curPhase = (phase + r * 0.33) % 1.0;
          const rad = b.radius * 1.05 + (repRadius - b.radius * 1.05) * curPhase;
          const band = Math.max(5, rad * 0.22);
          const alpha = (1.0 - curPhase) * 0.32;
          const shellG = ctx.createRadialGradient(
            b.pos.x,
            b.pos.y,
            Math.max(0, rad - band),
            b.pos.x,
            b.pos.y,
            rad + band
          );
          shellG.addColorStop(0, "rgba(192, 132, 252, 0)");
          shellG.addColorStop(0.5, `rgba(243, 232, 255, ${alpha})`);
          shellG.addColorStop(1, "rgba(192, 132, 252, 0)");
          ctx.fillStyle = shellG;
          ctx.beginPath();
          ctx.arc(b.pos.x, b.pos.y, rad + band, 0, Math.PI * 2);
          ctx.fill();
        }

        // Escaping relativistic photon motes drifting radially outward
        for (let m = 0; m < 6; m++) {
          const mPhase = (timeMs * 0.0009 + m / 6) % 1.0;
          const ang = m * (Math.PI / 3) + timeMs * 0.0003;
          const dist = b.radius * (1.1 + mPhase * 1.9);
          const fade = Math.sin(mPhase * Math.PI);
          drawSoftSmudge(
            ctx,
            b.pos.x + Math.cos(ang) * dist,
            b.pos.y + Math.sin(ang) * dist,
            3.6 * fade + 1.2,
            "255, 255, 255",
            0.55 * fade
          );
        }

        // Crisp pearlescent relativistic event-horizon sphere with subtle violet limb dispersion
        const coreGrad = ctx.createRadialGradient(
          b.pos.x,
          b.pos.y,
          0,
          b.pos.x,
          b.pos.y,
          b.radius * 1.06
        );
        coreGrad.addColorStop(0, "#ffffff");
        coreGrad.addColorStop(0.62, "#faf5ff");
        coreGrad.addColorStop(0.86, "#e9d5ff");
        coreGrad.addColorStop(0.96, "rgba(192, 132, 252, 0.85)");
        coreGrad.addColorStop(1, "rgba(168, 85, 247, 0)");
        ctx.fillStyle = coreGrad;
        ctx.beginPath();
        ctx.arc(b.pos.x, b.pos.y, b.radius * 1.06, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = "bold 9px -apple-system, BlinkMacSystemFont, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillStyle = "#f5f3ff";
        ctx.fillText(b.name.toUpperCase(), b.pos.x, b.pos.y + b.radius + 8);
        ctx.font = "7px monospace";
        ctx.fillStyle = "rgba(216, 180, 254, 0.8)";
        ctx.fillText(`WORMHOLE OUT [${b.pairLabel || "A"}]`, b.pos.x, b.pos.y + b.radius + 19);
        ctx.restore();
        continue;
      }

      // === SPECIAL RENDERER C: ION SLIPSTREAM BOOSTER (PURE VOLUMETRIC SMUDGE, NO DASHED RING/ARROW) ===
      if (b.type === "booster") {
        ctx.save();
        drawSoftSmudge(ctx, b.pos.x, b.pos.y, b.radius * 1.9, "168, 85, 247", 0.24);
        drawSoftSmudge(ctx, b.pos.x, b.pos.y, b.radius * 0.95, "255, 255, 255", 0.22);

        if (b.boostVelocity) {
          const mag = Math.hypot(b.boostVelocity.x, b.boostVelocity.y) || 1;
          const ux = b.boostVelocity.x / mag;
          const uy = b.boostVelocity.y / mag;
          for (let p = 0; p < 4; p++) {
            const phase = ((timeMs * 0.0018 + p * 0.25) % 1.0);
            const distAlong = (phase - 0.5) * b.radius * 1.5;
            const fade = Math.sin(phase * Math.PI);
            drawSoftSmudge(
              ctx,
              b.pos.x + ux * distAlong,
              b.pos.y + uy * distAlong,
              7.5 * fade + 2.5,
              "233, 213, 255",
              0.42 * fade
            );
          }
        }
        ctx.font = "7.5px monospace";
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(216, 180, 254, 0.82)";
        ctx.fillText("SLIPSTREAM", b.pos.x, b.pos.y + b.radius + 8);
        ctx.restore();
        continue;
      }

      // === SPECIAL FIELD D: PULSAR VOLUMETRIC RELATIVISTIC PLASMA PLUMES (NO RAYS/WEDGES) ===
      if (b.type === "pulsar" && b.beamAngle !== undefined && b.beamRange) {
        ctx.save();
        const halfW = b.beamHalfWidth ?? 0.19;
        for (let side = 0; side < 2; side++) {
          const ang = b.beamAngle + side * Math.PI;
          const ux = Math.cos(ang);
          const uy = Math.sin(ang);

          // 7 overlapping soft elliptical radial-gradient plasma smudges along pole axis
          const puffCount = 7;
          for (let i = 0; i < puffCount; i++) {
            const frac = (i + 0.6) / puffCount;
            const dist = b.radius * 0.9 + frac * (b.beamRange - b.radius * 0.9);
            const px = b.pos.x + ux * dist;
            const py = b.pos.y + uy * dist;
            const puffR = Math.max(8, dist * halfW * 1.35);
            const alpha = (1 - frac * 0.72) * 0.32;

            ctx.save();
            ctx.translate(px, py);
            ctx.rotate(ang);
            ctx.scale(1.65, 0.75);
            const pg = ctx.createRadialGradient(0, 0, 0, 0, 0, puffR);
            pg.addColorStop(0, i < 2 ? `rgba(255, 255, 255, ${alpha * 1.35})` : `rgba(233, 213, 255, ${alpha})`);
            pg.addColorStop(0.45, `rgba(168, 85, 247, ${alpha * 0.65})`);
            pg.addColorStop(1, "rgba(88, 28, 135, 0)");
            ctx.fillStyle = pg;
            ctx.beginPath();
            ctx.arc(0, 0, puffR, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }

        // Intense pulsar magnetic aura smudge (pure violet-white, zero cyan)
        const pGlow = ctx.createRadialGradient(
          b.pos.x,
          b.pos.y,
          b.radius * 0.35,
          b.pos.x,
          b.pos.y,
          b.radius * 3.1
        );
        pGlow.addColorStop(0, "rgba(255, 255, 255, 0.88)");
        pGlow.addColorStop(0.38, "rgba(192, 132, 252, 0.38)");
        pGlow.addColorStop(1, "rgba(147, 51, 234, 0)");
        ctx.fillStyle = pGlow;
        ctx.beginPath();
        ctx.arc(b.pos.x, b.pos.y, b.radius * 3.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // === SPECIAL FIELD E: RED GIANT CORONAL WIND SMUDGE ENVELOPE (ZERO LINE STREAKS/RING) ===
      if (b.type === "red_giant" && b.windRadius && b.windRadius > b.radius) {
        ctx.save();
        const windGrad = ctx.createRadialGradient(
          b.pos.x,
          b.pos.y,
          b.radius * 0.9,
          b.pos.x,
          b.pos.y,
          b.windRadius
        );
        windGrad.addColorStop(0, "rgba(239, 68, 68, 0.36)");
        windGrad.addColorStop(0.45, "rgba(249, 115, 22, 0.14)");
        windGrad.addColorStop(0.85, "rgba(249, 115, 22, 0.04)");
        windGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = windGrad;
        ctx.beginPath();
        ctx.arc(b.pos.x, b.pos.y, b.windRadius, 0, Math.PI * 2);
        ctx.fill();

        // 14 slowly expanding, softly feathered coronal plasma smudge puffs
        const puffCount = 14;
        for (let s = 0; s < puffCount; s++) {
          const ang = (s / puffCount) * Math.PI * 2 + timeMs * 0.00012;
          const phase = ((timeMs * 0.00045 + s * 0.21) % 1.0);
          const rPos = b.radius + 8 + phase * (b.windRadius - b.radius - 14);
          const puffR = 9 + phase * 18;
          const alpha = Math.sin(phase * Math.PI) * 0.22;
          drawSoftSmudge(
            ctx,
            b.pos.x + Math.cos(ang) * rPos,
            b.pos.y + Math.sin(ang) * rPos,
            puffR,
            "251, 146, 60",
            alpha
          );
        }
        ctx.restore();
      }

      // 2. Solar & Degenerate-Star Volumetric Corona (Stars / Suns / Red Giants / Neutron Stars)
      if (b.type === "sun" || b.type === "red_giant" || b.type === "neutron") {
        ctx.save();
        const coreGlare = ctx.createRadialGradient(
          b.pos.x,
          b.pos.y,
          b.radius * 0.72,
          b.pos.x,
          b.pos.y,
          b.radius * 1.58
        );
        coreGlare.addColorStop(0, "rgba(255, 255, 255, 0.78)");
        coreGlare.addColorStop(0.38, `rgba(${atmoCol.r}, ${atmoCol.g}, ${atmoCol.b}, 0.50)`);
        coreGlare.addColorStop(1, `rgba(${atmoCol.r}, ${atmoCol.g}, ${atmoCol.b}, 0)`);
        ctx.fillStyle = coreGlare;
        ctx.beginPath();
        ctx.arc(b.pos.x, b.pos.y, b.radius * 1.58, 0, Math.PI * 2);
        ctx.fill();

        const midCorona = ctx.createRadialGradient(
          b.pos.x,
          b.pos.y,
          b.radius * 0.88,
          b.pos.x,
          b.pos.y,
          b.radius * 2.75
        );
        midCorona.addColorStop(0, `rgba(${atmoCol.r}, ${atmoCol.g}, ${atmoCol.b}, 0.28)`);
        midCorona.addColorStop(0.5, `rgba(${atmoCol.r}, ${atmoCol.g}, ${atmoCol.b}, 0.11)`);
        midCorona.addColorStop(1, `rgba(${atmoCol.r}, ${atmoCol.g}, ${atmoCol.b}, 0)`);
        ctx.fillStyle = midCorona;
        ctx.beginPath();
        ctx.arc(b.pos.x, b.pos.y, b.radius * 2.75, 0, Math.PI * 2);
        ctx.fill();

        const breathe = 1.0 + 0.05 * Math.sin(timeMs * 0.0018);
        const outerCorona = ctx.createRadialGradient(
          b.pos.x,
          b.pos.y,
          b.radius * 1.15,
          b.pos.x,
          b.pos.y,
          b.radius * 3.8 * breathe
        );
        outerCorona.addColorStop(0, `rgba(${atmoCol.r}, ${atmoCol.g}, ${atmoCol.b}, 0.14)`);
        outerCorona.addColorStop(0.58, `rgba(${atmoCol.r}, ${atmoCol.g}, ${atmoCol.b}, 0.04)`);
        outerCorona.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = outerCorona;
        ctx.beginPath();
        ctx.arc(b.pos.x, b.pos.y, b.radius * 3.8 * breathe, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 3. Atmosphere / Ice Giant Cryo-Vortex Frost-Mist Smudge Plumes (ZERO arcs/arrows/blue!)
      if (b.atmosphereRadius && b.atmosphereRadius > b.radius) {
        ctx.save();
        const atmoGrad = ctx.createRadialGradient(
          b.pos.x,
          b.pos.y,
          b.radius * 0.95,
          b.pos.x,
          b.pos.y,
          b.atmosphereRadius
        );
        if (b.type === "ice_giant") {
          atmoGrad.addColorStop(0, "rgba(236, 232, 248, 0.30)");
          atmoGrad.addColorStop(0.5, "rgba(216, 180, 254, 0.13)");
          atmoGrad.addColorStop(1.0, "rgba(216, 180, 254, 0.0)");
        } else {
          atmoGrad.addColorStop(0, `rgba(${atmoCol.r}, ${atmoCol.g}, ${atmoCol.b}, 0.35)`);
          atmoGrad.addColorStop(0.35, `rgba(${atmoCol.r}, ${atmoCol.g}, ${atmoCol.b}, 0.16)`);
          atmoGrad.addColorStop(0.75, `rgba(${atmoCol.r}, ${atmoCol.g}, ${atmoCol.b}, 0.04)`);
          atmoGrad.addColorStop(1.0, `rgba(${atmoCol.r}, ${atmoCol.g}, ${atmoCol.b}, 0.0)`);
        }
        ctx.fillStyle = atmoGrad;
        ctx.beginPath();
        ctx.arc(b.pos.x, b.pos.y, b.atmosphereRadius, 0, Math.PI * 2);
        ctx.fill();

        // 6 curved orbital frost-mist smudge plumes (5 fading cloudlets each)
        if (b.type === "ice_giant" && b.swirlForce) {
          const dir = b.swirlDirection ?? 1;
          const baseSpin = timeMs * 0.0012 * dir;
          const plumeCount = 6;
          for (let p = 0; p < plumeCount; p++) {
            const headAng = baseSpin + (p / plumeCount) * Math.PI * 2;
            const ringR = b.radius + (b.atmosphereRadius - b.radius) * (0.42 + (p % 2) * 0.26);
            for (let seg = 0; seg < 5; seg++) {
              const ang = headAng - dir * seg * 0.13;
              const px = b.pos.x + Math.cos(ang) * ringR;
              const py = b.pos.y + Math.sin(ang) * ringR;
              const fade = 1 - seg * 0.19;
              const rgb = seg === 0 ? "255, 255, 255" : "228, 220, 248";
              drawSoftSmudge(ctx, px, py, (8.5 - seg * 1.1), rgb, 0.23 * fade);
            }
          }
        }
        ctx.restore();
      }

      // 4. Repulsion waves (Negative Sun - Volumetric Purple-Crimson Shock Smudges)
      if (b.type === "negative_sun" || b.mass < 0) {
        ctx.save();
        const repRadius = b.radius * 3.2;
        const phase = (timeMs * 0.0012) % 1.0;
        for (let r = 0; r < 3; r++) {
          const curPhase = (phase + r * 0.33) % 1.0;
          const rad = b.radius + (repRadius - b.radius) * curPhase;
          const waveThickness = Math.max(5, rad * 0.24);
          const alpha = (1.0 - curPhase) * 0.35;

          const waveGrad = ctx.createRadialGradient(
            b.pos.x,
            b.pos.y,
            Math.max(0, rad - waveThickness),
            b.pos.x,
            b.pos.y,
            rad + waveThickness
          );
          waveGrad.addColorStop(0, "rgba(217, 70, 239, 0)");
          waveGrad.addColorStop(0.5, `rgba(217, 70, 239, ${alpha})`);
          waveGrad.addColorStop(1, "rgba(217, 70, 239, 0)");
          ctx.fillStyle = waveGrad;
          ctx.beginPath();
          ctx.arc(b.pos.x, b.pos.y, rad + waveThickness, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 5. Space shadow lighting vector calculation
      let lx = -0.6;
      let ly = -0.4;
      const primaryStar = bodies.find((s) => s.type === "sun" || s.type === "red_giant");
      if (primaryStar && primaryStar.id !== b.id) {
        const dx = primaryStar.pos.x - b.pos.x;
        const dy = primaryStar.pos.y - b.pos.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > 0.001) {
          lx = dx / dist;
          ly = dy / dist;
        }
      }

      // 4b. Ringed Gas Giant: Back Half Cassini Multi-Band Ring + Planetary Umbra Shadow
      const hasRings =
        b.type === "gas_giant" && b.ringInnerRadius && b.ringOuterRadius;
      const ringTilt = b.ringTilt ?? -0.32;
      if (hasRings) {
        const innerR = b.ringInnerRadius!;
        const outerR = b.ringOuterRadius!;
        ctx.save();
        ctx.translate(b.pos.x, b.pos.y);
        ctx.rotate(ringTilt);
        ctx.beginPath();
        ctx.rect(-outerR * 1.25, -outerR * 1.25, outerR * 2.5, outerR * 1.25 + 0.5);
        ctx.clip();
        ctx.scale(1.0, 0.31);

        // Authentic Saturnian C-Ring / B-Ring / Cassini Division / A-Ring / F-Ring profile
        const rGrad = ctx.createRadialGradient(0, 0, innerR, 0, 0, outerR);
        rGrad.addColorStop(0.0, "rgba(210, 192, 174, 0)");
        rGrad.addColorStop(0.08, `rgba(${atmoCol.r}, ${atmoCol.g}, ${atmoCol.b}, 0.16)`); // Inner C-Ring crepe
        rGrad.addColorStop(0.24, "rgba(232, 214, 192, 0.44)"); // Dense dusty B-Ring
        rGrad.addColorStop(0.47, "rgba(244, 232, 216, 0.48)"); // Outer B-Ring peak
        rGrad.addColorStop(0.53, "rgba(8, 6, 12, 0.06)"); // Crisp Cassini Division gap
        rGrad.addColorStop(0.60, "rgba(218, 198, 178, 0.34)"); // A-Ring
        rGrad.addColorStop(0.84, `rgba(${atmoCol.r}, ${atmoCol.g}, ${atmoCol.b}, 0.22)`);
        rGrad.addColorStop(0.94, "rgba(226, 212, 198, 0.08)"); // Faint F-Ring feather
        rGrad.addColorStop(1.0, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = rGrad;
        ctx.beginPath();
        ctx.arc(0, 0, outerR, 0, Math.PI * 2);
        ctx.fill();

        // Realistic Planetary Umbra Shadow cast onto the back ring on the anti-solar side
        const cosT = Math.cos(-ringTilt);
        const sinT = Math.sin(-ringTilt);
        const localShadowX = -(lx * cosT - ly * sinT);
        const umbraShiftX = localShadowX >= 0 ? b.radius * 0.48 : -b.radius * 0.48;
        const umbraGrad = ctx.createRadialGradient(
          umbraShiftX,
          -b.radius * 0.72,
          b.radius * 0.12,
          umbraShiftX,
          -b.radius * 0.72,
          b.radius * 1.22
        );
        umbraGrad.addColorStop(0, "rgba(2, 1, 5, 0.86)");
        umbraGrad.addColorStop(0.58, "rgba(2, 1, 5, 0.56)");
        umbraGrad.addColorStop(1, "rgba(2, 1, 5, 0)");
        ctx.fillStyle = umbraGrad;
        ctx.beginPath();
        ctx.arc(umbraShiftX, -b.radius * 0.72, b.radius * 1.22, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }

      // 6. High-Fidelity Normalized 512x512 Astronomical Sprite Core
      // Every normalized planet PNG has baked upper-left lighting (-135 deg) & sub-pixel clean circular alpha!
      const selfLuminous = isSelfLuminousBody(b.type);
      const BAKED_LIGHT_ANGLE = (-3 * Math.PI) / 4; // -135 deg (upper-left)
      const targetLightAngle = Math.atan2(ly, lx);

      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";

      if (planetImg) {
        ctx.save();
        ctx.translate(b.pos.x, b.pos.y);

        // Orientation rule:
        // - Self-luminous stars/pulsars (360° lit) slowly rotate axially so their plasma photosphere feels alive.
        // - Ringed gas giants align their equatorial cloud bands parallel to their ring plane.
        // - All other planets align their baked sunlit hemisphere smoothly toward the scene's light vector (lx, ly)!
        let spriteRot = 0;
        if (selfLuminous) {
          spriteRot = timeMs * 0.000045 + (b.id.charCodeAt(0) || 0) * 0.7;
        } else if (hasRings) {
          spriteRot = ringTilt;
        } else {
          spriteRot = targetLightAngle - BAKED_LIGHT_ANGLE;
        }
        ctx.rotate(spriteRot);

        const bounds = getPlanetBounds(spritePath, planetImg);
        // Exact 1:1 normalized circle draw (no harsh clip aliasing, no 1.06x crop distortion!)
        const drawR = b.radius;
        ctx.drawImage(
          planetImg,
          bounds.sx,
          bounds.sy,
          bounds.sWidth,
          bounds.sHeight,
          -drawR,
          -drawR,
          drawR * 2,
          drawR * 2
        );
        ctx.restore();
      } else {
        const pGrad = ctx.createRadialGradient(
          b.pos.x + lx * b.radius * 0.4,
          b.pos.y + ly * b.radius * 0.4,
          b.radius * 0.1,
          b.pos.x,
          b.pos.y,
          b.radius
        );
        pGrad.addColorStop(0, "#ffffff");
        pGrad.addColorStop(0.5, atmoCol.hex);
        pGrad.addColorStop(1, "#090412");
        ctx.fillStyle = pGrad;
        ctx.beginPath();
        ctx.arc(b.pos.x, b.pos.y, b.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // 7. Subtle Physically Balanced Surface Lighting & Fresnel Rim (Preserves photographic texture!)
      if (!selfLuminous) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(b.pos.x, b.pos.y, b.radius * 0.995, 0, Math.PI * 2);
        ctx.clip();

        // Gentle terminator cohesion (stronger only for ring-locked gas giants whose baked light isn't rotated to star)
        const nightDepth = hasRings ? 0.46 : b.type === "negative_sun" ? 0.22 : 0.28;
        const lightX = b.pos.x + lx * b.radius * 0.56;
        const lightY = b.pos.y + ly * b.radius * 0.56;

        const sphereGrad = ctx.createRadialGradient(
          lightX,
          lightY,
          b.radius * 0.15,
          b.pos.x - lx * b.radius * 0.18,
          b.pos.y - ly * b.radius * 0.18,
          b.radius * 1.15
        );
        sphereGrad.addColorStop(0, "rgba(255, 255, 255, 0.08)");
        sphereGrad.addColorStop(0.52, "rgba(255, 255, 255, 0)");
        sphereGrad.addColorStop(0.84, `rgba(4, 2, 10, ${nightDepth * 0.65})`);
        sphereGrad.addColorStop(1.0, `rgba(0, 0, 0, ${nightDepth})`);
        ctx.fillStyle = sphereGrad;
        ctx.fill();

        // Delicate directional sunlit Fresnel atmospheric limb scatter
        const rimAlpha = b.type === "negative_sun" ? 0.34 : 0.18;
        const crescentGrad = ctx.createRadialGradient(
          b.pos.x - lx * b.radius * 0.24,
          b.pos.y - ly * b.radius * 0.24,
          b.radius * 0.74,
          b.pos.x + lx * b.radius * 0.12,
          b.pos.y + ly * b.radius * 0.12,
          b.radius * 1.01
        );
        crescentGrad.addColorStop(0, "rgba(255, 255, 255, 0)");
        crescentGrad.addColorStop(0.78, `rgba(${atmoCol.r}, ${atmoCol.g}, ${atmoCol.b}, ${rimAlpha})`);
        crescentGrad.addColorStop(1, `rgba(255, 255, 255, ${rimAlpha * 1.1})`);
        ctx.fillStyle = crescentGrad;
        ctx.fill();

        ctx.restore();
      } else if (b.type === "pulsar" && b.beamAngle !== undefined) {
        // Incandescent polar magnetic hot-spots right on the pulsar sphere where plasma plumes erupt
        for (let side = 0; side < 2; side++) {
          const ang = b.beamAngle + side * Math.PI;
          const hx = b.pos.x + Math.cos(ang) * (b.radius * 0.86);
          const hy = b.pos.y + Math.sin(ang) * (b.radius * 0.86);
          drawSoftSmudge(ctx, hx, hy, b.radius * 0.55, "255, 255, 255", 0.72);
          drawSoftSmudge(ctx, hx, hy, b.radius * 0.9, "216, 180, 254", 0.38);
        }
      }

      ctx.restore();

      // 7b. Ringed Gas Giant: Front Half Cassini Multi-Band Ring (Crisp foreground depth)
      if (hasRings) {
        const innerR = b.ringInnerRadius!;
        const outerR = b.ringOuterRadius!;
        ctx.save();
        ctx.translate(b.pos.x, b.pos.y);
        ctx.rotate(ringTilt);
        ctx.beginPath();
        ctx.rect(-outerR * 1.25, -0.5, outerR * 2.5, outerR * 1.25 + 0.5);
        ctx.clip();
        ctx.scale(1.0, 0.31);

        const rGrad = ctx.createRadialGradient(0, 0, innerR, 0, 0, outerR);
        rGrad.addColorStop(0.0, "rgba(210, 192, 174, 0)");
        rGrad.addColorStop(0.08, `rgba(${atmoCol.r}, ${atmoCol.g}, ${atmoCol.b}, 0.22)`);
        rGrad.addColorStop(0.24, "rgba(238, 222, 202, 0.58)");
        rGrad.addColorStop(0.47, "rgba(250, 240, 226, 0.66)");
        rGrad.addColorStop(0.53, "rgba(10, 6, 14, 0.08)"); // Crisp Cassini Division gap
        rGrad.addColorStop(0.60, "rgba(226, 208, 188, 0.48)");
        rGrad.addColorStop(0.84, `rgba(${atmoCol.r}, ${atmoCol.g}, ${atmoCol.b}, 0.32)`);
        rGrad.addColorStop(0.94, "rgba(232, 220, 206, 0.12)");
        rGrad.addColorStop(1.0, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = rGrad;
        ctx.beginPath();
        ctx.arc(0, 0, outerR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 8. Soft Volumetric Limb Scatter adapted to authentic body hue
      ctx.save();
      const limbAlpha = selfLuminous ? 0.34 : b.type === "negative_sun" ? 0.30 : 0.16;
      const limbGrad = ctx.createRadialGradient(
        b.pos.x,
        b.pos.y,
        b.radius * 0.88,
        b.pos.x,
        b.pos.y,
        b.radius * (selfLuminous ? 1.22 : 1.12)
      );
      limbGrad.addColorStop(0, `rgba(${atmoCol.r}, ${atmoCol.g}, ${atmoCol.b}, 0)`);
      limbGrad.addColorStop(0.55, `rgba(${atmoCol.r}, ${atmoCol.g}, ${atmoCol.b}, ${limbAlpha})`);
      limbGrad.addColorStop(1.0, `rgba(${atmoCol.r}, ${atmoCol.g}, ${atmoCol.b}, 0)`);
      ctx.fillStyle = limbGrad;
      ctx.beginPath();
      ctx.arc(b.pos.x, b.pos.y, b.radius * (selfLuminous ? 1.22 : 1.12), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Label & Real-Space Role Tag (Minimalist white & purple typography)
      ctx.save();
      ctx.font = "9px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = "rgba(255, 255, 255, 0.68)";
      ctx.fillText(b.name.toUpperCase(), b.pos.x, b.pos.y + b.radius + 6);

      const subTag =
        b.type === "pulsar"
          ? "PULSAR PLUME"
          : b.type === "ice_giant"
          ? `VORTEX ${(b.swirlDirection ?? 1) > 0 ? "CW" : "CCW"}`
          : b.type === "red_giant"
          ? "SOLAR WIND"
          : b.type === "gas_giant"
          ? "AEROBRAKE"
          : b.type === "negative_sun"
          ? "REPULSOR"
          : null;
      if (subTag) {
        ctx.font = "7px monospace";
        ctx.fillStyle =
          b.type === "red_giant"
            ? "rgba(251, 146, 60, 0.78)"
            : b.type === "negative_sun"
            ? "rgba(217, 70, 239, 0.82)"
            : "rgba(216, 180, 254, 0.78)";
        ctx.fillText(subTag, b.pos.x, b.pos.y + b.radius + 17);
      }
      ctx.restore();
    }
  };

  // --- SECTOR CONTAINMENT PERIMETER (CRISP PLAYER-TINTED FRAME, NEON GLOW ON OOB) ---
  const renderSectorBounds = (
    ctx: CanvasRenderingContext2D,
    bounds: { minX: number; maxX: number; minY: number; maxY: number },
    oobTimer: number,
    maxOobTime: number,
    timeMs: number,
    themeColor: string = "#ffffff"
  ) => {
    const w = bounds.maxX - bounds.minX;
    const h = bounds.maxY - bounds.minY;
    const isOob = oobTimer > 0;
    const isWhite = themeColor === "#ffffff";
    const remaining = Math.max(0, maxOobTime - oobTimer);
    const urgency = isOob ? Math.min(1, oobTimer / Math.max(0.1, maxOobTime)) : 0;
    const pulse = isOob ? 0.65 + 0.35 * Math.sin(timeMs * (0.014 + urgency * 0.014)) : 1;

    ctx.save();

    if (isOob) {
      // Razor-thin electric neon purple/magenta outer halo + pure white filament core
      const neonColor = remaining <= 1.0 ? "#d946ef" : "#a855f7";
      ctx.strokeStyle =
        remaining <= 1.0
          ? `rgba(232, 121, 249, ${0.75 + 0.25 * pulse})`
          : `rgba(192, 132, 252, ${0.75 + 0.25 * pulse})`;
      ctx.lineWidth = 1.6;
      ctx.shadowColor = neonColor;
      ctx.shadowBlur = 18;
      ctx.strokeRect(bounds.minX + 1, bounds.minY + 1, w - 2, h - 2);

      // Crisp incandescent white inner filament
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.85 + 0.15 * pulse})`;
      ctx.lineWidth = 0.85;
      ctx.shadowColor = neonColor;
      ctx.shadowBlur = 6;
      ctx.strokeRect(bounds.minX + 1, bounds.minY + 1, w - 2, h - 2);
      ctx.shadowBlur = 0;
    } else {
      // Subtle player-tinted containment perimeter so left & right arenas stay clearly framed
      ctx.strokeStyle = isWhite
        ? "rgba(255, 255, 255, 0.13)"
        : "rgba(192, 132, 252, 0.18)";
      ctx.lineWidth = 0.9;
      ctx.strokeRect(bounds.minX + 1, bounds.minY + 1, w - 2, h - 2);

      const tick = 12;
      ctx.strokeStyle = isWhite
        ? "rgba(255, 255, 255, 0.38)"
        : "rgba(192, 132, 252, 0.48)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(bounds.minX + 2, bounds.minY + tick);
      ctx.lineTo(bounds.minX + 2, bounds.minY + 2);
      ctx.lineTo(bounds.minX + tick, bounds.minY + 2);
      ctx.moveTo(bounds.maxX - tick, bounds.minY + 2);
      ctx.lineTo(bounds.maxX - 2, bounds.minY + 2);
      ctx.lineTo(bounds.maxX - 2, bounds.minY + tick);
      ctx.moveTo(bounds.minX + 2, bounds.maxY - tick);
      ctx.lineTo(bounds.minX + 2, bounds.maxY - 2);
      ctx.lineTo(bounds.minX + tick, bounds.maxY - 2);
      ctx.moveTo(bounds.maxX - tick, bounds.maxY - 2);
      ctx.lineTo(bounds.maxX - 2, bounds.maxY - 2);
      ctx.lineTo(bounds.maxX - 2, bounds.maxY - tick);
      ctx.stroke();
    }

    ctx.restore();
  };

  // --- OUT-OF-BOUNDS TIMING ONLY (NO MODAL CARD, NO TEXT, NO ARROWS) ---
  const renderOutOfBoundsWarning = (
    ctx: CanvasRenderingContext2D,
    comet: CometEntity,
    bounds: { minX: number; maxX: number; minY: number; maxY: number },
    timeMs: number
  ) => {
    if (comet.state !== "flying" || comet.outOfBoundsTimer <= 0) return;

    const remaining = Math.max(0, comet.maxOutOfBoundsTime - comet.outOfBoundsTimer);
    const pulse = 0.75 + 0.25 * Math.sin(timeMs * 0.018);

    ctx.save();

    // Soft neon glow smudge hotspot along the perimeter edge nearest the off-screen comet
    const clampedX = Math.max(bounds.minX + 4, Math.min(bounds.maxX - 4, comet.pos.x));
    const clampedY = Math.max(bounds.minY + 4, Math.min(bounds.maxY - 4, comet.pos.y));
    const hotspotRgb = remaining <= 1.0 ? "217, 70, 239" : "192, 132, 252";
    drawSoftSmudge(ctx, clampedX, clampedY, 18, hotspotRgb, 0.55 * pulse);
    drawSoftSmudge(ctx, clampedX, clampedY, 6, "255, 255, 255", 0.75 * pulse);

    // Pure floating neon-glowing countdown timing ONLY
    const cx = (bounds.minX + bounds.maxX) * 0.5;
    const cy = bounds.minY + 92;
    ctx.font = "600 30px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = remaining <= 1.0 ? "#d946ef" : "#a855f7";
    ctx.shadowBlur = 20;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(`${remaining.toFixed(1)}s`, cx, cy);
    ctx.shadowBlur = 0;

    ctx.restore();
  };

  // --- FUEL NEBULA POCKETS (LUMINOUS VOLUMETRIC SMUDGES, ZERO HEXAGONS/EMOJIS) ---
  const renderFuelCheckpointsList = (
    ctx: CanvasRenderingContext2D,
    checkpoints: FuelCheckpoint[],
    timeMs: number
  ) => {
    for (const cp of checkpoints) {
      ctx.save();
      ctx.translate(cp.pos.x, cp.pos.y);

      if (cp.collected) {
        drawSoftSmudge(ctx, 0, 0, cp.radius * 0.85, "192, 132, 252", 0.14);
        ctx.font = "7.5px monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillStyle = "rgba(216, 180, 254, 0.35)";
        ctx.fillText("DEPLETED", 0, cp.radius + 4);
        ctx.restore();
        continue;
      }

      const pulse = 1.0 + 0.08 * Math.sin(timeMs * 0.0055);
      const r = cp.radius * pulse;

      // Layered pearl-white & electric-purple volumetric propellant cloud
      drawSoftSmudge(ctx, 0, 0, r * 1.9, "168, 85, 247", 0.34);
      drawSoftSmudge(ctx, 0, 0, r * 1.05, "233, 213, 255", 0.42);
      drawSoftSmudge(ctx, 0, 0, r * 0.42, "255, 255, 255", 0.82);

      // 3 tiny orbiting luminous plasma motes
      for (let m = 0; m < 3; m++) {
        const ang = timeMs * 0.0022 + (m * Math.PI * 2) / 3;
        const mx = Math.cos(ang) * r * 0.72;
        const my = Math.sin(ang) * r * 0.72;
        drawSoftSmudge(ctx, mx, my, 4.5, "255, 255, 255", 0.55);
      }

      ctx.font = "bold 7.5px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = "#e9d5ff";
      ctx.fillText(`+${cp.fuelAmount} FUEL`, 0, r + 5);

      ctx.restore();
    }
  };

  // --- FLOATING AEROSPACE NOTICES ---
  const renderFloatingNotices = (
    ctx: CanvasRenderingContext2D,
    notices: FloatingNotice[]
  ) => {
    for (const n of notices) {
      const alpha = Math.max(0, Math.min(1, n.life / n.maxLife));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = "bold 10px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(0, 0, 0, 0.78)";
      ctx.fillText(n.text, n.x + 1, n.y + 1);
      ctx.fillStyle = n.color;
      ctx.fillText(n.text, n.x, n.y);
      ctx.restore();
    }
  };

  // --- SEQUENTIAL CHECKPOINTS (CLEAN LOCATION MARKER ONLY — NO CIRCLES OR EXTRAS OVER IT) ---
  const drawLocationMarkerPin = (
    ctx: CanvasRenderingContext2D,
    tipX: number,
    tipY: number,
    pinScale: number,
    fillColor: string,
    holeColor: string,
    labelText: string,
    alpha: number
  ) => {
    const headR = 9.5 * pinScale;
    const pinHeight = 24 * pinScale;
    const headY = tipY - pinHeight + headR;
    const angle = Math.PI * 0.22;
    const rightX = tipX + Math.cos(angle) * headR;
    const leftX = tipX - Math.cos(angle) * headR;
    const sideY = headY + Math.sin(angle) * headR;

    ctx.save();
    ctx.globalAlpha = alpha;

    ctx.fillStyle = fillColor;
    ctx.strokeStyle = "#000000";
    ctx.lineWidth = 1.6;
    ctx.lineJoin = "round";

    ctx.beginPath();
    ctx.arc(tipX, headY, headR, Math.PI - angle, angle, false);
    ctx.quadraticCurveTo(rightX - headR * 0.12, tipY - pinHeight * 0.22, tipX, tipY);
    ctx.quadraticCurveTo(leftX + headR * 0.12, tipY - pinHeight * 0.22, leftX, sideY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = holeColor;
    ctx.beginPath();
    ctx.arc(tipX, headY, headR * 0.42, 0, Math.PI * 2);
    ctx.fill();

    if (labelText) {
      ctx.font = "bold 9px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = "rgba(0, 0, 0, 0.85)";
      ctx.fillText(labelText, tipX + 1, tipY + 6);
      ctx.fillStyle = fillColor;
      ctx.fillText(labelText, tipX, tipY + 5);
    }

    ctx.restore();
  };

  const renderCheckpointsList = (
    ctx: CanvasRenderingContext2D,
    checkpoints: GoalEntity[],
    themeColor: string,
    timeMs: number
  ) => {
    const activeCp = checkpoints.find((c) => !c.completed);
    const isWhiteTheme = themeColor === "#ffffff";

    for (const cp of checkpoints) {
      const isDone = cp.completed;
      const isActive = cp === activeCp;
      const isFinal = !!cp.isFinal;

      if (isDone) {
        drawLocationMarkerPin(
          ctx,
          cp.pos.x,
          cp.pos.y,
          0.78,
          isWhiteTheme ? "#e2e8f0" : "#c084fc",
          "#000000",
          "CLEARED",
          0.32
        );
      } else if (isActive) {
        const bob = Math.sin(timeMs * 0.005) * 2.5;
        const activeCol = isWhiteTheme ? "#ffffff" : "#c084fc";
        drawLocationMarkerPin(
          ctx,
          cp.pos.x,
          cp.pos.y + bob,
          isFinal ? 1.15 : 1.05,
          activeCol,
          "#000000",
          cp.name || (isFinal ? "OMEGA BEACON" : "GATEWAY"),
          1.0
        );
      } else {
        const queuedCol = isWhiteTheme ? "#cbd5e1" : "#c084fc";
        drawLocationMarkerPin(
          ctx,
          cp.pos.x,
          cp.pos.y,
          0.88,
          queuedCol,
          "#000000",
          cp.name || (isFinal ? "OMEGA BEACON" : "GATE"),
          0.55
        );
      }
    }
  };

  // --- LUMINOUS STARDUST BEAD TRAJECTORY (NO DASHED LINES, NO RAINBOW COLORS) ---
  const renderPlayerTrajectory = (
    ctx: CanvasRenderingContext2D,
    comet: CometEntity,
    bodies: CelestialBody[],
    bounds: { minX: number; maxX: number; minY: number; maxY: number },
    G: number,
    action: any,
    coreColor: string,
    timeMs: number,
    checkpoints: GoalEntity[] = [],
    playerIndex: 1 | 2 = 1
  ) => {
    let trajResult: TrajectoryResult | null = null;
    if (comet.state === "aiming" && action.aimPower > 0.05) {
      const launchSpeed = action.aimPower * 420 + 80;
      const initialVel = {
        x: action.aimVector.x * launchSpeed,
        y: action.aimVector.y * launchSpeed,
      };
      trajResult = predictTrajectory(
        comet.pos,
        initialVel,
        bodies,
        bounds,
        G,
        250,
        0.025,
        comet.radius
      );

      // Hall-Effect Magnetic Gate-Lock Feedback: feel crisp detents when gravity arc locks onto Alpha -> Bravo -> Omega!
      if (trajResult && checkpoints.length > 0 && !isPaused) {
        let aligned = 0;
        for (const pt of trajResult.points) {
          if (aligned >= checkpoints.length) break;
          const cp = checkpoints[aligned];
          if (Math.hypot(pt.x - cp.pos.x, pt.y - cp.pos.y) <= cp.radius + comet.radius) {
            aligned++;
          }
        }
        const ref = playerIndex === 1 ? p1LastAlignedGatesRef : p2LastAlignedGatesRef;
        if (aligned > ref.current) {
          haptics.playTrajectoryGateLock(
            playerIndex,
            inputManagerRef.current?.getGamepadForPlayer(playerIndex),
            aligned
          );
        }
        ref.current = aligned;
      }
    } else if (comet.state === "flying") {
      trajResult = predictTrajectory(
        comet.pos,
        comet.vel,
        bodies,
        bounds,
        G,
        220,
        0.025,
        comet.radius
      );
    }

    if (trajResult && trajResult.points.length > 1) {
      ctx.save();
      const pts = trajResult.points;
      const baseRgb = coreColor === "#ffffff" ? "255, 255, 255" : "192, 132, 252";
      const spacing = 11.5;
      let accumDist = 0;
      let nextBeadDist = 6;

      for (let i = 1; i < pts.length; i++) {
        const prev = pts[i - 1];
        const cur = pts[i];
        if (cur.isPortalBreak) {
          nextBeadDist = accumDist + 4;
          continue;
        }
        const seg = Math.hypot(cur.x - prev.x, cur.y - prev.y);
        accumDist += seg;

        if (accumDist >= nextBeadDist || i === pts.length - 1) {
          nextBeadDist = accumDist + spacing;
          const fade = Math.max(0.18, 1 - i / (pts.length * 1.1));
          const wave = 0.6 + 0.4 * Math.sin(accumDist * 0.08 - timeMs * 0.008);

          let rgb = baseRgb;
          let glowR = 4.2;
          if (cur.isOutOfBounds || cur.isCollision) {
            rgb = "217, 70, 239";
            glowR = 5.2;
          } else if (cur.isInAtmosphere || (cur.fieldType && cur.fieldType !== "none")) {
            rgb = "233, 213, 255";
            glowR = 5.0;
          }

          drawSoftSmudge(ctx, cur.x, cur.y, glowR, rgb, 0.28 * fade * wave);
          ctx.fillStyle = `rgba(${rgb}, ${0.85 * fade * wave})`;
          ctx.beginPath();
          ctx.arc(cur.x, cur.y, 1.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Soft Portal Entry & Exit Halo Smudges (ZERO connecting jump line)
      if (trajResult.portalJumps && trajResult.portalJumps.length > 0) {
        for (const jump of trajResult.portalJumps) {
          drawSoftSmudge(ctx, jump.from.x, jump.from.y, 9, "245, 158, 11", 0.45);
          drawSoftSmudge(ctx, jump.from.x, jump.from.y, 3, "255, 255, 255", 0.75);
          drawSoftSmudge(ctx, jump.to.x, jump.to.y, 10, "233, 213, 255", 0.5);
          drawSoftSmudge(ctx, jump.to.x, jump.to.y, 3, "255, 255, 255", 0.85);
        }
      }

      // Predicted Impact Bloom Smudge (ZERO clunky crosshair lines)
      if (trajResult.willCollide) {
        const lastP = pts[pts.length - 1];
        const pulse = 0.75 + 0.25 * Math.sin(timeMs * 0.015);
        drawSoftSmudge(ctx, lastP.x, lastP.y, 11, "217, 70, 239", 0.5 * pulse);
        drawSoftSmudge(ctx, lastP.x, lastP.y, 3.5, "255, 255, 255", 0.85 * pulse);
      }

      ctx.restore();
    }
  };

  // --- BOUNDED LAUNCH ZONE (VOLUMETRIC MIST PAD & WHISPER-THIN CORNER TICKS) ---
  const renderLaunchZone = (
    ctx: CanvasRenderingContext2D,
    zone: { minX: number; maxX: number; minY: number; maxY: number },
    isAiming: boolean,
    isConfirmed: boolean,
    timeMs: number,
    isRoundLocked: boolean = false
  ) => {
    const w = zone.maxX - zone.minX;
    const h = zone.maxY - zone.minY;
    const cx = zone.minX + w / 2;
    const cy = zone.minY + h / 2;

    ctx.save();

    // Soft obsidian-violet mist pad smudge
    const padG = ctx.createRadialGradient(cx, cy, 4, cx, cy, Math.max(w, h) * 0.62);
    padG.addColorStop(
      0,
      isConfirmed ? "rgba(192, 132, 252, 0.14)" : "rgba(168, 85, 247, 0.08)"
    );
    padG.addColorStop(0.65, "rgba(88, 28, 135, 0.04)");
    padG.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = padG;
    ctx.fillRect(zone.minX, zone.minY, w, h);

    // 4 whisper-thin corner hairlines (zero dashed perimeter box)
    const bracketLen = 7;
    ctx.strokeStyle = isConfirmed
      ? "rgba(255, 255, 255, 0.75)"
      : "rgba(255, 255, 255, 0.38)";
    ctx.lineWidth = 0.9;

    ctx.beginPath();
    ctx.moveTo(zone.minX, zone.minY + bracketLen);
    ctx.lineTo(zone.minX, zone.minY);
    ctx.lineTo(zone.minX + bracketLen, zone.minY);

    ctx.moveTo(zone.maxX - bracketLen, zone.minY);
    ctx.lineTo(zone.maxX, zone.minY);
    ctx.lineTo(zone.maxX, zone.minY + bracketLen);

    ctx.moveTo(zone.minX, zone.maxY - bracketLen);
    ctx.lineTo(zone.minX, zone.maxY);
    ctx.lineTo(zone.minX + bracketLen, zone.maxY);

    ctx.moveTo(zone.maxX - bracketLen, zone.maxY);
    ctx.lineTo(zone.maxX, zone.maxY);
    ctx.lineTo(zone.maxX, zone.maxY - bracketLen);
    ctx.stroke();

    ctx.font = "7px monospace";
    ctx.fillStyle = isRoundLocked
      ? "rgba(192, 132, 252, 0.72)"
      : isConfirmed
      ? "rgba(233, 213, 255, 0.78)"
      : "rgba(255, 255, 255, 0.42)";
    ctx.textAlign = "center";
    ctx.fillText(
      isRoundLocked ? "COMET LOCKED" : isConfirmed ? "LAUNCH · LOCKED" : "LAUNCH",
      cx,
      zone.minY - 5
    );

    ctx.restore();
  };

  // --- AIM PLUME SMUDGE & SLEEK OPTICAL THROTTLE ARC (NO STICK-AND-CHEVRON LINE) ---
  const renderAimVector = (
    ctx: CanvasRenderingContext2D,
    comet: CometEntity,
    action: any,
    color: string,
    timeMs: number
  ) => {
    if (comet.state === "aiming") {
      ctx.save();
      const isWhite = color === "#ffffff";
      const themeRgb = isWhite ? "255, 255, 255" : "192, 132, 252";
      const isLocked = !!action.positionConfirmed;

      // Subtle soft positioning aura around comet (replaces rigid square brackets)
      const auraAlpha = isLocked ? 0.42 : 0.2 + 0.12 * Math.sin(timeMs * 0.007);
      drawSoftSmudge(ctx, comet.pos.x, comet.pos.y, 16, themeRgb, auraAlpha);

      ctx.font = "7.5px monospace";
      ctx.fillStyle = isLocked ? "rgba(255, 255, 255, 0.88)" : "rgba(255, 255, 255, 0.48)";
      ctx.textAlign = "center";
      ctx.fillText(
        isLocked ? "LOCKED" : "[A] LOCK",
        comet.pos.x,
        comet.pos.y + 26
      );

      // Sleek ultra-thin optical throttle arc
      const spd =
        typeof action.speedPercent === "number"
          ? action.speedPercent
          : Math.round((action.aimPower || 0.65) * 100);
      const arcR = 17;

      ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(comet.pos.x, comet.pos.y, arcR, -Math.PI * 0.75, Math.PI * 0.75);
      ctx.stroke();

      const throttleAngle = -Math.PI * 0.75 + (spd / 100) * (Math.PI * 1.5);
      ctx.strokeStyle = isWhite ? "rgba(255, 255, 255, 0.9)" : "rgba(192, 132, 252, 0.95)";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(comet.pos.x, comet.pos.y, arcR, -Math.PI * 0.75, throttleAngle);
      ctx.stroke();

      ctx.font = "7.5px monospace";
      ctx.fillStyle = isWhite ? "rgba(255, 255, 255, 0.85)" : "rgba(233, 213, 255, 0.9)";
      ctx.textAlign = "center";
      ctx.fillText(`${spd}%`, comet.pos.x, comet.pos.y - 21);

      // Soft feathered directional launch plume smudge
      if (action.aimPower > 0.05) {
        const aimLen = action.aimPower * 95;
        const puffs = 6;
        for (let p = 1; p <= puffs; p++) {
          const frac = p / puffs;
          const px = comet.pos.x + action.aimVector.x * aimLen * frac;
          const py = comet.pos.y + action.aimVector.y * aimLen * frac;
          const fade = 1 - frac * 0.68;
          drawSoftSmudge(ctx, px, py, 6.5 * fade + 2.0, themeRgb, 0.34 * fade);
        }
        const ex = comet.pos.x + action.aimVector.x * aimLen;
        const ey = comet.pos.y + action.aimVector.y * aimLen;
        drawSoftSmudge(ctx, ex, ey, 5.5, themeRgb, 0.55);
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(ex, ey, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  };

  // --- VOLUMETRIC DUST TAIL SMUDGE PUFFS (NO JAGGED STROKED SEGMENTS) ---
  const renderCometTail = (ctx: CanvasRenderingContext2D, comet: CometEntity, themeColor: string) => {
    if (comet.trail.length > 1) {
      ctx.save();
      const rgb = themeColor === "#ffffff" ? "255, 255, 255" : "192, 132, 252";
      for (let i = 0; i < comet.trail.length; i += 2) {
        const t = comet.trail[i];
        if (t.isBreak) continue;
        const progress = 1 - i / comet.trail.length;
        const puffR = Math.max(1.5, t.size * 1.45 * progress);
        drawSoftSmudge(ctx, t.x, t.y, puffR, rgb, t.alpha * 0.32 * progress);
      }
      ctx.restore();
    }
  };

  const renderSparksList = (ctx: CanvasRenderingContext2D, sparks: any[]) => {
    for (const s of sparks) {
      const alpha = s.life / s.maxLife;
      ctx.fillStyle = s.color;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1.0;
    }
  };

  // --- DUAL-TAIL & NUCLEUS RENDERING (VOLUMETRIC ION MIST SMUDGE, HULL BOW-SHOCK & COMA) ---
  const renderWhitishGreyComet = (
    ctx: CanvasRenderingContext2D,
    comet: CometEntity,
    bodies: CelestialBody[],
    timeMs: number,
    themeColor: string,
    action?: any,
    hullStress?: HullStressTelemetry
  ) => {
    ctx.save();

    // 0a. Hull-Stress Bow-Shock / Tidal Heating Volumetric Smudge (Aerobrake, Ergosphere, Solar Wind, Pulsar, Repulsor)
    if (comet.state === "flying" && hullStress && hullStress.total > 0.14) {
      const spd = Math.hypot(comet.vel.x, comet.vel.y);
      if (spd > 8) {
        const fx = comet.vel.x / spd;
        const fy = comet.vel.y / spd;
        const heading = Math.atan2(fy, fx);
        const intensity = Math.min(1, hullStress.total);
        const flutter = 0.86 + 0.14 * Math.sin(timeMs * 0.045);

        // Soft volumetric plasma bow-shock smudge hugging the comet's leading edge
        ctx.save();
        ctx.translate(
          comet.pos.x + fx * (comet.radius * 0.72),
          comet.pos.y + fy * (comet.radius * 0.72)
        );
        ctx.rotate(heading);
        ctx.scale(0.55, 1.35);
        const shockR = comet.radius * (1.85 + intensity * 1.15);
        const shockG = ctx.createRadialGradient(0, 0, comet.radius * 0.2, 0, 0, shockR);
        const isThermal = hullStress.aerobrake > 0.2 || hullStress.buffet > 0.35;
        const outerRgb = isThermal ? "245, 158, 11" : "192, 132, 252";
        shockG.addColorStop(0, `rgba(255, 255, 255, ${0.58 * intensity * flutter})`);
        shockG.addColorStop(0.45, `rgba(${outerRgb}, ${0.42 * intensity * flutter})`);
        shockG.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = shockG;
        ctx.beginPath();
        ctx.arc(0, 0, shockR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 0b. Volumetric Speed-Shift Plume Smudge when LT + Right Stick boosts or brakes mid-flight
    if (
      comet.state === "flying" &&
      comet.fuel > 0 &&
      action?.speedShiftActive &&
      Math.abs(action.speedThrottle ?? 0) > 0.05
    ) {
      const spd = Math.hypot(comet.vel.x, comet.vel.y);
      if (spd > 5) {
        const fx = comet.vel.x / spd;
        const fy = comet.vel.y / spd;
        const throttle = action.speedThrottle as number;
        const mag = Math.abs(throttle);
        const dir = throttle > 0 ? -1 : 1; // Boost exhaust fires behind (-fwd); brake plume fires ahead (+fwd)
        const plumeLen = (14 + mag * 22);
        const plumeAng = Math.atan2(fy * dir, fx * dir);

        ctx.save();
        ctx.translate(
          comet.pos.x + fx * dir * (comet.radius + plumeLen * 0.42),
          comet.pos.y + fy * dir * (comet.radius + plumeLen * 0.42)
        );
        ctx.rotate(plumeAng);
        ctx.scale(1.0, throttle > 0 ? 0.34 : 0.48);
        const plumeG = ctx.createRadialGradient(0, 0, 0, 0, 0, plumeLen * 0.65);
        if (throttle > 0) {
          plumeG.addColorStop(0, `rgba(255, 255, 255, ${0.78 * mag})`);
          plumeG.addColorStop(0.45, `rgba(192, 132, 252, ${0.52 * mag})`);
          plumeG.addColorStop(1, "rgba(168, 85, 247, 0)");
        } else {
          plumeG.addColorStop(0, `rgba(243, 232, 255, ${0.72 * mag})`);
          plumeG.addColorStop(0.5, `rgba(168, 85, 247, ${0.42 * mag})`);
          plumeG.addColorStop(1, "rgba(88, 28, 135, 0)");
        }
        ctx.fillStyle = plumeG;
        ctx.beginPath();
        ctx.arc(0, 0, plumeLen * 0.65, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Find nearest star for solar radiation pressure (Ion Plume)
    let clx = -0.55;
    let cly = -0.45;
    let starDist = 9999;
    const star = bodies.find((b) => b.type === "sun" || b.type === "red_giant");
    if (star) {
      const cdx = star.pos.x - comet.pos.x;
      const cdy = star.pos.y - comet.pos.y;
      starDist = Math.sqrt(cdx * cdx + cdy * cdy);
      if (starDist > 0.001) {
        clx = cdx / starDist;
        cly = cdy / starDist;
      }
    }

    // 1. Soft Anti-Solar Ion Mist Smudge (Zero stroke lines)
    if (comet.state === "flying" && starDist < 450) {
      ctx.save();
      const ionLen = Math.max(24, 72 * (1 - starDist / 450));
      const antiSunX = -clx;
      const antiSunY = -cly;
      const ionAng = Math.atan2(antiSunY, antiSunX);
      const rgb = themeColor === "#ffffff" ? "248, 250, 252" : "192, 132, 252";

      ctx.translate(comet.pos.x + antiSunX * ionLen * 0.45, comet.pos.y + antiSunY * ionLen * 0.45);
      ctx.rotate(ionAng);
      ctx.scale(1.0, 0.16);
      const ionG = ctx.createRadialGradient(0, 0, 0, 0, 0, ionLen * 0.58);
      ionG.addColorStop(0, `rgba(${rgb}, 0.48)`);
      ionG.addColorStop(0.5, `rgba(${rgb}, 0.18)`);
      ionG.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = ionG;
      ctx.beginPath();
      ctx.arc(0, 0, ionLen * 0.58, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2. Coma Halos (Soft Volumetric Radial Smudge)
    const comaRadius = comet.radius * 2.6;
    const comaGrad = ctx.createRadialGradient(
      comet.pos.x,
      comet.pos.y,
      comet.radius * 0.25,
      comet.pos.x,
      comet.pos.y,
      comaRadius
    );
    comaGrad.addColorStop(0, "rgba(255, 255, 255, 0.72)");
    comaGrad.addColorStop(
      0.38,
      themeColor === "#ffffff" ? "rgba(236, 234, 248, 0.26)" : "rgba(192, 132, 252, 0.30)"
    );
    comaGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = comaGrad;
    ctx.beginPath();
    ctx.arc(comet.pos.x, comet.pos.y, comaRadius, 0, Math.PI * 2);
    ctx.fill();

    // 3. 3D Nucleus Core
    const chx = comet.pos.x + clx * comet.radius * 0.35;
    const chy = comet.pos.y + cly * comet.radius * 0.35;

    const sphereGrad = ctx.createRadialGradient(
      chx,
      chy,
      comet.radius * 0.05,
      comet.pos.x,
      comet.pos.y,
      comet.radius
    );
    sphereGrad.addColorStop(0, "#ffffff");
    sphereGrad.addColorStop(0.28, "#f4f4f5");
    sphereGrad.addColorStop(0.58, "#d4d4d8");
    sphereGrad.addColorStop(0.86, "#52525b");
    sphereGrad.addColorStop(1.0, "#09090b");

    ctx.fillStyle = sphereGrad;
    ctx.beginPath();
    ctx.arc(comet.pos.x, comet.pos.y, comet.radius, 0, Math.PI * 2);
    ctx.fill();

    // Nucleus micro-craters
    ctx.save();
    ctx.beginPath();
    ctx.arc(comet.pos.x, comet.pos.y, comet.radius, 0, Math.PI * 2);
    ctx.clip();

    const craters = [
      { dx: -0.22, dy: 0.18, r: 1.1 },
      { dx: 0.25, dy: -0.22, r: 0.8 },
      { dx: 0.05, dy: 0.3, r: 0.9 },
    ];
    for (const c of craters) {
      const cx = comet.pos.x + c.dx * comet.radius;
      const cy = comet.pos.y + c.dy * comet.radius;
      ctx.fillStyle = "rgba(24, 24, 27, 0.45)";
      ctx.beginPath();
      ctx.arc(cx, cy, c.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.restore();
  };

  return (
    <div className="fixed inset-0 w-screen h-screen overflow-hidden bg-black select-none pointer-events-none">
      <canvas
        ref={canvasRef}
        className="w-full h-full block select-none pointer-events-none"
      />
    </div>
  );
};
