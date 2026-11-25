import { CelestialBody, Vector2D } from "./types";
import {
  calculateEnvironmentalForces,
  calculateGravityAcceleration,
  DEFAULT_OOB_TIME,
  getSpecialFieldTypeAt,
  isPositionOutOfBounds,
  MAX_VELOCITY,
  resolveBlackHoleTransit,
  updateCelestialBodies,
} from "./physics";

export interface TrajectoryPoint {
  x: number;
  y: number;
  isCollision: boolean;
  isInAtmosphere: boolean;
  isOutOfBounds?: boolean;
  isPortalBreak?: boolean;
  fieldType?: "none" | "atmo" | "vortex" | "wind" | "beam" | "ergosphere";
}

export interface PredictedPortalJump {
  from: Vector2D;
  to: Vector2D;
  pairLabel?: string;
}

export interface TrajectoryResult {
  points: TrajectoryPoint[];
  willCollide: boolean;
  collisionBody?: CelestialBody;
  portalJumps: PredictedPortalJump[];
  willTimeoutOob: boolean;
}

/**
 * Predicts the forward trajectory of the comet using fast numerical integration.
 * Accurately mirrors all real-space physics: gravity, atmospheric/ring drag,
 * cryo-vortex slipstreams, solar winds, rotating pulsar beams, orbiting bodies,
 * boosters, white-hole deflection, Black Hole -> White Hole wormholes, and 3.0s OOB limits.
 */
