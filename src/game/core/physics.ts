import { CelestialBody, CometEntity, FuelCheckpoint, GoalEntity, Vector2D } from "./types";

export const DEFAULT_G = 1200; // Gravitational constant tuned for 2D screen space
export const MIN_DISTANCE_SQ = 16; // Softening parameter to avoid division by zero
export const MAX_VELOCITY = 1200; // Speed clamp to prevent tunneling
export const DEFAULT_OOB_TIME = 3.0; // Seconds allowed outside visible sector bounds before failing

export interface WormholeTransitResult {
  entryBody: CelestialBody;
  exitBody: CelestialBody;
  entryPos: Vector2D;
  exitPos: Vector2D;
  exitVel: Vector2D;
}

export interface PhysicsCallbacks {
  onPortalTransit?: (transit: WormholeTransitResult) => void;
  onBoosterHit?: (body: CelestialBody) => void;
  onWhiteHoleDeflect?: (body: CelestialBody) => void;
  onPenroseSlingshot?: (body: CelestialBody, addedFuel: number) => void;
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Checks whether a world-space coordinate is outside the active sector bounds.
 */
export function isPositionOutOfBounds(
  pos: Vector2D,
  bounds: { minX: number; maxX: number; minY: number; maxY: number }
): boolean {
  return (
    pos.x < bounds.minX ||
    pos.x > bounds.maxX ||
    pos.y < bounds.minY ||
    pos.y > bounds.maxY
  );
}

/**
 * Calculates net gravitational acceleration from all celestial bodies acting on a position.
 * Positive mass attracts; negative mass (white holes, dark anomalies) repels.
 */
export function calculateGravityAcceleration(
  pos: Vector2D,
  bodies: CelestialBody[],
  G: number = DEFAULT_G
): Vector2D {
  let ax = 0;
  let ay = 0;

  for (const body of bodies) {
    if (body.mass === 0) continue;

    const dx = body.pos.x - pos.x;
    const dy = body.pos.y - pos.y;
    const distSq = dx * dx + dy * dy;

    if (distSq < MIN_DISTANCE_SQ) continue;

    const dist = Math.sqrt(distSq);

    if (body.type === "black_hole") {
      // Smooth Paczyński-Wiita pseudo-Newtonian relativistic gravity well
      const rs = body.radius * 0.42;
      const effDist = Math.max(body.radius * 0.65, dist - rs);
      const accelMag = (G * body.mass) / (effDist * effDist);
      ax += (dx / dist) * accelMag;
      ay += (dy / dist) * accelMag;
      continue;
    }

    // F = G * (m1 * m2) / r^2 => a = G * m_body / r^2
    // If mass is negative, force naturally repels!
    const accelMag = (G * body.mass) / distSq;

    // Unit direction towards body
    ax += (dx / dist) * accelMag;
    ay += (dy / dist) * accelMag;
  }

  return { x: ax, y: ay };
}

/**
 * Calculates atmospheric drag deceleration if inside a body's atmosphere or planetary ring band.
 */
export function calculateAtmosphericDrag(
  pos: Vector2D,
  vel: Vector2D,
  bodies: CelestialBody[]
): Vector2D {
  let dragX = 0;
  let dragY = 0;

  const speedSq = vel.x * vel.x + vel.y * vel.y;
  if (speedSq < 0.001) return { x: 0, y: 0 };
  const speed = Math.sqrt(speedSq);

  for (const body of bodies) {
    const dx = body.pos.x - pos.x;
    const dy = body.pos.y - pos.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    // Planetary atmosphere drag
    if (body.atmosphereRadius && body.atmosphereDrag && dist < body.atmosphereRadius && dist > body.radius) {
      const depth = 1 - (dist - body.radius) / (body.atmosphereRadius - body.radius);
      const density = Math.pow(Math.max(0, Math.min(1, depth)), 1.5);
      const dragMag = 0.5 * body.atmosphereDrag * density * speedSq;

      dragX -= (vel.x / speed) * dragMag;
      dragY -= (vel.y / speed) * dragMag;
    }

    // Ringed Gas Giant icy debris micro-drag inside ring plane
    if (
      body.ringInnerRadius &&
      body.ringOuterRadius &&
      body.ringDrag &&
      dist >= body.ringInnerRadius &&
      dist <= body.ringOuterRadius
    ) {
      const ringCenter = (body.ringInnerRadius + body.ringOuterRadius) * 0.5;
      const halfBand = Math.max(1, (body.ringOuterRadius - body.ringInnerRadius) * 0.5);
      const bandProfile = Math.max(0, 1 - Math.abs(dist - ringCenter) / halfBand);
      const ringDragMag = 0.5 * body.ringDrag * (0.4 + 0.6 * bandProfile) * speedSq;

      dragX -= (vel.x / speed) * ringDragMag;
      dragY -= (vel.y / speed) * ringDragMag;
    }
  }

  return { x: dragX, y: dragY };
}

/**
 * Calculates non-gravitational real-space environmental forces:
 * - Ice Giant cryo-vortex tangential slipstream
 * - Red Giant outward solar wind pressure
 * - Pulsar sweeping relativistic radiation pressure beams
 */
export function calculateEnvironmentalForces(
  pos: Vector2D,
  vel: Vector2D,
  bodies: CelestialBody[]
): Vector2D {
  const drag = calculateAtmosphericDrag(pos, vel, bodies);
  let fx = drag.x;
  let fy = drag.y;

  for (const body of bodies) {
    const rx = pos.x - body.pos.x; // Outward vector from body center to comet
    const ry = pos.y - body.pos.y;
    const distSq = rx * rx + ry * ry;
    if (distSq < MIN_DISTANCE_SQ) continue;
    const dist = Math.sqrt(distSq);
    const ux = rx / dist;
    const uy = ry / dist;

    // 1. Ice Giant Cryo-Vortex Slipstream (tangential acceleration)
    if (
      body.type === "ice_giant" &&
      body.atmosphereRadius &&
      body.swirlForce &&
      dist < body.atmosphereRadius &&
      dist > body.radius
    ) {
      const falloff = Math.max(
        0,
        Math.min(1, 1 - (dist - body.radius) / (body.atmosphereRadius - body.radius))
      );
      const dir = body.swirlDirection ?? 1;
      // Tangent unit vector perpendicular to outward radial vector
      const tx = -uy * dir;
      const ty = ux * dir;
      const swirlMag = body.swirlForce * (0.35 + 0.65 * falloff);
      fx += tx * swirlMag;
      fy += ty * swirlMag;
    }

    // 2. Red Giant Outward Solar Wind Pressure
    if (
      body.windRadius &&
      body.windForce &&
      dist < body.windRadius &&
      dist > body.radius
    ) {
      const depth = Math.max(
        0,
        Math.min(1, 1 - (dist - body.radius) / (body.windRadius - body.radius))
      );
      const windMag = body.windForce * Math.pow(depth, 1.15);
      fx += ux * windMag;
      fy += uy * windMag;
    }

    // 3. Pulsar Twin Sweeping Relativistic Radiation Beams
    if (
      body.type === "pulsar" &&
      body.beamAngle !== undefined &&
      body.beamRange &&
      body.beamPushAccel &&
      dist > body.radius &&
      dist <= body.beamRange
    ) {
      const halfWidth = body.beamHalfWidth ?? 0.2;
      const cometAngle = Math.atan2(ry, rx);
      const diff1 = Math.abs(normalizeAngle(cometAngle - body.beamAngle));
      const diff2 = Math.abs(normalizeAngle(cometAngle - (body.beamAngle + Math.PI)));
      const minDiff = Math.min(diff1, diff2);

      if (minDiff <= halfWidth) {
        const radialFalloff = Math.max(
          0,
          1 - (dist - body.radius) / (body.beamRange - body.radius)
        );
        const beamProfile = Math.cos((minDiff / halfWidth) * (Math.PI * 0.5));
        const pushMag = body.beamPushAccel * (0.3 + 0.7 * radialFalloff) * beamProfile;
        fx += ux * pushMag;
        fy += uy * pushMag;
      }
    }

    // 4. Kerr Black Hole Ergosphere Frame-Dragging (Lense-Thirring Spin)
    if (
      body.type === "black_hole" &&
      body.ergosphereRadius &&
      body.frameDragForce &&
      dist < body.ergosphereRadius &&
      dist > body.radius
    ) {
      const depth = Math.max(
        0,
        Math.min(1, 1 - (dist - body.radius) / (body.ergosphereRadius - body.radius))
      );
      const dir = body.spinDirection ?? 1;
      const tx = -uy * dir;
      const ty = ux * dir;
      const speed = Math.hypot(vel.x, vel.y);
      const vDotT = speed > 1 ? (vel.x * tx + vel.y * ty) / speed : 0;

      if (vDotT > 0) {
        // Prograde skim: strong tangential Penrose boost + gentle centrifugal stabilization
        const dragMag = body.frameDragForce * (0.45 + 0.85 * depth * depth);
        fx += tx * dragMag;
        fy += ty * dragMag;
        const stabMag = 0.18 * body.frameDragForce * depth * vDotT;
        fx += ux * stabMag;
        fy += uy * stabMag;
      } else {
        // Retrograde skim: tangential shear + gentle inward tidal pull
        const dragMag = 0.65 * body.frameDragForce * depth;
        fx += tx * dragMag;
        fy += ty * dragMag;
        const tidalMag = -0.14 * body.frameDragForce * depth;
        fx += ux * tidalMag;
        fy += uy * tidalMag;
      }
    }
  }

  return { x: fx, y: fy };
}

/**
 * Checks if a position lies inside an active atmospheric/vortex/wind/beam/ergosphere field for HUD/trajectory cues.
 */
export function getSpecialFieldTypeAt(
  pos: Vector2D,
  bodies: CelestialBody[]
): "none" | "atmo" | "vortex" | "wind" | "beam" | "ergosphere" {
  for (const body of bodies) {
    const rx = pos.x - body.pos.x;
    const ry = pos.y - body.pos.y;
    const dist = Math.sqrt(rx * rx + ry * ry);
    if (dist <= body.radius) continue;

    if (body.type === "black_hole" && body.ergosphereRadius && dist < body.ergosphereRadius) {
      return "ergosphere";
    }

    if (
      body.type === "pulsar" &&
      body.beamAngle !== undefined &&
      body.beamRange &&
      dist <= body.beamRange
    ) {
      const halfWidth = body.beamHalfWidth ?? 0.2;
      const cometAngle = Math.atan2(ry, rx);
      const diff1 = Math.abs(normalizeAngle(cometAngle - body.beamAngle));
      const diff2 = Math.abs(normalizeAngle(cometAngle - (body.beamAngle + Math.PI)));
      if (Math.min(diff1, diff2) <= halfWidth) return "beam";
    }

    if (body.type === "ice_giant" && body.atmosphereRadius && dist < body.atmosphereRadius) {
      return "vortex";
    }

    if (body.windRadius && dist < body.windRadius) {
      return "wind";
    }

    if (body.atmosphereRadius && body.atmosphereDrag && dist < body.atmosphereRadius) {
      return "atmo";
    }
  }

  return "none";
}

/**
 * Computes Black Hole -> White Hole Einstein-Rosen wormhole transit exit kinematics.
 * Returns null if the black hole has no valid linked white hole.
 */
export function resolveBlackHoleTransit(
  pos: Vector2D,
  vel: Vector2D,
  cometRadius: number,
  blackHole: CelestialBody,
  bodies: CelestialBody[]
): WormholeTransitResult | null {
  if (!blackHole.linkedBodyId) return null;
  const exitBody = bodies.find(
    (b) => b.id === blackHole.linkedBodyId && b.type === "white_hole"
  );
  if (!exitBody) return null;

  const speed = Math.sqrt(vel.x * vel.x + vel.y * vel.y);
  let dirX = 0;
  let dirY = -1;

  if (speed > 5) {
    dirX = vel.x / speed;
    dirY = vel.y / speed;
  } else {
    const dx = pos.x - blackHole.pos.x;
    const dy = pos.y - blackHole.pos.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > 0.001) {
      dirX = dx / d;
      dirY = dy / d;
    }
  }

