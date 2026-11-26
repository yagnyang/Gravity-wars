"use client";

import React, { useEffect, useRef, useState } from "react";
import { CelestialBody, CometEntity, GoalEntity, LevelDefinition, Vector2D } from "../game/core/types";
import {
  checkCollisionsAndBounds,
  evaluateGoals,
  stepCometPhysics,
  updateCelestialBodies,
} from "../game/core/physics";
import { predictTrajectory, TrajectoryResult } from "../game/core/trajectory";
import { InputManager } from "../game/input/inputManager";
import { loadControllerConfig } from "../game/input/controllerConfig";
import { audio } from "../game/core/audio";
import { ALL_PLANET_TEXTURES, getPlanetBounds, resolveBodySprite } from "../game/core/planetAssets";
import confetti from "canvas-confetti";

const triggerHaptics = (intensity1: number, intensity2: number, duration: number) => {
  if (typeof window !== "undefined" && typeof navigator !== "undefined" && "vibrate" in navigator) {
    try {
      navigator.vibrate(duration);
    } catch {
      // Ignore vibration errors on unsupported devices/browsers
    }
  }
};

interface GameCanvasProps {
  level: LevelDefinition;
  onGoalComplete: (flightTime: number, remainingFuel: number) => void;
  onCrash: (reason: string) => void;
  onFuelChange: (current: number, max: number) => void;
  onVelocityChange: (speed: number) => void;
  onRestartRequest?: () => void;
  isPaused: boolean;
}