export function predictTrajectory(
  startPos: Vector2D,
  initialVel: Vector2D,
  bodies: CelestialBody[],
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
  G: number,
  maxSteps: number = 240,
  dt: number = 0.025,
  cometRadius: number = 6
): TrajectoryResult {
  const points: TrajectoryPoint[] = [];
  const portalJumps: PredictedPortalJump[] = [];

  // Lightweight shallow-cloned bodies so orbiting moons & pulsar beams step accurately
  const simBodies: CelestialBody[] = bodies.map((b) => ({
    ...b,
    pos: { x: b.pos.x, y: b.pos.y },
    orbitCenter: b.orbitCenter ? { x: b.orbitCenter.x, y: b.orbitCenter.y } : undefined,
  }));

  let px = startPos.x;
  let py = startPos.y;
  let vx = initialVel.x;
  let vy = initialVel.y;

  let willCollide = false;
  let collisionBody: CelestialBody | undefined;
  let willTimeoutOob = false;
  let oobTimer = 0;
  let portalCooldown = 0;
  const boosterCooldowns: Record<string, number> = {};
  const slingshotCooldowns: Record<string, number> = {};

  // Initial point at t = 0
  const initFieldType = getSpecialFieldTypeAt({ x: px, y: py }, simBodies);
  points.push({
    x: px,
    y: py,
    isCollision: false,
    isInAtmosphere: initFieldType !== "none",
    isOutOfBounds: isPositionOutOfBounds({ x: px, y: py }, bounds),
    fieldType: initFieldType,
  });

  for (let step = 1; step < maxSteps; step++) {
    // 1. Update dynamic bodies (orbiting moons & rotating pulsar beams)
    updateCelestialBodies(simBodies, dt);

    // 2. Decay cooldowns (mirrors stepCometPhysics)
    if (portalCooldown > 0) portalCooldown = Math.max(0, portalCooldown - dt);
    for (const k of Object.keys(boosterCooldowns)) {
      boosterCooldowns[k] = Math.max(0, boosterCooldowns[k] - dt);
      if (boosterCooldowns[k] <= 0) delete boosterCooldowns[k];
    }
    for (const k of Object.keys(slingshotCooldowns)) {
      slingshotCooldowns[k] = Math.max(0, slingshotCooldowns[k] - dt);
      if (slingshotCooldowns[k] <= 0) delete slingshotCooldowns[k];
    }

    // 3. Forward step (Velocity Verlet)
    const grav = calculateGravityAcceleration({ x: px, y: py }, simBodies, G);
    const env = calculateEnvironmentalForces({ x: px, y: py }, { x: vx, y: vy }, simBodies);

    const ax = grav.x + env.x;
    const ay = grav.y + env.y;

    px += vx * dt + 0.5 * ax * dt * dt;
    py += vy * dt + 0.5 * ay * dt * dt;

    const grav2 = calculateGravityAcceleration({ x: px, y: py }, simBodies, G);
    const env2 = calculateEnvironmentalForces({ x: px, y: py }, { x: vx, y: vy }, simBodies);

    vx += 0.5 * (ax + grav2.x + env2.x) * dt;
    vy += 0.5 * (ay + grav2.y + env2.y) * dt;

    const spd = Math.hypot(vx, vy);
    if (spd > MAX_VELOCITY) {
      vx = (vx / spd) * MAX_VELOCITY;
      vy = (vy / spd) * MAX_VELOCITY;
    }

    // 4. Out-of-bounds 3-second countdown tracking (mirrors checkCollisionsAndBounds)
    const outOfBounds = isPositionOutOfBounds({ x: px, y: py }, bounds);
    if (
      px < bounds.minX - 600 ||
      px > bounds.maxX + 600 ||
      py < bounds.minY - 600 ||
      py > bounds.maxY + 600
    ) {
      willTimeoutOob = true;
      break;
    }
    if (outOfBounds) {
      oobTimer += dt;
      if (oobTimer >= DEFAULT_OOB_TIME) {
        willTimeoutOob = true;
        break;
      }
    } else {
      oobTimer = 0;
    }

    // 5. Check collision & special body interactions (mirrors checkCollisionsAndBounds)
    let warpedThisStep = false;
    for (const body of simBodies) {
      const dx = body.pos.x - px;
      const dy = body.pos.y - py;
      const distSq = dx * dx + dy * dy;
      const collisionRadius = body.radius + cometRadius;

      if (body.type === "booster") {
        if (distSq < collisionRadius * collisionRadius) {
          const cd = boosterCooldowns[body.id] ?? 0;
          if (cd <= 0 && body.boostVelocity) {
            vx += body.boostVelocity.x;
            vy += body.boostVelocity.y;
            const bSpd = Math.hypot(vx, vy);
            if (bSpd > MAX_VELOCITY) {
              vx = (vx / bSpd) * MAX_VELOCITY;
              vy = (vy / bSpd) * MAX_VELOCITY;
            }
            boosterCooldowns[body.id] = 0.45;
          }
        }
        continue;
      }

      if (body.type === "black_hole") {
        const bhCaptureRadius = (body.linkedBodyId ? body.radius * 1.12 : body.radius) + cometRadius;
        if (distSq <= bhCaptureRadius * bhCaptureRadius) {
          if (portalCooldown <= 0) {
            const transit = resolveBlackHoleTransit(
              { x: px, y: py },
              { x: vx, y: vy },
              cometRadius,
              body,
              simBodies
            );
            if (transit) {
              portalJumps.push({
                from: transit.entryPos,
                to: transit.exitPos,
                pairLabel: body.pairLabel,
              });
              px = transit.exitPos.x;
              py = transit.exitPos.y;
              vx = transit.exitVel.x;
              vy = transit.exitVel.y;
              portalCooldown = 0.45;
              points.push({
                x: px,
                y: py,
                isCollision: false,
                isInAtmosphere: false,
                isOutOfBounds: isPositionOutOfBounds({ x: px, y: py }, bounds),
                isPortalBreak: true,
                fieldType: "none",
              });
              warpedThisStep = true;
              break;
            }
          } else {
            continue;
          }

          willCollide = true;
          collisionBody = body;
          points.push({
            x: px,
            y: py,
            isCollision: true,
            isInAtmosphere: false,
            isOutOfBounds: outOfBounds,
          });
          return { points, willCollide, collisionBody, portalJumps, willTimeoutOob };
        }

        // Penrose Photon-Sphere Slingshot Harvest
        const penroseRadius = body.radius * 2.15;
        if (body.ergosphereRadius && distSq <= penroseRadius * penroseRadius) {
          const cd = slingshotCooldowns[body.id] ?? 0;
          if (cd <= 0) {
            const rDist = Math.max(0.001, Math.sqrt(distSq));
            const rx = -dx;
            const ry = -dy;
            const dir = body.spinDirection ?? 1;
            const tx = (-ry / rDist) * dir;
            const ty = (rx / rDist) * dir;
            const cSpd = Math.hypot(vx, vy);
            const vDotT = cSpd > 1 ? (vx * tx + vy * ty) / cSpd : 0;
            if (vDotT > 0.35 && cSpd > 70) {
              const boostedSpeed = Math.min(MAX_VELOCITY, cSpd * 1.14);
              const scale = boostedSpeed / cSpd;
              vx *= scale;
              vy *= scale;
              slingshotCooldowns[body.id] = 1.6;
            }
          }
        }
        continue;
      }

      if (distSq <= collisionRadius * collisionRadius) {
        // White Hole outward elastic deflection
        if (body.type === "white_hole") {
          const dist = Math.sqrt(distSq);
          const nx = dist > 0.001 ? -dx / dist : 0;
          const ny = dist > 0.001 ? -dy / dist : -1;
          const safeDist = collisionRadius + 4;
          px = body.pos.x + nx * safeDist;
          py = body.pos.y + ny * safeDist;
          const radialSpeed = vx * nx + vy * ny;
          if (radialSpeed < 140) {
            const pushDelta = 140 - radialSpeed;
            vx += nx * pushDelta;
            vy += ny * pushDelta;
          }
          continue;
        }

        willCollide = true;
        collisionBody = body;
        points.push({
          x: px,
          y: py,
          isCollision: true,
          isInAtmosphere: false,
          isOutOfBounds: outOfBounds,
        });
        return { points, willCollide, collisionBody, portalJumps, willTimeoutOob };
      }
    }

    if (!warpedThisStep) {
      const fieldType = getSpecialFieldTypeAt({ x: px, y: py }, simBodies);
      points.push({
        x: px,
        y: py,
        isCollision: false,
        isInAtmosphere: fieldType !== "none",
        isOutOfBounds: outOfBounds,
        fieldType,
      });
    }
  }

  return { points, willCollide, collisionBody, portalJumps, willTimeoutOob };
}