  // Optional deterministic rotation offset on exit
  if (exitBody.exitAngleOffset && exitBody.exitAngleOffset !== 0) {
    const c = Math.cos(exitBody.exitAngleOffset);
    const s = Math.sin(exitBody.exitAngleOffset);
    const rx = dirX * c - dirY * s;
    const ry = dirX * s + dirY * c;
    dirX = rx;
    dirY = ry;
  }

  const speedMult = exitBody.exitSpeedMultiplier ?? 1.16;
  const exitSpeed = Math.min(MAX_VELOCITY, Math.max(210, speed * speedMult));
  const exitOffset = exitBody.radius + cometRadius + 12;

  return {
    entryBody: blackHole,
    exitBody,
    entryPos: { x: pos.x, y: pos.y },
    exitPos: {
      x: exitBody.pos.x + dirX * exitOffset,
      y: exitBody.pos.y + dirY * exitOffset,
    },
    exitVel: {
      x: dirX * exitSpeed,
      y: dirY * exitSpeed,
    },
  };
}

/**
 * Updates positions of orbiting planetoids/binary dwarfs and rotates pulsar beams.
 */
export function updateCelestialBodies(bodies: CelestialBody[], dt: number): void {
  for (const body of bodies) {
    if (
      body.orbitCenter &&
      body.orbitRadius !== undefined &&
      body.orbitSpeed !== undefined &&
      body.orbitAngle !== undefined
    ) {
      body.orbitAngle += body.orbitSpeed * dt;
      body.pos.x = body.orbitCenter.x + Math.cos(body.orbitAngle) * body.orbitRadius;
      body.pos.y = body.orbitCenter.y + Math.sin(body.orbitAngle) * body.orbitRadius;

      // Update velocity vector tangent to orbit
      body.vel = {
        x: -Math.sin(body.orbitAngle) * body.orbitRadius * body.orbitSpeed,
        y: Math.cos(body.orbitAngle) * body.orbitRadius * body.orbitSpeed,
      };
    }

    if (body.type === "pulsar" && body.beamRotationSpeed !== undefined) {
      body.beamAngle = (body.beamAngle ?? 0) + body.beamRotationSpeed * dt;
    }
  }
}