export const GameCanvas: React.FC<GameCanvasProps> = ({
  level,
  onGoalComplete,
  onCrash,
  onFuelChange,
  onVelocityChange,
  onRestartRequest,
  isPaused,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Entities state
  const cometRef = useRef<CometEntity>({
    pos: { ...level.startPos },
    vel: { x: 0, y: 0 },
    mass: 1.0,
    radius: 6,
    fuel: level.initialFuel,
    maxFuel: level.initialFuel,
    state: "aiming",
    flightTime: 0,
    trail: [],
    sparks: [],
    portalCooldown: 0,
    boosterCooldowns: {},
    outOfBoundsTimer: 0,
    maxOutOfBoundsTime: 3.0,
  });

  const bodiesRef = useRef<CelestialBody[]>(
    JSON.parse(JSON.stringify(level.celestialBodies))
  );

  const goalsRef = useRef<GoalEntity[]>(
    JSON.parse(JSON.stringify(level.goals))
  );

  const inputManagerRef = useRef<InputManager | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(performance.now());
  const starFieldRef = useRef<Array<{ x: number; y: number; r: number; alpha: number }>>([]);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());

  const getImage = (src: string): HTMLImageElement | null => {
    let img = imageCacheRef.current.get(src);
    if (!img) {
      img = new Image();
      img.src = src;
      imageCacheRef.current.set(src, img);
    }
    return img.complete && img.naturalWidth > 0 ? img : null;
  };

  // Preload game sprites & high-res planet assets
  useEffect(() => {
    const preloadList = [
      "/assets/sprites/starfieldHD.png",
      "/assets/sprites/glow.png",
      "/assets/sprites/Glow-2.png",
      "/assets/sprites/aurora_glow.png",
      "/assets/sprites/atmosphere-800x800---2.png",
      "/assets/sprites/Circle Shadow 64px.png",
      "/assets/sprites/FXSunRays.png",
      "/assets/sprites/FXRipple.png",
      "/assets/sprites/whiteglow.png",
      "/assets/sprites/shape.png",
      "/assets/sprites/star.png",
      "/assets/sprites/arrowStart.png",
      "/assets/sprites/Circle Outline 64px - Stroke 10px.png",
      "/assets/sprites/Planetpart (12).png",
      ...ALL_PLANET_TEXTURES,
    ];
    preloadList.forEach((src) => getImage(src));
  }, []);

  const getBodySprite = (b: CelestialBody): string => {
    return resolveBodySprite(b);
  };

  // Initialize Stars
  useEffect(() => {
    const stars = [];
    for (let i = 0; i < 180; i++) {
      stars.push({
        x: Math.random() * 1200,
        y: Math.random() * 700,
        r: Math.random() * 1.5 + 0.5,
        alpha: Math.random() * 0.7 + 0.3,
      });
    }
    starFieldRef.current = stars;
  }, []);

  // Reset entities when level changes
  useEffect(() => {
    cometRef.current = {
      pos: { ...level.startPos },
      vel: { x: 0, y: 0 },
      mass: 1.0,
      radius: 6,
      fuel: level.initialFuel,
      maxFuel: level.initialFuel,
      state: "aiming",
      flightTime: 0,
      trail: [],
      sparks: [],
      portalCooldown: 0,
      boosterCooldowns: {},
      outOfBoundsTimer: 0,
      maxOutOfBoundsTime: 3.0,
    };
    bodiesRef.current = JSON.parse(JSON.stringify(level.celestialBodies));
    goalsRef.current = JSON.parse(JSON.stringify(level.goals));
    onFuelChange(level.initialFuel, level.initialFuel);
    onVelocityChange(0);
  }, [level]);

  // Main Loop
  useEffect(() => {
    if (!inputManagerRef.current) {
      inputManagerRef.current = new InputManager();
    }
    inputManagerRef.current.setConfig(loadControllerConfig());

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let isRunning = true;

    const gameLoop = (currentTime: number) => {
      const dt = Math.min((currentTime - lastTimeRef.current) / 1000, 0.05);
      lastTimeRef.current = currentTime;

      const comet = cometRef.current;
      const bodies = bodiesRef.current;
      const goals = goalsRef.current;
      const input = inputManagerRef.current!;

      // Poll laptop input (Mouse / Touchpad + Keyboard)
      const action = input.getActionState(comet.pos, comet.state);

      // Quick restart handler (R key)
      if (action.quickRestart && onRestartRequest) {
        onRestartRequest();
      }

      if (!isPaused) {
        // Update orbiting bodies
        updateCelestialBodies(bodies, dt);

        // 1. Aiming state
        if (comet.state === "aiming") {
          if (action.requestLaunch && action.aimPower > 0.05) {
            // Launch vector
            const launchSpeed = action.aimPower * 420 + 80;
            comet.vel = {
              x: action.aimVector.x * launchSpeed,
              y: action.aimVector.y * launchSpeed,
            };
            comet.state = "flying";
            audio.playLaunchSound(action.aimPower);
          }
        }

        // 2. Flying state
        if (comet.state === "flying") {
          let thrustAccel: Vector2D = { x: 0, y: 0 };
          const thrustPower = 280;
          const fuelCost = 28 * dt; // Fuel per second of burn

          const speed = Math.sqrt(comet.vel.x * comet.vel.x + comet.vel.y * comet.vel.y);

          if (comet.fuel > 0 && speed > 5) {
            const forward = { x: comet.vel.x / speed, y: comet.vel.y / speed };
            const perp = { x: -forward.y, y: forward.x };

            let burned = false;

            if (action.thrustPrograde) {
              thrustAccel.x += forward.x * thrustPower;
              thrustAccel.y += forward.y * thrustPower;
              burned = true;
              emitSparks(comet, forward, -1);
            }
            if (action.thrustRetrograde) {
              thrustAccel.x -= forward.x * thrustPower;
              thrustAccel.y -= forward.y * thrustPower;
              burned = true;
              emitSparks(comet, forward, 1);
            }
            if (action.thrustPerpLeft) {
              thrustAccel.x += perp.x * thrustPower;
              thrustAccel.y += perp.y * thrustPower;
              burned = true;
              emitSparks(comet, perp, -1);
            }
            if (action.thrustPerpRight) {
              thrustAccel.x -= perp.x * thrustPower;
              thrustAccel.y -= perp.y * thrustPower;
              burned = true;
              emitSparks(comet, perp, 1);
            }

            if (burned) {
              comet.fuel = Math.max(0, comet.fuel - fuelCost);
              onFuelChange(comet.fuel, comet.maxFuel);
              audio.startThruster();
              triggerHaptics(0.2, 0.2, 50);
            } else {
              audio.stopThruster();
            }
          } else {
            audio.stopThruster();
          }

          // Step physics
          stepCometPhysics(comet, bodies, thrustAccel, dt, level.gravityConstant);
          onVelocityChange(Math.round(Math.sqrt(comet.vel.x * comet.vel.x + comet.vel.y * comet.vel.y)));

          // Check collisions & goals
          checkCollisionsAndBounds(comet, bodies, level.bounds, dt);

          const currentState = comet.state as string;
          if (currentState === "crashed" || currentState === "out_of_bounds") {
            audio.stopThruster();
            audio.playCrashSound();
            triggerHaptics(0.8, 1.0, 350);
            onCrash(comet.crashReason || "Comet Destroyed");
          } else {
            const won = evaluateGoals(comet, bodies, goals, dt);
            if (won) {
              audio.stopThruster();
              audio.playGoalSound();
              triggerHaptics(0.5, 0.8, 400);
              confetti({
                particleCount: 80,
                spread: 70,
                origin: { y: 0.6 },
              });
              onGoalComplete(Math.round(comet.flightTime * 10) / 10, Math.round(comet.fuel));
            }
          }
        }

        // Update sparks
        updateSparks(comet, dt);
      }

      // --- RENDERING ---
      render(ctx, comet, bodies, goals, level, action, currentTime);

      if (isRunning) {
        animFrameRef.current = requestAnimationFrame(gameLoop);
      }
    };

    animFrameRef.current = requestAnimationFrame(gameLoop);

    const onWindowMouseUp = () => {
      inputManagerRef.current?.handleMouseUp();
    };
    window.addEventListener("mouseup", onWindowMouseUp);

    return () => {
      isRunning = false;
      window.removeEventListener("mouseup", onWindowMouseUp);
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
      audio.stopThruster();
    };
  }, [level, isPaused]);

  // Helpers for sparks
  const emitSparks = (comet: CometEntity, dir: Vector2D, sign: number) => {
    for (let i = 0; i < 2; i++) {
      const spread = (Math.random() - 0.5) * 0.8;
      const speed = Math.random() * 80 + 40;
      comet.sparks.push({
        x: comet.pos.x,
        y: comet.pos.y,
        vx: (dir.x * sign + spread) * speed,
        vy: (dir.y * sign + spread) * speed,
        color: Math.random() > 0.5 ? "#38bdf8" : "#f59e0b",
        life: 0.25,
        maxLife: 0.25,
        size: Math.random() * 3 + 1.5,
      });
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

  // --- DRAWING PIPELINE ---
  const render = (
    ctx: CanvasRenderingContext2D,
    comet: CometEntity,
    bodies: CelestialBody[],
    goals: GoalEntity[],
    lvl: LevelDefinition,
    action: any,
    timeMs: number = performance.now()
  ) => {
    ctx.clearRect(0, 0, 1200, 700);

    // 1. Pitch-Black Deep Space Background with Dimming & Brightening Point Stars
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, 1200, 700);

    const blackHoles = bodies.filter((b) => b.type === "black_hole");
    for (let i = 0; i < starFieldRef.current.length; i++) {
      const star = starFieldRef.current[i];
      const dimBright = 0.2 + 0.8 * (0.5 + 0.5 * Math.sin(timeMs * 0.0025 + star.x * 0.05 + i));
      const alpha = Math.max(0.06, Math.min(1, star.alpha * dimBright));
      let drawX = star.x;
      let drawY = star.y;
      let lensedStrength = 0;
      let lensAngle = 0;
      let lensRadius = 0;
      let bhX = 0;
      let bhY = 0;
      let swallowed = false;

      for (const bh of blackHoles) {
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
          const safeDist = Math.max(rs * 1.06, dist + (lensedDist - dist) * smoothFalloff);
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
        const arcHalf = Math.min(0.5, lensedStrength * 0.38);
        ctx.strokeStyle = `rgba(255, 255, 255, ${Math.min(1, alpha * 1.4)})`;
        ctx.lineWidth = star.r * 1.25;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(bhX, bhY, lensRadius, lensAngle - arcHalf, lensAngle + arcHalf);
        ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
        ctx.beginPath();
        ctx.arc(drawX, drawY, star.r * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 2. Play Area Boundaries
    ctx.strokeStyle = "rgba(56, 189, 248, 0.2)";
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.strokeRect(
      lvl.bounds.minX + 20,
      lvl.bounds.minY + 20,
      lvl.bounds.maxX - lvl.bounds.minX - 40,
      lvl.bounds.maxY - lvl.bounds.minY - 40
    );
    ctx.setLineDash([]);

    // 3. Orbit tracks of moving planetoids (sharp continuous line)
    for (const b of bodies) {
      if (b.orbitCenter && b.orbitRadius) {
        ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.arc(b.orbitCenter.x, b.orbitCenter.y, b.orbitRadius, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 4. Celestial Bodies & Atmospheres (Exact Replica of Unity GameObject Hierarchy)
    for (const b of bodies) {
      const spritePath = getBodySprite(b);
      const planetImg = getImage(spritePath);
      const shadowImg = getImage("/assets/sprites/Circle Shadow 64px.png");
      const atmoImg =
        getImage("/assets/sprites/atmosphere-800x800---2.png") ||
        getImage("/assets/sprites/aurora_glow.png");
      const glowImg =
        getImage("/assets/sprites/Glow-2.png") ||
        getImage("/assets/sprites/glow.png");
      const sunRaysImg = getImage("/assets/sprites/FXSunRays.png");

      // --- A. ATMOSPHERE RENDERING (Concentric Atmospheric Layers) ---
      if (b.atmosphereRadius && b.atmosphereRadius > b.radius) {
        ctx.save();

        // 1. Atmospheric envelope airglow sprite from APK
        if (atmoImg) {
          ctx.save();
          ctx.globalAlpha = 0.5;
          ctx.drawImage(
            atmoImg,
            b.pos.x - b.atmosphereRadius,
            b.pos.y - b.atmosphereRadius,
            b.atmosphereRadius * 2,
            b.atmosphereRadius * 2
          );
          ctx.restore();
        }

        // 2. Atmospheric density gradient (dense near planetary surface, decaying outward)
        const atmoGrad = ctx.createRadialGradient(
          b.pos.x,
          b.pos.y,
          b.radius,
          b.pos.x,
          b.pos.y,
          b.atmosphereRadius
        );
        const atmoCol = b.color || "#38bdf8";
        atmoGrad.addColorStop(0, `${atmoCol}55`);
        atmoGrad.addColorStop(0.65, `${atmoCol}22`);
        atmoGrad.addColorStop(1, "rgba(56, 189, 248, 0.0)");

        ctx.fillStyle = atmoGrad;
        ctx.beginPath();
        ctx.arc(b.pos.x, b.pos.y, b.atmosphereRadius, 0, Math.PI * 2);
        ctx.fill();

        // Atmospheric soft volumetric outer falloff (Smudged glow, zero hard stroke lines)
        ctx.restore();
      }

      // --- B. NEGATIVE MASS REPULSIVE SHOCKWAVES ---
      if (b.type === "negative_sun" || b.mass < 0) {
        ctx.save();
        const repRadius = b.radius * 2.8;

        // Radiating outward repulsion ripples (Volumetric soft shock bands, zero stroke lines)
        const ripplePhase = (timeMs * 0.0015) % 1.0;
        for (let r = 0; r < 3; r++) {
          const currentPhase = (ripplePhase + r * 0.33) % 1.0;
          const rRadius = b.radius + (repRadius - b.radius) * currentPhase;
          const rThickness = Math.max(5, rRadius * 0.22);
          const rAlpha = (1.0 - currentPhase) * 0.4;
          const shockGrad = ctx.createRadialGradient(
            b.pos.x,
            b.pos.y,
            Math.max(0, rRadius - rThickness),
            b.pos.x,
            b.pos.y,
            rRadius + rThickness
          );
          shockGrad.addColorStop(0, "rgba(236, 72, 153, 0)");
          shockGrad.addColorStop(0.5, `rgba(236, 72, 153, ${rAlpha})`);
          shockGrad.addColorStop(1, "rgba(236, 72, 153, 0)");
          ctx.fillStyle = shockGrad;
          ctx.beginPath();
          ctx.arc(b.pos.x, b.pos.y, rRadius + rThickness, 0, Math.PI * 2);
          ctx.fill();
        }

        // Repulsive magenta radial field
        const repGrad = ctx.createRadialGradient(
          b.pos.x,
          b.pos.y,
          b.radius,
          b.pos.x,
          b.pos.y,
          repRadius
        );
        repGrad.addColorStop(0, "rgba(236, 72, 153, 0.45)");
        repGrad.addColorStop(0.65, "rgba(217, 70, 239, 0.18)");
        repGrad.addColorStop(1, "rgba(236, 72, 153, 0.0)");
        ctx.fillStyle = repGrad;
        ctx.beginPath();
        ctx.arc(b.pos.x, b.pos.y, repRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }

      // --- C. SOLAR CORONA & ROTATING RAYS FOR SUNS ---
      if (b.type === "sun") {
        ctx.save();
        const breath = 1.0 + Math.sin(timeMs * 0.002) * 0.06;
        const coronaRadius = b.radius * 2.6 * breath;

        // 1. Large ambient solar corona (LargeGlow in Unity)
        const auroraImg = getImage("/assets/sprites/aurora_glow.png") || glowImg;
        if (auroraImg) {
          ctx.save();
          ctx.globalAlpha = 0.35 + Math.sin(timeMs * 0.003) * 0.08;
          ctx.drawImage(
            auroraImg,
            b.pos.x - coronaRadius,
            b.pos.y - coronaRadius,
            coronaRadius * 2,
            coronaRadius * 2
          );
          ctx.restore();
        }

        // 2. Rotating solar rays (FXSunRays in Unity)
        if (sunRaysImg) {
          ctx.save();
          ctx.translate(b.pos.x, b.pos.y);
          ctx.rotate(timeMs * 0.0003);
          ctx.globalAlpha = 0.28;
          const raySize = b.radius * 3.0;
          ctx.drawImage(sunRaysImg, -raySize / 2, -raySize / 2, raySize, raySize);
          ctx.rotate(Math.PI / 4);
          ctx.drawImage(sunRaysImg, -raySize / 2, -raySize / 2, raySize, raySize);
          ctx.restore();
        }

        // 3. Intense core corona glow (Glow in Unity)
        if (glowImg) {
          ctx.save();
          ctx.globalAlpha = 0.55;
          const coreGlow = b.radius * 1.5;
          ctx.drawImage(
            glowImg,
            b.pos.x - coreGlow,
            b.pos.y - coreGlow,
            coreGlow * 2,
            coreGlow * 2
          );
          ctx.restore();
        }

        ctx.restore();
      }

      // --- D. NEUTRON STAR ACCRETION DISC & BEAM ---
      if (b.type === "neutron") {
        ctx.save();
        const nPulse = 1.0 + Math.sin(timeMs * 0.008) * 0.12;
        const nGlowRadius = b.radius * 3.5 * nPulse;

        // Intense cyan/white relativistic corona
        const nGrad = ctx.createRadialGradient(
          b.pos.x,
          b.pos.y,
          b.radius * 0.5,
          b.pos.x,
          b.pos.y,
          nGlowRadius
        );
        nGrad.addColorStop(0, "rgba(255, 255, 255, 0.95)");
        nGrad.addColorStop(0.3, "rgba(56, 189, 248, 0.65)");
        nGrad.addColorStop(0.7, "rgba(168, 85, 247, 0.25)");
        nGrad.addColorStop(1, "rgba(56, 189, 248, 0.0)");
        ctx.fillStyle = nGrad;
        ctx.beginPath();
        ctx.arc(b.pos.x, b.pos.y, nGlowRadius, 0, Math.PI * 2);
        ctx.fill();

        // Magnetic relativistic jet lines
        ctx.strokeStyle = "rgba(186, 230, 253, 0.45)";
        ctx.lineWidth = 2;
        const jetLen = b.radius * 5.5;
        const jetAngle = timeMs * 0.001;
        ctx.beginPath();
        ctx.moveTo(
          b.pos.x - Math.cos(jetAngle) * jetLen,
          b.pos.y - Math.sin(jetAngle) * jetLen
        );
        ctx.lineTo(
          b.pos.x + Math.cos(jetAngle) * jetLen,
          b.pos.y + Math.sin(jetAngle) * jetLen
        );
        ctx.stroke();

        ctx.restore();
      }

      // Compute light vector from nearest sun (or top-left keylight)
      let lx = -0.6;
      let ly = -0.4;
      const primarySun = bodies.find((s) => s.type === "sun");
      if (primarySun && primarySun.id !== b.id) {
        const dx = primarySun.pos.x - b.pos.x;
        const dy = primarySun.pos.y - b.pos.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > 0.001) {
          lx = dx / d;
          ly = dy / d;
        }
      }

      // --- E. PLANETARY DROP SHADOW (Directional shadow cast into deep space) ---
      if (b.type !== "sun" && b.type !== "neutron") {
        ctx.save();
        const shadowDist = b.radius * 0.35;
        const shadowX = b.pos.x - lx * shadowDist;
        const shadowY = b.pos.y - ly * shadowDist;
        const shadowGrad = ctx.createRadialGradient(
          shadowX,
          shadowY,
          b.radius * 0.3,
          shadowX,
          shadowY,
          b.radius * 1.4
        );
        shadowGrad.addColorStop(0, "rgba(0, 0, 0, 0.75)");
        shadowGrad.addColorStop(0.5, "rgba(2, 6, 23, 0.45)");
        shadowGrad.addColorStop(1, "rgba(2, 6, 23, 0.0)");
        ctx.fillStyle = shadowGrad;
        ctx.beginPath();
        ctx.arc(shadowX, shadowY, b.radius * 1.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // --- F. REAL PLANET SPRITE CORE WITH 3D SPHERICAL LIGHTING ---
      ctx.save();

      // 1. Clip to perfect circle for pristine roundness
      ctx.beginPath();
      ctx.arc(b.pos.x, b.pos.y, b.radius, 0, Math.PI * 2);
      ctx.clip();

      if (planetImg) {
        // Subtle planetary axial rotation
        const rotSpeed = b.mass < 0 ? -0.00012 : 0.00012;
        const rotAngle = timeMs * rotSpeed + (b.id.charCodeAt(0) || 0) * 0.5;

        ctx.save();
        ctx.translate(b.pos.x, b.pos.y);
        ctx.rotate(rotAngle);

        const bounds = getPlanetBounds(spritePath, planetImg);
        ctx.drawImage(
          planetImg,
          bounds.sx,
          bounds.sy,
          bounds.sWidth,
          bounds.sHeight,
          -b.radius,
          -b.radius,
          b.radius * 2,
          b.radius * 2
        );
        ctx.restore();
      } else {
        // High fidelity fallback gradient
        const grad = ctx.createRadialGradient(
          b.pos.x + lx * b.radius * 0.4,
          b.pos.y + ly * b.radius * 0.4,
          b.radius * 0.1,
          b.pos.x,
          b.pos.y,
          b.radius
        );
        grad.addColorStop(0, "#ffffff");
        grad.addColorStop(0.5, b.color);
        grad.addColorStop(1, "#0f172a");
        ctx.fillStyle = grad;
        ctx.fill();
      }

      // 2. 3D Spherical Volume Lighting & Terminator Shading Overlay
      if (b.type !== "sun" && b.type !== "neutron") {
        const lightX = b.pos.x + lx * b.radius * 0.45;
        const lightY = b.pos.y + ly * b.radius * 0.45;

        // Spherical day-to-night terminator gradient
        const lightGrad = ctx.createRadialGradient(
          lightX,
          lightY,
          b.radius * 0.05,
          b.pos.x,
          b.pos.y,
          b.radius * 1.05
        );
        lightGrad.addColorStop(0, "rgba(255, 255, 255, 0.28)");
        lightGrad.addColorStop(0.35, "rgba(255, 255, 255, 0.05)");
        lightGrad.addColorStop(0.65, "rgba(10, 15, 30, 0.45)");
        lightGrad.addColorStop(0.85, "rgba(2, 6, 23, 0.82)");
        lightGrad.addColorStop(1.0, "rgba(2, 6, 23, 0.95)");
        ctx.fillStyle = lightGrad;
        ctx.fill();

        // Delicate specular glint on the illuminated surface
        const specGrad = ctx.createRadialGradient(
          lightX,
          lightY,
          0,
          lightX,
          lightY,
          b.radius * 0.35
        );
        specGrad.addColorStop(0, "rgba(255, 255, 255, 0.35)");
        specGrad.addColorStop(0.5, "rgba(255, 255, 255, 0.08)");
        specGrad.addColorStop(1, "rgba(255, 255, 255, 0.0)");
        ctx.fillStyle = specGrad;
        ctx.fill();

        // Dark-side ambient rim backlight (cosmic starlight bounce)
        const darkX = b.pos.x - lx * b.radius * 0.55;
        const darkY = b.pos.y - ly * b.radius * 0.55;
        const bounceGrad = ctx.createRadialGradient(
          darkX,
          darkY,
          b.radius * 0.8,
          darkX,
          darkY,
          b.radius * 1.05
        );
        bounceGrad.addColorStop(0, "rgba(148, 163, 184, 0.0)");
        bounceGrad.addColorStop(1, "rgba(148, 163, 184, 0.16)");
        ctx.fillStyle = bounceGrad;
        ctx.fill();
      }

      ctx.restore(); // Undo clip

      // --- G. PLANETARY LIMB / ATMOSPHERIC RAYLEIGH RIM GLOW ---
      ctx.save();
      ctx.strokeStyle = b.color || "#38bdf8";
      ctx.lineWidth = b.type === "sun" ? 2.5 : 1.4;
      ctx.globalAlpha = b.type === "sun" ? 0.85 : 0.5;
      ctx.beginPath();
      ctx.arc(b.pos.x, b.pos.y, b.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // --- H. BOOSTER RING INDICATORS ---
      if (b.type === "booster") {
        ctx.strokeStyle = "#06b6d4";
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(b.pos.x, b.pos.y, b.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        if (b.boostVelocity) {
          const arrowLen = 28;
          const bvx = b.boostVelocity.x;
          const bvy = b.boostVelocity.y;
          const bmag = Math.sqrt(bvx * bvx + bvy * bvy);
          const ax = (bvx / bmag) * arrowLen;
          const ay = (bvy / bmag) * arrowLen;

          ctx.strokeStyle = "#38bdf8";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(b.pos.x, b.pos.y);
          ctx.lineTo(b.pos.x + ax, b.pos.y + ay);
          ctx.stroke();
        }
      }

      // --- I. TEXT LABEL & MASS (TextMesh in Unity) ---
      ctx.save();
      ctx.font = "11px 'Open Sans', 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";

      const labelY = b.pos.y + b.radius + 8;

      // Shadow for text legibility
      ctx.fillStyle = "rgba(0, 0, 0, 0.85)";
      ctx.fillText(b.name, b.pos.x + 1, labelY + 1);

      // Body name in theme color
      ctx.fillStyle =
        b.type === "negative_sun"
          ? "#f472b6"
          : b.type === "sun"
          ? "#fde047"
          : "#e2e8f0";
      ctx.fillText(b.name, b.pos.x, labelY);

      // Mass indicator
      ctx.font = "9px 'Segoe UI', monospace";
      const massStr =
        b.mass < 0
          ? `REP: ${b.mass}`
          : b.mass === 0
          ? "BOOST"
          : `M: ${b.mass}`;
      ctx.fillStyle = "rgba(0, 0, 0, 0.85)";
      ctx.fillText(massStr, b.pos.x + 1, labelY + 14);
      ctx.fillStyle = "rgba(148, 163, 184, 0.85)";
      ctx.fillText(massStr, b.pos.x, labelY + 13);

      ctx.restore();
    }

    // 5. Goals (Clean Location Marker Pin — No Circles Over It)
    for (const g of goals) {
      if (g.completed) continue;
      const tipX = g.pos.x;
      const tipY = g.pos.y + Math.sin(timeMs * 0.005) * 2.5;
      const headR = 10;
      const pinH = 26;
      const headY = tipY - pinH + headR;
      const ang = Math.PI * 0.22;
      const rx = tipX + Math.cos(ang) * headR;
      const lx = tipX - Math.cos(ang) * headR;
      const sy = headY + Math.sin(ang) * headR;

      ctx.save();
      ctx.fillStyle = g.type === "direction" ? "#c084fc" : "#ffffff";
      ctx.strokeStyle = "#000000";
      ctx.lineWidth = 1.6;
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.arc(tipX, headY, headR, Math.PI - ang, ang, false);
      ctx.quadraticCurveTo(rx - headR * 0.12, tipY - pinH * 0.22, tipX, tipY);
      ctx.quadraticCurveTo(lx + headR * 0.12, tipY - pinH * 0.22, lx, sy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#000000";
      ctx.beginPath();
      ctx.arc(tipX, headY, headR * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 6. Sharp Continuous Trajectory Prediction Line (Mirroring TrajectoryPredictor.cs)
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
        lvl.bounds,
        lvl.gravityConstant,
        240,
        0.025,
        comet.radius
      );
    } else if (comet.state === "flying") {
      trajResult = predictTrajectory(
        comet.pos,
        comet.vel,
        bodies,
        lvl.bounds,
        lvl.gravityConstant,
        200,
        0.025,
        comet.radius
      );
    }

    if (trajResult && trajResult.points.length > 1) {
      ctx.save();
      ctx.setLineDash([]); // Ensure sharp, continuous rendering with no dots/dashes
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      type SegmentType = "normal" | "atmo" | "collision";
      const getPointType = (p: { isCollision: boolean; isInAtmosphere: boolean }): SegmentType => {
        if (p.isCollision) return "collision";
        if (p.isInAtmosphere) return "atmo";
        return "normal";
      };

      const pts = trajResult.points;
      let segStart = 0;
      while (segStart < pts.length - 1) {
        let segEnd = segStart + 1;
        const currentType = getPointType(pts[segEnd]);

        while (segEnd < pts.length - 1 && getPointType(pts[segEnd + 1]) === currentType) {
          segEnd++;
        }

        const colorCore =
          currentType === "collision"
            ? "#ef4444"
            : currentType === "atmo"
            ? "#fbbf24"
            : "#38bdf8";
        const colorGlow =
          currentType === "collision"
            ? "rgba(239, 68, 68, 0.35)"
            : currentType === "atmo"
            ? "rgba(251, 191, 36, 0.28)"
            : "rgba(56, 189, 248, 0.22)";

        // 1. Subtle soft glow stroke
        ctx.lineWidth = 3.6;
        ctx.strokeStyle = colorGlow;
        ctx.beginPath();
        ctx.moveTo(pts[segStart].x, pts[segStart].y);
        for (let i = segStart + 1; i <= segEnd; i++) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        ctx.stroke();

        // 2. Razor-sharp continuous core stroke
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = colorCore;
        ctx.beginPath();
        ctx.moveTo(pts[segStart].x, pts[segStart].y);
        for (let i = segStart + 1; i <= segEnd; i++) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        ctx.stroke();

        segStart = segEnd;
      }

      // Sharp collision target crosshair
      if (trajResult.willCollide) {
        const lastP = pts[pts.length - 1];
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 1.8;
        // Outer target ring
        ctx.beginPath();
        ctx.arc(lastP.x, lastP.y, 7, 0, Math.PI * 2);
        ctx.stroke();
        // Inner sharp cross
        ctx.beginPath();
        ctx.moveTo(lastP.x - 5, lastP.y);
        ctx.lineTo(lastP.x + 5, lastP.y);
        ctx.moveTo(lastP.x, lastP.y - 5);
        ctx.lineTo(lastP.x, lastP.y + 5);
        ctx.stroke();
      }

      ctx.restore();
    }

    // 7. Slingshot Volumetric Smudge Aiming Plume (No triangle arrows!)
    if (comet.state === "aiming" && action.aimPower > 0.05) {
      const aimLen = action.aimPower * 100;
      ctx.save();
      for (let p = 1; p <= 6; p++) {
        const frac = p / 6;
        const px = comet.pos.x + action.aimVector.x * aimLen * frac;
        const py = comet.pos.y + action.aimVector.y * aimLen * frac;
        const fade = 1 - frac * 0.65;
        const r = 6.5 * fade + 2.0;
        const g = ctx.createRadialGradient(px, py, 0, px, py, r);
        g.addColorStop(0, `rgba(255, 255, 255, ${0.42 * fade})`);
        g.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 8. Comet Tail (Authentic tapering whitish-grey & ice-blue trail)
    if (comet.trail.length > 1) {
      ctx.save();
      for (let i = 0; i < comet.trail.length - 1; i++) {
        const t1 = comet.trail[i];
        const t2 = comet.trail[i + 1];
        const progress = 1 - i / comet.trail.length;

        // Outer vapor dust sheath
        ctx.strokeStyle = `rgba(226, 232, 240, ${t1.alpha * 0.45})`;
        ctx.lineWidth = Math.max(1.0, t1.size * 0.8 * progress);
        ctx.beginPath();
        ctx.moveTo(t1.x, t1.y);
        ctx.lineTo(t2.x, t2.y);
        ctx.stroke();

        // Inner sharp luminous core
        ctx.strokeStyle = `rgba(255, 255, 255, ${t1.alpha * 0.85})`;
        ctx.lineWidth = Math.max(0.6, t1.size * 0.35 * progress);
        ctx.beginPath();
        ctx.moveTo(t1.x, t1.y);
        ctx.lineTo(t2.x, t2.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 9. Thruster Sparks
    for (const s of comet.sparks) {
      const alpha = s.life / s.maxLife;
      ctx.fillStyle = s.color;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1.0;
    }

    // 10. Comet Core: Exquisite 3D Sphere of Whitish Grey
    ctx.save();

    // Determine light direction towards comet from primary star
    let clx = -0.55;
    let cly = -0.45;
    const primaryStar = bodies.find((b) => b.type === "sun");
    if (primaryStar) {
      const cdx = primaryStar.pos.x - comet.pos.x;
      const cdy = primaryStar.pos.y - comet.pos.y;
      const clen = Math.sqrt(cdx * cdx + cdy * cdy);
      if (clen > 0.001) {
        clx = cdx / clen;
        cly = cdy / clen;
      }
    }

    // A. Delicate Cometary Gaseous Coma (tight, realistic scale)
    const comaRadius = comet.radius * 2.2;
    const comaGrad = ctx.createRadialGradient(
      comet.pos.x,
      comet.pos.y,
      comet.radius * 0.4,
      comet.pos.x,
      comet.pos.y,
      comaRadius
    );
    comaGrad.addColorStop(0, "rgba(241, 245, 249, 0.45)");
    comaGrad.addColorStop(0.4, "rgba(203, 213, 225, 0.2)");
    comaGrad.addColorStop(1, "rgba(203, 213, 225, 0.0)");
    ctx.fillStyle = comaGrad;
    ctx.beginPath();
    ctx.arc(comet.pos.x, comet.pos.y, comaRadius, 0, Math.PI * 2);
    ctx.fill();

    // B. Comet 3D Whitish-Grey Sphere Core
    const chx = comet.pos.x + clx * comet.radius * 0.35;
    const chy = comet.pos.y + cly * comet.radius * 0.35;

    const cometSphereGrad = ctx.createRadialGradient(
      chx,
      chy,
      comet.radius * 0.05,
      comet.pos.x,
      comet.pos.y,
      comet.radius
    );
    cometSphereGrad.addColorStop(0, "#ffffff"); // Pure white specular highlight
    cometSphereGrad.addColorStop(0.22, "#f8fafc"); // Bright celestial white-grey
    cometSphereGrad.addColorStop(0.48, "#e2e8f0"); // Sleek whitish-grey body
    cometSphereGrad.addColorStop(0.72, "#cbd5e1"); // Mineral grey midtone
    cometSphereGrad.addColorStop(0.88, "#64748b"); // Slate grey terminator line
    cometSphereGrad.addColorStop(1.0, "#334155"); // Charcoal shaded rim

    ctx.fillStyle = cometSphereGrad;
    ctx.beginPath();
    ctx.arc(comet.pos.x, comet.pos.y, comet.radius, 0, Math.PI * 2);
    ctx.fill();

    // C. Micro-cratered texture details for authentic asteroid/rock realism
    ctx.save();
    ctx.beginPath();
    ctx.arc(comet.pos.x, comet.pos.y, comet.radius, 0, Math.PI * 2);
    ctx.clip();

    const craterOffsets = [
      { dx: -0.25, dy: 0.2, r: 1.1 },
      { dx: 0.22, dy: -0.25, r: 0.8 },
      { dx: 0.08, dy: 0.32, r: 0.9 },
    ];
    for (const c of craterOffsets) {
      const cx = comet.pos.x + c.dx * comet.radius;
      const cy = comet.pos.y + c.dy * comet.radius;
      ctx.fillStyle = "rgba(71, 85, 105, 0.4)";
      ctx.beginPath();
      ctx.arc(cx, cy, c.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255, 255, 255, 0.6)";
      ctx.beginPath();
      ctx.arc(cx - 0.3, cy - 0.3, c.r * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // D. Crisp 3D Specular Rim Definition
    ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(comet.pos.x, comet.pos.y, comet.radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  };

  // Mouse / Touchpad / Touchscreen Event Handlers
  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || !inputManagerRef.current) return;
    const scaleX = 1200 / rect.width;
    const scaleY = 700 / rect.height;
    const wx = (e.clientX - rect.left) * scaleX;
    const wy = (e.clientY - rect.top) * scaleY;

    inputManagerRef.current.handleMouseDown(
      wx,
      wy,
      cometRef.current.pos,
      cometRef.current.state === "flying"
    );
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || !inputManagerRef.current) return;
    const scaleX = 1200 / rect.width;
    const scaleY = 700 / rect.height;
    const wx = (e.clientX - rect.left) * scaleX;
    const wy = (e.clientY - rect.top) * scaleY;

    inputManagerRef.current.handleMouseMove(wx, wy);
  };

  const handleMouseUp = () => {
    inputManagerRef.current?.handleMouseUp();
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 0) return;
    const touch = e.touches[0];
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || !inputManagerRef.current) return;
    const scaleX = 1200 / rect.width;
    const scaleY = 700 / rect.height;
    const wx = (touch.clientX - rect.left) * scaleX;
    const wy = (touch.clientY - rect.top) * scaleY;

    inputManagerRef.current.handleMouseDown(
      wx,
      wy,
      cometRef.current.pos,
      cometRef.current.state === "flying"
    );
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 0) return;
    const touch = e.touches[0];
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || !inputManagerRef.current) return;
    const scaleX = 1200 / rect.width;
    const scaleY = 700 / rect.height;
    const wx = (touch.clientX - rect.left) * scaleX;
    const wy = (touch.clientY - rect.top) * scaleY;

    inputManagerRef.current.handleMouseMove(wx, wy);
  };

  const handleTouchEnd = () => {
    inputManagerRef.current?.handleMouseUp();
  };

  return (
    <div className="relative w-full aspect-[12/7] max-w-[1200px] mx-auto bg-slate-950 rounded-2xl overflow-hidden shadow-2xl border border-slate-800">
      <canvas
        ref={canvasRef}
        width={1200}
        height={700}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="w-full h-full cursor-crosshair block select-none touch-none"
      />
    </div>
  );
};
