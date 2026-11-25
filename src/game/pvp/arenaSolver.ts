import {
  CelestialBody,
  CometEntity,
  FuelCheckpoint,
  GoalEntity,
  Vector2D,
} from "../core/types";
import {
  checkCollisionsAndBounds,
  DEFAULT_OOB_TIME,
  evaluateFuelCheckpoints,
  evaluateGoals,
  getSpecialFieldTypeAt,
  isPositionOutOfBounds,
  stepCometPhysics,
  updateCelestialBodies,
} from "../core/physics";

export interface LaunchZone {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface BoundsBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface PathSamplePoint {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  arcLen: number;
  afterWarp: boolean;
}

export interface GoldenPathSolution {
  launchPos: Vector2D;
  launchAngle: number;
  launchSpeed: number;
  points: PathSamplePoint[];
  totalArcLen: number;
  totalCurvatureRad: number;
  usedWormhole: boolean;
  usedPenroseSlingshot: boolean;
  distinctBodiesInteracted: number;
  warpStepIndex: number; // -1 if no warp
  specialFieldSteps: number;
  minBodyClearance: number;
  robustnessScore: number;
  score: number;
}

export interface SolverPlacementResult {
  checkpoints: GoalEntity[];
  fuelCheckpoints: FuelCheckpoint[];
  solution: GoldenPathSolution;
}

function dist(a: Vector2D, b: Vector2D): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function isInsideZone(pos: Vector2D, zone: LaunchZone, pad: number = 0): boolean {
  return (
    pos.x >= zone.minX - pad &&
    pos.x <= zone.maxX + pad &&
    pos.y >= zone.minY - pad &&
    pos.y <= zone.maxY + pad
  );
}

function isInsideSafeInterior(pos: Vector2D, bounds: BoundsBox, margin: number = 46): boolean {
  return (
    pos.x >= bounds.minX + margin &&
    pos.x <= bounds.maxX - margin &&
    pos.y >= bounds.minY + margin &&
    pos.y <= bounds.maxY - margin
  );
}

/**
 * Checks whether a candidate checkpoint / fuel pod position is safely clear of
 * every celestial body core (including orbiting body paths), the launch zone,
 * and already-placed markers.
 */
export function isSpotClearOfBodies(
  pos: Vector2D,
  markerRadius: number,
  bodies: CelestialBody[],
  launchZone: LaunchZone,
  bounds: BoundsBox,
  existingMarkers: Array<{ pos: Vector2D; radius: number }> = [],
  minMarkerSpacing: number = 72
): boolean {
  if (!isInsideSafeInterior(pos, bounds, Math.max(44, markerRadius + 14))) {
    return false;
  }
  if (isInsideZone(pos, launchZone, markerRadius + 16)) {
    return false;
  }

  for (const b of bodies) {
    if (b.type === "booster") continue;
    const minClear = b.radius + markerRadius + 14;
    if (dist(pos, b.pos) < minClear) {
      return false;
    }
    // Also ensure orbiting bodies don't permanently sit on top of the gate center
    if (b.orbitCenter && b.orbitRadius !== undefined) {
      const distToOrbitCenter = dist(pos, b.orbitCenter);
      if (Math.abs(distToOrbitCenter - b.orbitRadius) < b.radius + 6) {
        return false;
      }
    }
  }

  for (const m of existingMarkers) {
    if (dist(pos, m.pos) < Math.max(minMarkerSpacing, m.radius + markerRadius + 24)) {
      return false;
    }
  }

  return true;
}

/**
 * Simulates a single ballistic launch from inside launchZone using the exact
 * game physics engine and returns detailed trajectory telemetry.
 */
function simulateCandidateLaunch(
  launchPos: Vector2D,
  angle: number,
  speed: number,
  bodiesTemplate: CelestialBody[],
  bounds: BoundsBox,
  G: number,
  maxSimTime: number = 6.2,
  dt: number = 0.025
): {
  survived: boolean;
  points: PathSamplePoint[];
  totalArcLen: number;
  totalCurvatureRad: number;
  usedWormhole: boolean;
  usedPenroseSlingshot: boolean;
  distinctBodiesInteracted: number;
  warpStepIndex: number;
  specialFieldSteps: number;
  minBodyClearance: number;
  everLeftBounds: boolean;
} {
  const bodies: CelestialBody[] = bodiesTemplate.map((b) => ({
    ...b,
    pos: { x: b.pos.x, y: b.pos.y },
    orbitCenter: b.orbitCenter ? { x: b.orbitCenter.x, y: b.orbitCenter.y } : undefined,
  }));

  const comet: CometEntity = {
    pos: { x: launchPos.x, y: launchPos.y },
    vel: { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed },
    mass: 1.0,
    radius: 6,
    fuel: 100,
    maxFuel: 100,
    state: "flying",
    flightTime: 0,
    trail: [],
    sparks: [],
    portalCooldown: 0,
    boosterCooldowns: {},
    slingshotCooldowns: {},
    outOfBoundsTimer: 0,
    maxOutOfBoundsTime: DEFAULT_OOB_TIME,
  };

  const points: PathSamplePoint[] = [];
  let totalArcLen = 0;
  let totalCurvatureRad = 0;
  let prevHeading = Math.atan2(comet.vel.y, comet.vel.x);
  let usedWormhole = false;
  let usedPenroseSlingshot = false;
  let warpStepIndex = -1;
  let specialFieldSteps = 0;
  let minBodyClearance = 9999;
  let everLeftBounds = false;
  const interactedBodyIds = new Set<string>();

  const steps = Math.floor(maxSimTime / dt);
  const zeroThrust: Vector2D = { x: 0, y: 0 };

  for (let i = 0; i < steps; i++) {
    const prevX = comet.pos.x;
    const prevY = comet.pos.y;

    updateCelestialBodies(bodies, dt);
    stepCometPhysics(comet, bodies, zeroThrust, dt, G);
    // Keep trail empty during fast solver search to avoid GC overhead
    comet.trail.length = 0;

    let warpedNow = false;
    checkCollisionsAndBounds(comet, bodies, bounds, dt, {
      onPortalTransit: (transit) => {
        warpedNow = true;
        interactedBodyIds.add(transit.entryBody.id);
        interactedBodyIds.add(transit.exitBody.id);
        if (!usedWormhole) {
          usedWormhole = true;
          warpStepIndex = points.length;
        }
      },
      onPenroseSlingshot: (body) => {
        usedPenroseSlingshot = true;
        interactedBodyIds.add(body.id);
      },
      onBoosterHit: (body) => {
        interactedBodyIds.add(body.id);
      },
    });

    if (comet.state !== "flying") {
      // Crashed or timed out OOB
      // If we already traveled a rich interior path before exiting bounds much later,
      // allow slicing up to the safe interior portion only if it exited OOB (not crashed early)
      const survived = comet.state === "out_of_bounds" && totalArcLen >= 420;
      return {
        survived,
        points,
        totalArcLen,
        totalCurvatureRad,
        usedWormhole,
        usedPenroseSlingshot,
        distinctBodiesInteracted: interactedBodyIds.size,
        warpStepIndex,
        specialFieldSteps,
        minBodyClearance,
        everLeftBounds: true,
      };
    }

    if (isPositionOutOfBounds(comet.pos, bounds)) {
      everLeftBounds = true;
    }

    if (!warpedNow) {
      const segLen = Math.hypot(comet.pos.x - prevX, comet.pos.y - prevY);
      totalArcLen += segLen;

      const heading = Math.atan2(comet.vel.y, comet.vel.x);
      let dHeading = heading - prevHeading;
      while (dHeading > Math.PI) dHeading -= Math.PI * 2;
      while (dHeading < -Math.PI) dHeading += Math.PI * 2;
      totalCurvatureRad += Math.abs(dHeading);
      prevHeading = heading;
    } else {
      prevHeading = Math.atan2(comet.vel.y, comet.vel.x);
    }

    if (getSpecialFieldTypeAt(comet.pos, bodies) !== "none") {
      specialFieldSteps++;
    }

    for (const b of bodies) {
      const d = dist(comet.pos, b.pos);
      const influenceR = Math.max(
        b.ergosphereRadius || 0,
        b.atmosphereRadius || 0,
        b.windRadius || 0,
        b.beamRange || 0,
        b.radius * 2.8
      );
      if (d <= influenceR) {
        interactedBodyIds.add(b.id);
      }

      if (b.type === "booster" || b.type === "black_hole" || b.type === "white_hole") continue;
      const clearance = d - (b.radius + comet.radius);
      if (clearance < minBodyClearance) {
        minBodyClearance = clearance;
      }
    }

    points.push({
      x: comet.pos.x,
      y: comet.pos.y,
      vx: comet.vel.x,
      vy: comet.vel.y,
      t: comet.flightTime,
      arcLen: totalArcLen,
      afterWarp: usedWormhole,
    });
  }

  return {
    survived: totalArcLen >= 400,
    points,
    totalArcLen,
    totalCurvatureRad,
    usedWormhole,
    usedPenroseSlingshot,
    distinctBodiesInteracted: interactedBodyIds.size,
    warpStepIndex,
    specialFieldSteps,
    minBodyClearance,
    everLeftBounds,
  };
}

/**
 * Finds a high-quality, curved, robust Golden Path through the candidate arena.
 * If requireWormhole is true, prioritizes paths that transit a Black Hole -> White Hole pair.
 * If preferPenrose is true, prioritizes tangential prograde skims around Kerr Black Holes.
 */
export function findGoldenPath(
  launchZone: LaunchZone,
  bodies: CelestialBody[],
  bounds: BoundsBox,
  G: number,
  options: { requireWormhole?: boolean; preferPenrose?: boolean; rnd: () => number }
): GoldenPathSolution | null {
  const { requireWormhole = false, preferPenrose = false, rnd } = options;

  const zoneCenter: Vector2D = {
    x: (launchZone.minX + launchZone.maxX) * 0.5,
    y: (launchZone.minY + launchZone.maxY) * 0.5,
  };

  // Sample 2 launch positions inside the launch zone (center + 1 seeded offset point)
  const launchPositions: Vector2D[] = [
    zoneCenter,
    {
      x: launchZone.minX + (launchZone.maxX - launchZone.minX) * (0.28 + rnd() * 0.44),
      y: launchZone.minY + (launchZone.maxY - launchZone.minY) * (0.28 + rnd() * 0.44),
    },
  ];

  // Point inward toward arena center as primary heading sector
  const arenaCenter: Vector2D = {
    x: (bounds.minX + bounds.maxX) * 0.5,
    y: (bounds.minY + bounds.maxY) * 0.5,
  };
  const baseInwardAngle = Math.atan2(
    arenaCenter.y - zoneCenter.y,
    arenaCenter.x - zoneCenter.x
  );

  const candidateAngles: number[] = [];
  const pushUniqueAngle = (ang: number) => {
    let norm = ang;
    while (norm > Math.PI) norm -= Math.PI * 2;
    while (norm < -Math.PI) norm += Math.PI * 2;
    for (const existing of candidateAngles) {
      let diff = Math.abs(existing - norm);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      if (diff < 0.03) return;
    }
    candidateAngles.push(norm);
  };

  // 1. Targeted angles toward linked Wormhole Black Holes
  const linkedBlackHoles = bodies.filter((b) => b.type === "black_hole" && b.linkedBodyId);
  for (const bh of linkedBlackHoles) {
    const bhAngle = Math.atan2(bh.pos.y - zoneCenter.y, bh.pos.x - zoneCenter.x);
    for (let deg = -20; deg <= 20; deg += 5) {
      pushUniqueAngle(bhAngle + (deg * Math.PI) / 180);
    }
  }

  // 2. Tangential ergosphere angles for standalone Kerr Black Holes (Penrose Slingshot hooks)
  const kerrBlackHoles = bodies.filter((b) => b.type === "black_hole" && !b.linkedBodyId);
  for (const kbh of kerrBlackHoles) {
    const d = Math.hypot(kbh.pos.x - zoneCenter.x, kbh.pos.y - zoneCenter.y);
    const kbhAngle = Math.atan2(kbh.pos.y - zoneCenter.y, kbh.pos.x - zoneCenter.x);
    const tanOffset = Math.atan2(kbh.radius * 1.65, Math.max(40, d));
    for (const side of [1, -1]) {
      for (let deg = -14; deg <= 14; deg += 4) {
        pushUniqueAngle(kbhAngle + side * tanOffset + (deg * Math.PI) / 180);
      }
    }
  }

  // 3. Wide inward fan across sector
  if (!requireWormhole) {
    for (let deg = -72; deg <= 72; deg += 10) {
      pushUniqueAngle(baseInwardAngle + (deg * Math.PI) / 180);
    }
  } else {
    for (let deg = -54; deg <= 54; deg += 18) {
      pushUniqueAngle(baseInwardAngle + (deg * Math.PI) / 180);
    }
  }

  // Launch speeds corresponding to realistic LT power levels (30%..88%)
  const candidateSpeeds = [220, 295, 370, 445];

  let bestSolution: GoldenPathSolution | null = null;
  let goodCandidatesFound = 0;

  outer: for (const pos of launchPositions) {
    for (const angle of candidateAngles) {
      for (const speed of candidateSpeeds) {
        const sim = simulateCandidateLaunch(pos, angle, speed, bodies, bounds, G, 6.2, 0.025);
        if (!sim.survived || sim.points.length < 30) continue;

        // Trim path to the longest contiguous in-bounds interior prefix
        const validPoints: PathSamplePoint[] = [];
        for (const p of sim.points) {
          if (isPositionOutOfBounds(p, bounds)) {
            if (validPoints.length >= 26) break;
            else continue;
          }
          validPoints.push(p);
        }
        if (validPoints.length < 26) continue;

        const effectiveArc = validPoints[validPoints.length - 1].arcLen;
        if (effectiveArc < 340) continue;

        // Count how many points lie comfortably inside safe interior and after wormhole
        const interiorPoints = validPoints.filter((p) => isInsideSafeInterior(p, bounds, 46));
        if (interiorPoints.length < 22) continue;

        if (requireWormhole) {
          if (!sim.usedWormhole) continue;
          const postWarpInterior = interiorPoints.filter((p) => p.afterWarp);
          if (postWarpInterior.length < 8) continue;
        }

        // Reject trivial straight-line shots unless using a wormhole or Penrose hook
        if (!sim.usedWormhole && !sim.usedPenroseSlingshot && sim.totalCurvatureRad < 0.42) continue;

        // Reject dangerously tight skims that require pixel perfection
        if (sim.minBodyClearance < 9) continue;

        // Score richness: curvature + wormhole + Penrose + multi-body interaction + special field
        const curvatureScore = Math.min(2.8, sim.totalCurvatureRad) * 48;
        const arcScore = Math.min(1000, effectiveArc) * 0.08;
        const fieldScore = Math.min(50, sim.specialFieldSteps) * 1.4;
        const wormholeScore = sim.usedWormhole ? 145 : 0;
        const penroseScore = sim.usedPenroseSlingshot ? 125 : 0;
        const interactionScore = sim.distinctBodiesInteracted * 38;
        const clearanceBonus = Math.min(35, sim.minBodyClearance) * 0.9;
        const boundsBonus = sim.everLeftBounds ? 0 : 25;

        const score =
          curvatureScore +
          arcScore +
          fieldScore +
          wormholeScore +
          penroseScore +
          interactionScore +
          clearanceBonus +
          boundsBonus +
          rnd() * 12;

        goodCandidatesFound++;
        if (!bestSolution || score > bestSolution.score) {
          bestSolution = {
            launchPos: { ...pos },
            launchAngle: angle,
            launchSpeed: speed,
            points: validPoints,
            totalArcLen: effectiveArc,
            totalCurvatureRad: sim.totalCurvatureRad,
            usedWormhole: sim.usedWormhole,
            usedPenroseSlingshot: sim.usedPenroseSlingshot,
            distinctBodiesInteracted: sim.distinctBodiesInteracted,
            warpStepIndex: sim.warpStepIndex,
            specialFieldSteps: sim.specialFieldSteps,
            minBodyClearance: sim.minBodyClearance,
            robustnessScore: 1,
            score,
          };
        }

        const exitThreshold = requireWormhole ? 270 : preferPenrose ? 250 : 210;
        if (goodCandidatesFound >= 8 && bestSolution && bestSolution.score >= exitThreshold) {
          break outer;
        }
      }
    }
  }

  if (!bestSolution) return null;

  // Quick launch robustness check: verify small perturbations don't immediately crash
  let robustPasses = 0;
  const perturbations = [
    { dA: 0.04, dS: 0 },
    { dA: -0.04, dS: 0 },
    { dA: 0, dS: 16 },
    { dA: 0, dS: -16 },
  ];
  for (const p of perturbations) {
    const test = simulateCandidateLaunch(
      bestSolution.launchPos,
      bestSolution.launchAngle + p.dA,
      bestSolution.launchSpeed + p.dS,
      bodies,
      bounds,
      G,
      3.5,
      0.025
    );
    if (test.points.length >= 22 && test.minBodyClearance >= 4) {
      robustPasses++;
    }
  }
  bestSolution.robustnessScore = robustPasses / perturbations.length;

  return bestSolution;
}

/**
 * Anchors sequential navigation gates (Gate Alpha, Gate Bravo, Omega Beacon)
 * and 1-2 optional collectible Fuel Checkpoints onto a verified Golden Path.
 */
export function placeCheckpointsAndFuelOnPath(
  solution: GoldenPathSolution,
  bodies: CelestialBody[],
  launchZone: LaunchZone,
  bounds: BoundsBox,
  seed: number,
  rnd: () => number
): SolverPlacementResult | null {
  const pts = solution.points;
  const totalArc = solution.totalArcLen;

  const pickPointNearFraction = (
    targetFrac: number,
    minFrac: number,
    maxFrac: number,
    markerRadius: number,
    existing: Array<{ pos: Vector2D; radius: number }>,
    minSpacing: number,
    requireAfterWarp: boolean = false,
    requireBeforeWarp: boolean = false
  ): PathSamplePoint | null => {
    const targetArc = totalArc * targetFrac;
    const minArc = totalArc * minFrac;
    const maxArc = totalArc * maxFrac;

    // Sort indices by closeness to targetArc
    const candidates: PathSamplePoint[] = [];
    for (const p of pts) {
      if (p.arcLen < minArc || p.arcLen > maxArc) continue;
      if (requireAfterWarp && !p.afterWarp) continue;
      if (requireBeforeWarp && p.afterWarp) continue;
      candidates.push(p);
    }

    candidates.sort((a, b) => Math.abs(a.arcLen - targetArc) - Math.abs(b.arcLen - targetArc));

    for (const c of candidates) {
      if (
        isSpotClearOfBodies(
          { x: c.x, y: c.y },
          markerRadius,
          bodies,
          launchZone,
          bounds,
          existing,
          minSpacing
        )
      ) {
        return c;
      }
    }
    return null;
  };

  const placedMarkers: Array<{ pos: Vector2D; radius: number }> = [];

  // For wormhole solutions, ensure at least Bravo & Omega (or Omega) sit AFTER the White Hole exit!
  const hasWarp = solution.usedWormhole && solution.warpStepIndex > 0;
  const warpFrac =
    hasWarp && solution.warpStepIndex < pts.length
      ? pts[solution.warpStepIndex].arcLen / Math.max(1, totalArc)
      : 0;

  let cp1Pt: PathSamplePoint | null = null;
  let cp2Pt: PathSamplePoint | null = null;
  let goalPt: PathSamplePoint | null = null;

  if (hasWarp && warpFrac > 0.18 && warpFrac < 0.72) {
    // Gate Alpha before or near wormhole entry, Bravo & Omega after White Hole exit
    cp1Pt =
      pickPointNearFraction(warpFrac * 0.55, 0.14, Math.max(0.25, warpFrac - 0.03), 30, placedMarkers, 95, false, true) ||
      pickPointNearFraction(0.28, 0.15, 0.45, 30, placedMarkers, 95);
    if (!cp1Pt) return null;
    placedMarkers.push({ pos: { x: cp1Pt.x, y: cp1Pt.y }, radius: 30 });

    const postMid = warpFrac + (1 - warpFrac) * 0.45;
    cp2Pt =
      pickPointNearFraction(postMid, warpFrac + 0.04, 0.82, 30, placedMarkers, 100, true, false) ||
      pickPointNearFraction(0.62, 0.45, 0.82, 30, placedMarkers, 95);
    if (!cp2Pt) return null;
    placedMarkers.push({ pos: { x: cp2Pt.x, y: cp2Pt.y }, radius: 30 });

    goalPt =
      pickPointNearFraction(0.92, Math.max(warpFrac + 0.12, 0.72), 0.99, 34, placedMarkers, 105, true, false) ||
      pickPointNearFraction(0.9, 0.72, 0.99, 34, placedMarkers, 100);
    if (!goalPt) return null;
    placedMarkers.push({ pos: { x: goalPt.x, y: goalPt.y }, radius: 34 });
  } else {
    cp1Pt = pickPointNearFraction(0.3, 0.18, 0.46, 30, placedMarkers, 95);
    if (!cp1Pt) return null;
    placedMarkers.push({ pos: { x: cp1Pt.x, y: cp1Pt.y }, radius: 30 });

    cp2Pt = pickPointNearFraction(0.62, 0.46, 0.78, 30, placedMarkers, 105);
    if (!cp2Pt) return null;
    placedMarkers.push({ pos: { x: cp2Pt.x, y: cp2Pt.y }, radius: 30 });

    goalPt = pickPointNearFraction(0.91, 0.76, 0.99, 34, placedMarkers, 105);
    if (!goalPt) return null;
    placedMarkers.push({ pos: { x: goalPt.x, y: goalPt.y }, radius: 34 });
  }

  // Enforce strict temporal ordering along the Golden Path (Alpha -> Bravo -> Omega)
  if (!(cp1Pt.t < cp2Pt.t && cp2Pt.t < goalPt.t)) {
    return null;
  }

  const checkpoints: GoalEntity[] = [
    {
      id: `cp-alpha-${seed}`,
      name: "GATE ALPHA",
      order: 0,
      type: "checkpoint",
      pos: { x: Math.round(cp1Pt.x), y: Math.round(cp1Pt.y) },
      radius: 30,
      completed: false,
      isFinal: false,
    },
    {
      id: `cp-bravo-${seed}`,
      name: "GATE BRAVO",
      order: 1,
      type: "checkpoint",
      pos: { x: Math.round(cp2Pt.x), y: Math.round(cp2Pt.y) },
      radius: 30,
      completed: false,
      isFinal: false,
    },
    {
      id: `goal-${seed}`,
      name: "OMEGA BEACON",
      order: 2,
      type: "target",
      pos: { x: Math.round(goalPt.x), y: Math.round(goalPt.y) },
      radius: 34,
      completed: false,
      isFinal: true,
    },
  ];

  // Place 1-2 Fuel Checkpoints (optional, anytime-collectible fuel recharge stations)
  const fuelCheckpoints: FuelCheckpoint[] = [];

  // Primary Fuel Pod: near mid-course (~46% arc, slightly offset laterally or directly accessible)
  const fuel1Base = pickPointNearFraction(0.46, 0.32, 0.62, 22, placedMarkers, 62);
  if (fuel1Base) {
    // Try a gentle lateral offset first for strategic risk/reward, falling back to on-path
    const spd = Math.hypot(fuel1Base.vx, fuel1Base.vy) || 1;
    const nx = -fuel1Base.vy / spd;
    const ny = fuel1Base.vx / spd;
    const offsetSign = rnd() > 0.5 ? 1 : -1;
    const offsetDist = 22 + rnd() * 20;
    const offsetPos = {
      x: Math.round(fuel1Base.x + nx * offsetDist * offsetSign),
      y: Math.round(fuel1Base.y + ny * offsetDist * offsetSign),
    };
    const finalFuel1Pos = isSpotClearOfBodies(
      offsetPos,
      22,
      bodies,
      launchZone,
      bounds,
      placedMarkers,
      60
    )
      ? offsetPos
      : { x: Math.round(fuel1Base.x), y: Math.round(fuel1Base.y) };

    fuelCheckpoints.push({
      id: `fuel-1-${seed}`,
      name: "FUEL CELL I",
      pos: finalFuel1Pos,
      radius: 22,
      fuelAmount: 50,
      collected: false,
    });
    placedMarkers.push({ pos: finalFuel1Pos, radius: 22 });
  }

  // Secondary Fuel Pod (spawned ~70% of rounds on a flanking tactical spot or late arc)
  if (rnd() < 0.72) {
    const fuel2Base = pickPointNearFraction(0.76, 0.64, 0.88, 22, placedMarkers, 68);
    if (fuel2Base) {
      const spd = Math.hypot(fuel2Base.vx, fuel2Base.vy) || 1;
      const nx = -fuel2Base.vy / spd;
      const ny = fuel2Base.vx / spd;
      const offsetSign = rnd() > 0.5 ? 1 : -1;
      const offsetPos = {
        x: Math.round(fuel2Base.x + nx * (28 + rnd() * 24) * offsetSign),
        y: Math.round(fuel2Base.y + ny * (28 + rnd() * 24) * offsetSign),
      };
      if (isSpotClearOfBodies(offsetPos, 22, bodies, launchZone, bounds, placedMarkers, 62)) {
        fuelCheckpoints.push({
          id: `fuel-2-${seed}`,
          name: "FUEL CELL II",
          pos: offsetPos,
          radius: 22,
          fuelAmount: 50,
          collected: false,
        });
        placedMarkers.push({ pos: offsetPos, radius: 22 });
      }
    }
  }

  // Guarantee at least 1 Fuel Checkpoint in every arena!
  if (fuelCheckpoints.length === 0) {
    // Search safe interior spots away from bodies and gates
    for (let attempt = 0; attempt < 30; attempt++) {
      const candidate: Vector2D = {
        x: Math.round(bounds.minX + 70 + rnd() * (bounds.maxX - bounds.minX - 140)),
        y: Math.round(bounds.minY + 70 + rnd() * (bounds.maxY - bounds.minY - 140)),
      };
      if (isSpotClearOfBodies(candidate, 22, bodies, launchZone, bounds, placedMarkers, 65)) {
        fuelCheckpoints.push({
          id: `fuel-1-${seed}`,
          name: "FUEL CELL I",
          pos: candidate,
          radius: 22,
          fuelAmount: 50,
          collected: false,
        });
        break;
      }
    }
  }

  return {
    checkpoints,
    fuelCheckpoints,
    solution,
  };
}

/**
 * End-to-end exact physics verification pass confirming that launching from
 * solution.launchPos with (launchAngle, launchSpeed) sequentially clears
 * Gate Alpha -> Gate Bravo -> Omega Beacon without crashing or OOB timeout.
 */
export function verifyArenaSolvability(
  bodiesTemplate: CelestialBody[],
  checkpointsTemplate: GoalEntity[],
  fuelTemplate: FuelCheckpoint[],
  bounds: BoundsBox,
  G: number,
  solution: GoldenPathSolution
): boolean {
  const bodies: CelestialBody[] = bodiesTemplate.map((b) => ({
    ...b,
    pos: { x: b.pos.x, y: b.pos.y },
    orbitCenter: b.orbitCenter ? { x: b.orbitCenter.x, y: b.orbitCenter.y } : undefined,
  }));
  const goals: GoalEntity[] = checkpointsTemplate.map((g) => ({
    ...g,
    pos: { x: g.pos.x, y: g.pos.y },
    completed: false,
  }));
  const fuels: FuelCheckpoint[] = fuelTemplate.map((f) => ({
    ...f,
    pos: { x: f.pos.x, y: f.pos.y },
    collected: false,
  }));

  const comet: CometEntity = {
    pos: { x: solution.launchPos.x, y: solution.launchPos.y },
    vel: {
      x: Math.cos(solution.launchAngle) * solution.launchSpeed,
      y: Math.sin(solution.launchAngle) * solution.launchSpeed,
    },
    mass: 1.0,
    radius: 6,
    fuel: 100,
    maxFuel: 100,
    state: "flying",
    flightTime: 0,
    trail: [],
    sparks: [],
    portalCooldown: 0,
    boosterCooldowns: {},
    slingshotCooldowns: {},
    outOfBoundsTimer: 0,
    maxOutOfBoundsTime: DEFAULT_OOB_TIME,
  };

  const dt = 0.025;
  const maxSteps = 320; // 8.0 seconds max
  const zeroThrust: Vector2D = { x: 0, y: 0 };

  for (let step = 0; step < maxSteps; step++) {
    updateCelestialBodies(bodies, dt);
    stepCometPhysics(comet, bodies, zeroThrust, dt, G);
    checkCollisionsAndBounds(comet, bodies, bounds, dt);

    if (comet.state !== "flying") {
      return false;
    }

    evaluateFuelCheckpoints(comet, fuels);
    const won = evaluateGoals(comet, bodies, goals, dt);
    if (won) {
      return true;
    }
  }

  return false;
}