/**
 * Step comet physics using Velocity Verlet integration for stable orbital mechanics.
 */
export function stepCometPhysics(
  comet: CometEntity,
  bodies: CelestialBody[],
  thrustAccel: Vector2D,
  dt: number,
  G: number = DEFAULT_G
): void {
  if (comet.state !== "flying") return;

  // Decay portal, slingshot & booster cooldowns
  if (comet.portalCooldown && comet.portalCooldown > 0) {
    comet.portalCooldown = Math.max(0, comet.portalCooldown - dt);
  }
  if (comet.boosterCooldowns) {
    for (const key of Object.keys(comet.boosterCooldowns)) {
      comet.boosterCooldowns[key] = Math.max(0, comet.boosterCooldowns[key] - dt);
      if (comet.boosterCooldowns[key] <= 0) {
        delete comet.boosterCooldowns[key];
      }
    }
  }
  if (comet.slingshotCooldowns) {
    for (const key of Object.keys(comet.slingshotCooldowns)) {
      comet.slingshotCooldowns[key] = Math.max(0, comet.slingshotCooldowns[key] - dt);
      if (comet.slingshotCooldowns[key] <= 0) {
        delete comet.slingshotCooldowns[key];
      }
    }
  }

  // 1. Current acceleration
  const gravA1 = calculateGravityAcceleration(comet.pos, bodies, G);
  const envA1 = calculateEnvironmentalForces(comet.pos, comet.vel, bodies);
  const ax1 = gravA1.x + envA1.x + thrustAccel.x;
  const ay1 = gravA1.y + envA1.y + thrustAccel.y;

  // 2. Position update (half-step)
  comet.pos.x += comet.vel.x * dt + 0.5 * ax1 * dt * dt;
  comet.pos.y += comet.vel.y * dt + 0.5 * ay1 * dt * dt;

  // 3. New acceleration at new position
  const gravA2 = calculateGravityAcceleration(comet.pos, bodies, G);
  const envA2 = calculateEnvironmentalForces(comet.pos, comet.vel, bodies);
  const ax2 = gravA2.x + envA2.x + thrustAccel.x;
  const ay2 = gravA2.y + envA2.y + thrustAccel.y;

  // 4. Velocity update
  comet.vel.x += 0.5 * (ax1 + ax2) * dt;
  comet.vel.y += 0.5 * (ay1 + ay2) * dt;

  // Clamp speed to prevent crazy physics escapes
  const speed = Math.sqrt(comet.vel.x * comet.vel.x + comet.vel.y * comet.vel.y);
  if (speed > MAX_VELOCITY) {
    comet.vel.x = (comet.vel.x / speed) * MAX_VELOCITY;
    comet.vel.y = (comet.vel.y / speed) * MAX_VELOCITY;
  }

  comet.flightTime += dt;

  // Record trail
  comet.trail.unshift({
    x: comet.pos.x,
    y: comet.pos.y,
    alpha: 1.0,
    size: comet.radius * 0.9,
  });

  if (comet.trail.length > 150) {
    comet.trail.pop();
  }

  // Decay trail
  for (const t of comet.trail) {
    t.alpha = Math.max(0, t.alpha - dt * 0.7);
  }
}

/**
 * Checks collisions with celestial bodies, wormhole transits, white-hole repulsion,
 * boosters, and the 3-second out-of-bounds recovery countdown.
 */
export function checkCollisionsAndBounds(
  comet: CometEntity,
  bodies: CelestialBody[],
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
  dt: number = 0.016,
  callbacks?: PhysicsCallbacks
): void {
  if (comet.state !== "flying") return;

  // 1. Out of bounds 3-second recovery timer + hard deep-space escape safety cap
  const hardMargin = 1400;
  if (
    comet.pos.x < bounds.minX - hardMargin ||
    comet.pos.x > bounds.maxX + hardMargin ||
    comet.pos.y < bounds.minY - hardMargin ||
    comet.pos.y > bounds.maxY + hardMargin
  ) {
    comet.state = "out_of_bounds";
    comet.outOfBoundsTimer = comet.maxOutOfBoundsTime || DEFAULT_OOB_TIME;
    comet.crashReason = "Signal Lost — Deep Space Escape";
    return;
  }

  if (isPositionOutOfBounds(comet.pos, bounds)) {
    comet.outOfBoundsTimer = (comet.outOfBoundsTimer || 0) + dt;
    const limit = comet.maxOutOfBoundsTime || DEFAULT_OOB_TIME;
    if (comet.outOfBoundsTimer >= limit) {
      comet.state = "out_of_bounds";
      comet.crashReason = "Signal Lost — Out of Sector Bounds";
      return;
    }
  } else {
    comet.outOfBoundsTimer = 0;
  }

  // 2. Collision & special interactions with celestial bodies
  for (const body of bodies) {
    const dx = body.pos.x - comet.pos.x;
    const dy = body.pos.y - comet.pos.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    // Booster special behavior (with per-body cooldown so it applies once per pass)
    if (body.type === "booster") {
      if (dist < body.radius + comet.radius) {
        const cd = comet.boosterCooldowns?.[body.id] ?? 0;
        if (cd <= 0 && body.boostVelocity) {
          comet.vel.x += body.boostVelocity.x;
          comet.vel.y += body.boostVelocity.y;
          const spd = Math.hypot(comet.vel.x, comet.vel.y);
          if (spd > MAX_VELOCITY) {
            comet.vel.x = (comet.vel.x / spd) * MAX_VELOCITY;
            comet.vel.y = (comet.vel.y / spd) * MAX_VELOCITY;
          }
          if (!comet.boosterCooldowns) comet.boosterCooldowns = {};
          comet.boosterCooldowns[body.id] = 0.45;
          callbacks?.onBoosterHit?.(body);
        }
      }
      continue;
    }

    // Black Hole capture (linked wormhole) & Kerr Penrose Photon-Sphere Slingshot Harvest
    if (body.type === "black_hole") {
      const bhCaptureRadius = (body.linkedBodyId ? body.radius * 1.12 : body.radius) + comet.radius;
      if (dist <= bhCaptureRadius) {
        if ((comet.portalCooldown ?? 0) <= 0) {
          const transit = resolveBlackHoleTransit(
            comet.pos,
            comet.vel,
            comet.radius,
            body,
            bodies
          );
          if (transit) {
            comet.pos.x = transit.exitPos.x;
            comet.pos.y = transit.exitPos.y;
            comet.vel.x = transit.exitVel.x;
            comet.vel.y = transit.exitVel.y;
            comet.portalCooldown = 0.45;
            comet.fuel = Math.min(comet.maxFuel, comet.fuel + 12);

            // Break trail ribbon cleanly across wormhole jump
            comet.trail.unshift({
              x: comet.pos.x,
              y: comet.pos.y,
              alpha: 1.0,
              size: comet.radius * 0.9,
              isBreak: true,
            });

            callbacks?.onPortalTransit?.(transit);
            return;
          }
        } else {
          // Within brief portal immunity window, skip lethal check
          continue;
        }

        comet.state = "crashed";
        comet.crashReason = `Consumed by Singularity ${body.name}`;
        return;
      }

      // Penrose Photon-Sphere Slingshot Harvest: prograde skim near event horizon
      if (body.ergosphereRadius && dist <= body.radius * 2.15) {
        const cd = comet.slingshotCooldowns?.[body.id] ?? 0;
        if (cd <= 0) {
          const rx = -dx;
          const ry = -dy;
          const rDist = Math.max(0.001, dist);
          const dir = body.spinDirection ?? 1;
          const tx = (-ry / rDist) * dir;
          const ty = (rx / rDist) * dir;
          const speed = Math.hypot(comet.vel.x, comet.vel.y);
          const vDotT = speed > 1 ? (comet.vel.x * tx + comet.vel.y * ty) / speed : 0;

          if (vDotT > 0.35 && speed > 70) {
            const boostedSpeed = Math.min(MAX_VELOCITY, speed * 1.14);
            const scale = boostedSpeed / speed;
            comet.vel.x *= scale;
            comet.vel.y *= scale;

            const prevFuel = comet.fuel;
            comet.fuel = Math.min(comet.maxFuel, comet.fuel + 20);
            const addedFuel = Math.round(comet.fuel - prevFuel);

            if (!comet.slingshotCooldowns) comet.slingshotCooldowns = {};
            comet.slingshotCooldowns[body.id] = 1.6;
            callbacks?.onPenroseSlingshot?.(body, addedFuel);
          }
        }
      }
      continue;
    }

    if (dist <= body.radius + comet.radius) {
      // White Hole: nothing can enter from outside — elastically deflects comet outward
      if (body.type === "white_hole") {
        const nx = dist > 0.001 ? -dx / dist : 0;
        const ny = dist > 0.001 ? -dy / dist : -1;
        const safeDist = body.radius + comet.radius + 4;
        comet.pos.x = body.pos.x + nx * safeDist;
        comet.pos.y = body.pos.y + ny * safeDist;

        const radialSpeed = comet.vel.x * nx + comet.vel.y * ny;
        if (radialSpeed < 140) {
          const pushDelta = 140 - radialSpeed;
          comet.vel.x += nx * pushDelta;
          comet.vel.y += ny * pushDelta;
        }
        callbacks?.onWhiteHoleDeflect?.(body);
        continue;
      }

      comet.state = "crashed";
      if (body.type === "neutron" || body.type === "pulsar") {
        comet.crashReason = `Crushed by ${body.name}`;
      } else if (body.type === "sun" || body.type === "red_giant" || body.type === "negative_sun") {
        comet.crashReason = `Incinerated by ${body.name}`;
      } else {
        comet.crashReason = `Collided with ${body.name}`;
      }
      return;
    }
  }
}

/**
 * Evaluates optional anytime-collectible Fuel Checkpoints.
 * Restores thruster fuel up to maxFuel and marks the checkpoint depleted for this player.
 */
export function evaluateFuelCheckpoints(
  comet: CometEntity,
  fuelCheckpoints: FuelCheckpoint[],
  onFuelCollected?: (checkpoint: FuelCheckpoint, addedFuel: number) => void
): void {
  if (comet.state !== "flying") return;

  for (const cp of fuelCheckpoints) {
    if (cp.collected) continue;

    const dx = cp.pos.x - comet.pos.x;
    const dy = cp.pos.y - comet.pos.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist <= cp.radius + comet.radius) {
      cp.collected = true;
      cp.collectedTime = typeof performance !== "undefined" ? performance.now() : Date.now();
      const prevFuel = comet.fuel;
      comet.fuel = Math.min(comet.maxFuel, comet.fuel + cp.fuelAmount);
      const added = Math.round(comet.fuel - prevFuel);
      if (onFuelCollected) {
        onFuelCollected(cp, added);
      }
    }
  }
}

/**
 * Evaluates goal conditions (Direction gates, Orbits, Stars, Sequential Checkpoints).
 */
export function evaluateGoals(
  comet: CometEntity,
  bodies: CelestialBody[],
  goals: GoalEntity[],
  dt: number,
  onCheckpointReached?: (goal: GoalEntity) => void
): boolean {
  if (comet.state !== "flying") return false;

  // Check if goals have explicit sequential order (0, 1, 2...)
  const hasOrdering = goals.some((g) => typeof g.order === "number");

  const candidates = hasOrdering
    ? goals
        .slice()
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .filter((g) => !g.completed)
        .slice(0, 1) // Only test the NEXT active checkpoint in sequence!
    : goals.filter((g) => !g.completed);

  for (const goal of candidates) {
    const dx = goal.pos.x - comet.pos.x;
    const dy = goal.pos.y - comet.pos.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    let reached = false;

    if (goal.type === "star" || goal.type === "target" || goal.type === "checkpoint") {
      if (dist <= goal.radius + comet.radius) {
        reached = true;
      }
    } else if (goal.type === "direction") {
      if (dist <= goal.radius + comet.radius) {
        if (goal.requiredDirection) {
          const speed = Math.sqrt(comet.vel.x * comet.vel.x + comet.vel.y * comet.vel.y);
          if (speed > 10) {
            const vx = comet.vel.x / speed;
            const vy = comet.vel.y / speed;
            const dot = vx * goal.requiredDirection.x + vy * goal.requiredDirection.y;
            const tol = Math.cos(goal.toleranceAngle || Math.PI / 4);

            if (dot >= tol) {
              reached = true;
            }
          }
        } else {
          reached = true;
        }
      }
    } else if (goal.type === "orbit") {
      if (goal.targetBodyId) {
        const targetBody = bodies.find((b) => b.id === goal.targetBodyId);
        if (targetBody) {
          const bodyDx = targetBody.pos.x - comet.pos.x;
          const bodyDy = targetBody.pos.y - comet.pos.y;
          const bodyDist = Math.sqrt(bodyDx * bodyDx + bodyDy * bodyDy);
          const alt = bodyDist - targetBody.radius;
          const targetAlt = goal.targetAltitude || 120;

          // Check if within acceptable altitude band
          if (Math.abs(alt - targetAlt) < 40) {
            goal.currentOrbitTime = (goal.currentOrbitTime || 0) + dt;
            if (goal.currentOrbitTime >= (goal.requiredOrbitTime || 3.0)) {
              reached = true;
            }
          } else {
            goal.currentOrbitTime = Math.max(0, (goal.currentOrbitTime || 0) - dt * 0.5);
          }
        }
      }
    }

    if (reached) {
      goal.completed = true;
      goal.completedTime = typeof performance !== "undefined" ? performance.now() : Date.now();
      if (onCheckpointReached) {
        onCheckpointReached(goal);
      }
    }
  }

  // Check if all goals completed
  const allComplete = goals.length > 0 && goals.every((g) => g.completed);
  if (allComplete) {
    comet.state = "goal_reached";
    return true;
  }

  return false;
}
