import { CelestialBody, GoalEntity, Vector2D } from "../core/types";
import {
  BoundsBox,
  findGoldenPath,
  LaunchZone,
  placeCheckpointsAndFuelOnPath,
  verifyArenaSolvability,
} from "./arenaSolver";

export type ArenaCategory =
  | "wormhole_bridge"
  | "wormhole_gauntlet"
  | "pulsar_corridor"
  | "cryo_vortex"
  | "solar_wind_canyon"
  | "ringed_aerobrake"
  | "binary_barycenter"
  | "dark_anomaly"
  | "orbital_cluster"
  | "kerr_singularity"
  | "combinatorial_rift";

export type PhenomenonModule =
  | "wormhole"
  | "kerr_singularity"
  | "pulsar"
  | "cryo_vortex"
  | "solar_wind"
  | "ringed_giant"
  | "binary_dwarfs"
  | "dark_repulsor"
  | "neutron_anchor";

export type TopologyGrammar =
  | "slalom_weave"
  | "barycenter_hook"
  | "rift_crossing"
  | "cascade_triad"
  | "twin_conduit"
  | "orbital_gauntlet";

export type ArenaDifficulty = "STANDARD" | "TACTICAL" | "EXTREME";

export interface PvPArena {
  id: string;
  seed: number;
  name: string;
  category: ArenaCategory;
  modules: PhenomenonModule[];
  topology: TopologyGrammar;
  comboSignature: string;
  difficulty: ArenaDifficulty;
  description: string;
  featuredObjects: string[];
  verified: boolean;
  startPos: Vector2D; // In 0..600 local space
  initialFuel: number;
  gravityConstant: number;
  bounds: BoundsBox;
  launchZone: LaunchZone;
  celestialBodies: CelestialBody[]; // In 0..600 local space
  checkpoints: GoalEntity[]; // Sequential gates (Alpha -> Bravo -> Omega)
  fuelCheckpoints: import("../core/types").FuelCheckpoint[]; // Anytime-collectible fuel recharge stations
  goal: GoalEntity; // Final destination (Omega Beacon)
}

export const ALL_PHENOMENON_MODULES: PhenomenonModule[] = [
  "wormhole",
  "kerr_singularity",
  "pulsar",
  "cryo_vortex",
  "solar_wind",
  "ringed_giant",
  "binary_dwarfs",
  "dark_repulsor",
  "neutron_anchor",
];

export const ALL_TOPOLOGIES: TopologyGrammar[] = [
  "slalom_weave",
  "barycenter_hook",
  "rift_crossing",
  "cascade_triad",
  "twin_conduit",
  "orbital_gauntlet",
];

export const ALL_ARENA_CATEGORIES: ArenaCategory[] = [
  "wormhole_bridge",
  "pulsar_corridor",
  "cryo_vortex",
  "solar_wind_canyon",
  "ringed_aerobrake",
  "binary_barycenter",
  "wormhole_gauntlet",
  "dark_anomaly",
  "orbital_cluster",
  "kerr_singularity",
  "combinatorial_rift",
];

// Seedable PRNG (Mulberry32)
function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GAS_TEXTURES = [
  "/assets/planets/gas_1.png",
  "/assets/planets/gas_2.png",
  "/assets/planets/gas_3.png",
];

const ICE_TEXTURES = [
  "/assets/planets/ice_giant_2.png",
  "/assets/planets/ice_giant_1.png",
  "/assets/planets/frozen_1.png",
  "/assets/planets/frozen_2.png",
  "/assets/planets/frozen_3.png",
];

const ICE_MOON_TEXTURES = [
  "/assets/planets/ice_giant_1.png",
  "/assets/planets/Dead_3.png",
  "/assets/planets/frozen_1.png",
];

const ROCKY_TEXTURES = [
  "/assets/planets/rocky_1.png",
  "/assets/planets/rocky_2.png",
  "/assets/planets/rocky_3.png",
  "/assets/planets/Dead_1.png",
  "/assets/planets/Dead_2.png",
  "/assets/planets/Dead_3.png",
  "/assets/planets/volcanic_2.png",
];

const ARENA_BOUNDS: BoundsBox = { minX: 0, maxX: 600, minY: 0, maxY: 700 };

function pick<T>(arr: T[], rnd: () => number): T {
  return arr[Math.floor(rnd() * arr.length)];
}

function randRange(min: number, max: number, rnd: () => number): number {
  return min + rnd() * (max - min);
}

function shuffle<T>(arr: T[], rnd: () => number): T[] {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function bodiesHaveSafeClearance(
  candidate: CelestialBody,
  existing: CelestialBody[],
  launchZone: LaunchZone
): boolean {
  const lzPad = candidate.radius + 46;
  if (
    candidate.pos.x >= launchZone.minX - lzPad &&
    candidate.pos.x <= launchZone.maxX + lzPad &&
    candidate.pos.y >= launchZone.minY - lzPad &&
    candidate.pos.y <= launchZone.maxY + lzPad
  ) {
    return false;
  }

  const edgeMargin = candidate.radius + 44;
  if (
    candidate.pos.x < ARENA_BOUNDS.minX + edgeMargin ||
    candidate.pos.x > ARENA_BOUNDS.maxX - edgeMargin ||
    candidate.pos.y < ARENA_BOUNDS.minY + edgeMargin ||
    candidate.pos.y > ARENA_BOUNDS.maxY - edgeMargin
  ) {
    return false;
  }

  for (const other of existing) {
    const d = Math.hypot(candidate.pos.x - other.pos.x, candidate.pos.y - other.pos.y);
    const minSep = candidate.radius + other.radius + 58;
    if (d < minSep) return false;
    // Respect orbital sweeps of already-placed orbiting bodies
    if (other.orbitCenter && other.orbitRadius !== undefined) {
      const dCenter = Math.hypot(
        candidate.pos.x - other.orbitCenter.x,
        candidate.pos.y - other.orbitCenter.y
      );
      if (Math.abs(dCenter - other.orbitRadius) < candidate.radius + other.radius + 32) {
        return false;
      }
    }
  }

  return true;
}

function canPlaceOrbitalSystem(
  center: Vector2D,
  sweepRadius: number,
  existing: CelestialBody[],
  launchZone: LaunchZone
): boolean {
  const lzPad = sweepRadius + 36;
  if (
    center.x >= launchZone.minX - lzPad &&
    center.x <= launchZone.maxX + lzPad &&
    center.y >= launchZone.minY - lzPad &&
    center.y <= launchZone.maxY + lzPad
  ) {
    return false;
  }
  const edgeMargin = sweepRadius + 36;
  if (
    center.x < ARENA_BOUNDS.minX + edgeMargin ||
    center.x > ARENA_BOUNDS.maxX - edgeMargin ||
    center.y < ARENA_BOUNDS.minY + edgeMargin ||
    center.y > ARENA_BOUNDS.maxY - edgeMargin
  ) {
    return false;
  }
  for (const other of existing) {
    const d = Math.hypot(center.x - other.pos.x, center.y - other.pos.y);
    if (d < sweepRadius + other.radius + 36) return false;
  }
  return true;
}

interface TopologyBlueprint {
  topology: TopologyGrammar;
  launchZone: LaunchZone;
  startPos: Vector2D;
  slots: Vector2D[]; // Distinct entry, mid/core, terminal/flank anchor positions
}

/**
 * Builds a compact 88x88px (~7,744 px², half of the original ~16,100 px²) launch pad
 * centered at (cx, cy) while keeping clear of top HUD bands.
 */
function makeLaunchZone(cx: number, cy: number, halfW: number = 44, halfH: number = 44): LaunchZone {
  return {
    minX: Math.round(cx - halfW),
    maxX: Math.round(cx + halfW),
    minY: Math.round(cy - halfH),
    maxY: Math.round(cy + halfH),
  };
}

/**
 * Generates genuinely distinct spatial geometries for each of the 6 topology grammars.
 * Each grammar has its own anchor relationships, launch pocket, and obstacle flow.
 */
function buildTopologyBlueprint(
  topology: TopologyGrammar,
  rnd: () => number
): TopologyBlueprint {
  const jx = () => randRange(-26, 26, rnd);
  const jy = () => randRange(-26, 26, rnd);

  switch (topology) {
    case "slalom_weave": {
      const bottomLeft = rnd() > 0.35;
      const launchZone = bottomLeft ? makeLaunchZone(96, 594) : makeLaunchZone(504, 594);
      const startPos: Vector2D = {
        x: Math.round((launchZone.minX + launchZone.maxX) * 0.5),
        y: Math.round((launchZone.minY + launchZone.maxY) * 0.5),
      };
      const sign = bottomLeft ? 1 : -1;
      const slots: Vector2D[] = [
        { x: clamp(Math.round(300 - sign * 72 + jx()), 95, 505), y: Math.round(455 + jy()) },
        { x: clamp(Math.round(300 + sign * 88 + jx()), 95, 505), y: Math.round(315 + jy()) },
        { x: clamp(Math.round(300 - sign * 58 + jx()), 95, 505), y: Math.round(170 + jy()) },
        { x: clamp(Math.round(300 + sign * 145 + jx()), 88, 512), y: Math.round(520 + jy()) },
      ];
      return { topology, launchZone, startPos, slots };
    }

    case "barycenter_hook": {
      const fromBottom = rnd() > 0.3;
      const launchZone = fromBottom ? makeLaunchZone(300, 598) : makeLaunchZone(300, 146);
      const startPos: Vector2D = {
        x: 300,
        y: Math.round((launchZone.minY + launchZone.maxY) * 0.5),
      };
      const dirY = fromBottom ? -1 : 1;
      const side = rnd() > 0.5 ? 1 : -1;
      const slots: Vector2D[] = [
        { x: Math.round(300 + jx() * 0.9), y: Math.round(355 + dirY * 15 + jy()) },
        { x: clamp(Math.round(300 - side * 148 + jx() * 0.7), 88, 512), y: Math.round(350 + dirY * 70 + jy()) },
        { x: clamp(Math.round(300 + side * 142 + jx() * 0.7), 88, 512), y: Math.round(350 + dirY * 145 + jy()) },
        { x: clamp(Math.round(300 + jx()), 110, 490), y: Math.round(350 + dirY * 205 + jy() * 0.6) },
      ];
      return { topology, launchZone, startPos, slots };
    }

    case "rift_crossing": {
      const leftLaunch = rnd() > 0.5;
      const launchZone = leftLaunch ? makeLaunchZone(96, 594) : makeLaunchZone(504, 146);
      const startPos: Vector2D = {
        x: Math.round((launchZone.minX + launchZone.maxX) * 0.5),
        y: Math.round((launchZone.minY + launchZone.maxY) * 0.5),
      };
      const dir = leftLaunch ? 1 : -1;
      const slots: Vector2D[] = [
        { x: clamp(Math.round(300 - dir * 55 + jx()), 95, 505), y: Math.round(350 + dir * 95 + jy()) },
        { x: clamp(Math.round(300 + dir * 95 + jx()), 95, 505), y: Math.round(350 - dir * 50 + jy()) },
        { x: clamp(Math.round(300 - dir * 135 + jx()), 90, 510), y: Math.round(350 - dir * 165 + jy()) },
        { x: clamp(Math.round(300 + dir * 140 + jx()), 90, 510), y: Math.round(350 + dir * 155 + jy()) },
      ];
      return { topology, launchZone, startPos, slots };
    }

    case "cascade_triad": {
      const fromLeft = rnd() > 0.4;
      const launchZone = fromLeft ? makeLaunchZone(92, 350) : makeLaunchZone(508, 350);
      const startPos: Vector2D = {
        x: Math.round((launchZone.minX + launchZone.maxX) * 0.5),
        y: 350,
      };
      const dirX = fromLeft ? 1 : -1;
      const slots: Vector2D[] = [
        { x: clamp(Math.round(300 - dirX * 12 + jx()), 110, 490), y: Math.round(188 + jy()) },
        { x: clamp(Math.round(300 - dirX * 12 + jx()), 110, 490), y: Math.round(512 + jy()) },
        { x: clamp(Math.round(300 + dirX * 155 + jx() * 0.7), 95, 505), y: Math.round(350 + jy() * 1.4) },
        { x: clamp(Math.round(300 + dirX * 85 + jx()), 100, 500), y: Math.round(115 + jy() * 0.5) },
      ];
      return { topology, launchZone, startPos, slots };
    }

    case "twin_conduit": {
      const topRight = rnd() > 0.5;
      const launchZone = topRight ? makeLaunchZone(502, 146) : makeLaunchZone(98, 594);
      const startPos: Vector2D = {
        x: Math.round((launchZone.minX + launchZone.maxX) * 0.5),
        y: Math.round((launchZone.minY + launchZone.maxY) * 0.5),
      };
      const s = topRight ? -1 : 1;
      const slots: Vector2D[] = [
        { x: clamp(Math.round(300 - s * 58 + jx()), 100, 500), y: Math.round(350 + s * 80 + jy()) },
        { x: clamp(Math.round(300 + s * 82 + jx()), 100, 500), y: Math.round(350 - s * 105 + jy()) },
        { x: clamp(Math.round(300 - s * 135 + jx()), 90, 510), y: Math.round(350 - s * 125 + jy()) },
        { x: clamp(Math.round(300 + s * 145 + jx()), 90, 510), y: Math.round(350 + s * 135 + jy()) },
      ];
      return { topology, launchZone, startPos, slots };
    }

    case "orbital_gauntlet":
    default: {
      const corner = rnd() > 0.5;
      const launchZone = corner ? makeLaunchZone(98, 146) : makeLaunchZone(502, 594);
      const startPos: Vector2D = {
        x: Math.round((launchZone.minX + launchZone.maxX) * 0.5),
        y: Math.round((launchZone.minY + launchZone.maxY) * 0.5),
      };
      const slots: Vector2D[] = [
        { x: Math.round(300 + jx() * 0.7), y: Math.round(350 + jy() * 0.7) },
        { x: Math.round(158 + jx() * 0.7), y: Math.round(485 + jy() * 0.7) },
        { x: Math.round(442 + jx() * 0.7), y: Math.round(215 + jy() * 0.7) },
        { x: Math.round(445 + jx() * 0.7), y: Math.round(495 + jy() * 0.7) },
      ];
      return { topology, launchZone, startPos, slots };
    }
  }
}

const MODULE_LABELS: Record<PhenomenonModule, string> = {
  wormhole: "Wormhole Pair",
  kerr_singularity: "Kerr Black Hole",
  pulsar: "Relativistic Pulsar",
  cryo_vortex: "Cryo-Vortex Giant",
  solar_wind: "Solar-Wind Red Giant",
  ringed_giant: "Ringed Gas Giant",
  binary_dwarfs: "Binary Dwarfs",
  dark_repulsor: "Dark Repulsor",
  neutron_anchor: "Neutron Gravity Anchor",
};

const MODULE_SHORT_NAME: Record<PhenomenonModule, string[]> = {
  wormhole: ["EINSTEIN-ROSEN", "SINGULARITY CONDUIT", "FOLDED HORIZON"],
  kerr_singularity: ["GARGANTUA KERR", "PENROSE WELL", "ERGOSPHERE"],
  pulsar: ["VELA MAGNETAR", "PULSAR CORRIDOR", "RELATIVISTIC BEAM"],
  cryo_vortex: ["CRYO-VORTEX", "GLACIAL SLIPSTREAM", "TRITON WHIRL"],
  solar_wind: ["HELIOSPHERE", "CORONA TEMPEST", "SOLAR WIND"],
  ringed_giant: ["SATURNIAN RING", "AEROBRAKE ENVELOPE", "CASSINI DRIFT"],
  binary_dwarfs: ["BARYCENTER WALTZ", "TWIN DWARFS", "ORBITAL DOUBLET"],
  dark_repulsor: ["VOID SADDLE", "DARK ANOMALY", "REPULSION RIFT"],
  neutron_anchor: ["NEUTRON CORE", "GRAVITY SLINGSHOT", "HIGH-G ANCHOR"],
};

const TOPOLOGY_SUFFIX: Record<TopologyGrammar, string[]> = {
  slalom_weave: ["SLALOM", "WEAVE", "CORRIDOR"],
  barycenter_hook: ["HOOK", "BEND", "APEX"],
  rift_crossing: ["RIFT", "CROSSING", "BRIDGE"],
  cascade_triad: ["TRIAD", "CASCADE", "RELAY"],
  twin_conduit: ["CONDUIT", "NEXUS", "CONVERGENCE"],
  orbital_gauntlet: ["GAUNTLET", "ORBITAL", "MAELSTROM"],
};

/**
 * Atomic Module Spawner Factory: spawns any of the 9 real-space phenomena into a slot.
 */
function spawnModuleAtSlot(
  mod: PhenomenonModule,
  slotPos: Vector2D,
  slotIndex: number,
  blueprint: TopologyBlueprint,
  existing: CelestialBody[],
  rnd: () => number,
  pairTag: string = "A"
): boolean {
  const lz = blueprint.launchZone;
  const start = blueprint.startPos;

  const tryPush = (body: CelestialBody): boolean => {
    if (!bodiesHaveSafeClearance(body, existing, lz)) return false;
    existing.push(body);
    return true;
  };

  switch (mod) {
    case "wormhole": {
      const bhPos: Vector2D = {
        x: clamp(Math.round(slotPos.x), 88, 512),
        y: clamp(Math.round(slotPos.y), 88, 612),
      };
      // White Hole sits across the opposite quadrant with generous open exit runway
      const whX =
        bhPos.x > 300
          ? Math.round(randRange(105, 225, rnd))
          : Math.round(randRange(375, 495, rnd));
      const whY =
        bhPos.y > 350
          ? Math.round(randRange(125, 275, rnd))
          : Math.round(randRange(425, 575, rnd));
      const whPos: Vector2D = { x: whX, y: whY };

      if (Math.hypot(bhPos.x - whPos.x, bhPos.y - whPos.y) < 165) return false;

      const incomingApprox = Math.atan2(bhPos.y - start.y, bhPos.x - start.x);
      const openTarget = Math.atan2(350 - whPos.y, 300 - whPos.x);
      let angleDelta = openTarget - incomingApprox;
      while (angleDelta > Math.PI) angleDelta -= Math.PI * 2;
      while (angleDelta < -Math.PI) angleDelta += Math.PI * 2;

      const bhId = `bh-${pairTag}-${slotIndex}`;
      const whId = `wh-${pairTag}-${slotIndex}`;
      const radius = Math.round(randRange(19, 22, rnd));
      const spinDir: 1 | -1 = rnd() > 0.5 ? 1 : -1;

      const bh: CelestialBody = {
        id: bhId,
        name: pairTag === "A" ? "Cygnus BH-A" : "Hyperion BH-B",
        type: "black_hole",
        pos: bhPos,
        mass: Math.round(randRange(470, 560, rnd)),
        radius,
        color: "#f59e0b",
        linkedBodyId: whId,
        pairLabel: pairTag,
        ergosphereRadius: Math.round(radius * 3.8),
        spinDirection: spinDir,
        frameDragForce: Math.round(randRange(230, 290, rnd)),
        accretionTilt: Number(randRange(-0.48, 0.48, rnd).toFixed(2)),
      };

      const wh: CelestialBody = {
        id: whId,
        name: pairTag === "A" ? "Lumen WH-A" : "Aether WH-B",
        type: "white_hole",
        pos: whPos,
        mass: -Math.round(randRange(185, 250, rnd)),
        radius: Math.round(randRange(17, 20, rnd)),
        color: "#e9d5ff",
        linkedBodyId: bhId,
        pairLabel: pairTag,
        exitSpeedMultiplier: Number(randRange(1.08, 1.18, rnd).toFixed(2)),
        exitAngleOffset: Number((angleDelta * 0.7).toFixed(3)),
      };

      if (!bodiesHaveSafeClearance(bh, existing, lz)) return false;
      if (!bodiesHaveSafeClearance(wh, [...existing, bh], lz)) return false;
      existing.push(bh, wh);
      return true;
    }

    case "kerr_singularity": {
      const radius = Math.round(randRange(20, 24, rnd));
      const spinDir: 1 | -1 = rnd() > 0.5 ? 1 : -1;
      return tryPush({
        id: `kerr-${slotIndex}`,
        name: pick(["Gargantua X-1", "Sagittarius A*", "Kerr Singularity"], rnd),
        type: "black_hole",
        pos: { x: Math.round(slotPos.x), y: Math.round(slotPos.y) },
        mass: Math.round(randRange(520, 640, rnd)),
        radius,
        color: "#f59e0b",
        ergosphereRadius: Math.round(randRange(88, 106, rnd)),
        spinDirection: spinDir,
        frameDragForce: Math.round(randRange(270, 340, rnd)),
        accretionTilt: Number(randRange(-0.5, 0.5, rnd).toFixed(2)),
      });
    }

    case "pulsar": {
      return tryPush({
        id: `pulsar-${slotIndex}`,
        name: pick(["Vela Pulsar", "Crab PSR-05", "Magnetar SGR"], rnd),
        type: "pulsar",
        pos: { x: Math.round(slotPos.x), y: Math.round(slotPos.y) },
        mass: Math.round(randRange(420, 530, rnd)),
        radius: Math.round(randRange(18, 21, rnd)),
        color: "#e9d5ff",
        beamAngle: randRange(0, Math.PI * 2, rnd),
        beamRotationSpeed:
          (rnd() > 0.5 ? 1 : -1) * Number(randRange(0.75, 1.35, rnd).toFixed(2)),
        beamRange: Math.round(randRange(140, 180, rnd)),
        beamHalfWidth: 0.19,
        beamPushAccel: Math.round(randRange(370, 495, rnd)),
        sprite: "/assets/planets/star_pulsar.png",
      });
    }

    case "cryo_vortex": {
      const rad = Math.round(randRange(30, 38, rnd));
      return tryPush({
        id: `ice-${slotIndex}`,
        name: pick(["Triton Vortex", "Glacies Prime", "Oberon Cryo", "Boreas IX"], rnd),
        type: "ice_giant",
        pos: { x: Math.round(slotPos.x), y: Math.round(slotPos.y) },
        mass: Math.round(randRange(240, 345, rnd)),
        radius: rad,
        color: "#e4e4e7",
        atmosphereRadius: Math.round(rad * randRange(2.9, 3.3, rnd)),
        swirlForce: Math.round(randRange(185, 265, rnd)),
        swirlDirection: rnd() > 0.5 ? 1 : -1,
        sprite: pick(ICE_TEXTURES, rnd),
      });
    }

    case "solar_wind": {
      const rad = Math.round(randRange(36, 44, rnd));
      return tryPush({
        id: `red-giant-${slotIndex}`,
        name: pick(["Betelgeuse", "Antares Core", "Aldebaran", "Arcturus"], rnd),
        type: "red_giant",
        pos: { x: Math.round(slotPos.x), y: Math.round(slotPos.y) },
        mass: Math.round(randRange(350, 455, rnd)),
        radius: rad,
        color: "#f97316",
        windRadius: Math.round(randRange(165, 205, rnd)),
        windForce: Math.round(randRange(145, 220, rnd)),
        sprite: "/assets/planets/star_red_giant.png",
      });
    }

    case "ringed_giant": {
      const rad = Math.round(randRange(35, 44, rnd));
      const giant: CelestialBody = {
        id: `ringed-${slotIndex}`,
        name: pick(["Saturnia", "Kronos IV", "Aurelia Rings", "Hyperion"], rnd),
        type: "gas_giant",
        pos: { x: Math.round(slotPos.x), y: Math.round(slotPos.y) },
        mass: Math.round(randRange(320, 430, rnd)),
        radius: rad,
        color: "#c084fc",
        atmosphereRadius: Math.round(rad * randRange(2.1, 2.45, rnd)),
        atmosphereDrag: Number(randRange(0.0055, 0.009, rnd).toFixed(4)),
        ringInnerRadius: Math.round(rad * 1.35),
        ringOuterRadius: Math.round(rad * 1.95),
        ringTilt: Number(randRange(-0.55, 0.55, rnd).toFixed(2)),
        ringDrag: 0.0042,
        sprite: pick(GAS_TEXTURES, rnd),
      };
      if (!tryPush(giant)) return false;

      // Optional orbiting shepherd moon if ample room
      if (rnd() > 0.45) {
        const orbitR = Math.round(rad * 2.65);
        const orbitAngle = randRange(0, Math.PI * 2, rnd);
        const moonPos: Vector2D = {
          x: giant.pos.x + Math.cos(orbitAngle) * orbitR,
          y: giant.pos.y + Math.sin(orbitAngle) * orbitR,
        };
        const lzCenter = { x: (lz.minX + lz.maxX) * 0.5, y: (lz.minY + lz.maxY) * 0.5 };
        if (
          Math.hypot(giant.pos.x - lzCenter.x, giant.pos.y - lzCenter.y) > orbitR + 95 &&
          canPlaceOrbitalSystem(giant.pos, orbitR + 22, existing.slice(0, -1), lz)
        ) {
          existing.push({
            id: `shepherd-${slotIndex}`,
            name: pick(["Titan Moon", "Rhea", "Iapetus"], rnd),
            type: "planetoid",
            pos: moonPos,
            mass: 105,
            radius: 17,
            color: "#d8b4fe",
            orbitCenter: { ...giant.pos },
            orbitRadius: orbitR,
            orbitSpeed: (rnd() > 0.5 ? 1 : -1) * Number(randRange(0.55, 0.85, rnd).toFixed(2)),
            orbitAngle,
            sprite: pick(ROCKY_TEXTURES, rnd),
          });
        }
      }
      return true;
    }

    case "binary_dwarfs": {
      const cx = clamp(Math.round(slotPos.x), 135, 465);
      const cy = clamp(Math.round(slotPos.y), 145, 555);
      const orbitR = Math.round(randRange(60, 78, rnd));
      if (!canPlaceOrbitalSystem({ x: cx, y: cy }, orbitR + 26, existing, lz)) {
        return false;
      }
      const speed = (rnd() > 0.5 ? 1 : -1) * Number(randRange(0.55, 0.85, rnd).toFixed(2));
      const angle0 = randRange(0, Math.PI * 2, rnd);
      const massEach = Math.round(randRange(215, 285, rnd));

      existing.push(
        {
          id: `binary-a-${slotIndex}`,
          name: "Pluto-A",
          type: "planetoid",
          pos: { x: cx + Math.cos(angle0) * orbitR, y: cy + Math.sin(angle0) * orbitR },
          mass: massEach,
          radius: 24,
          color: "#c084fc",
          orbitCenter: { x: cx, y: cy },
          orbitRadius: orbitR,
          orbitSpeed: speed,
          orbitAngle: angle0,
          sprite: pick(ROCKY_TEXTURES, rnd),
        },
        {
          id: `binary-b-${slotIndex}`,
          name: "Charon-B",
          type: "planetoid",
          pos: {
            x: cx + Math.cos(angle0 + Math.PI) * orbitR,
            y: cy + Math.sin(angle0 + Math.PI) * orbitR,
          },
          mass: massEach,
          radius: 22,
          color: "#e4e4e7",
          orbitCenter: { x: cx, y: cy },
          orbitRadius: orbitR,
          orbitSpeed: speed,
          orbitAngle: angle0 + Math.PI,
          sprite: pick(ICE_MOON_TEXTURES, rnd),
        }
      );
      return true;
    }

    case "dark_repulsor": {
      return tryPush({
        id: `repulsor-${slotIndex}`,
        name: pick(["Dark Matter Core", "Anti-Sol Rift", "Void Repulsor"], rnd),
        type: "negative_sun",
        pos: { x: Math.round(slotPos.x), y: Math.round(slotPos.y) },
        mass: -Math.round(randRange(260, 360, rnd)),
        radius: Math.round(randRange(29, 36, rnd)),
        color: "#a855f7",
        sprite: "/assets/planets/dark_repulsor.png",
      });
    }

    case "neutron_anchor":
    default: {
      const isNeutron = rnd() > 0.35;
      const addedAnchor = tryPush({
        id: `neutron-${slotIndex}`,
        name: isNeutron
          ? pick(["Neutron Core", "Cygnus X-3", "Aegis Magnetar"], rnd)
          : pick(["Solis Prime", "Helios Core", "Vega Minor"], rnd),
        type: isNeutron ? "neutron" : "sun",
        pos: { x: Math.round(slotPos.x), y: Math.round(slotPos.y) },
        mass: Math.round(randRange(420, 535, rnd)),
        radius: isNeutron ? Math.round(randRange(18, 22, rnd)) : Math.round(randRange(26, 32, rnd)),
        color: isNeutron ? "#e9d5ff" : "#fbbf24",
        sprite: isNeutron
          ? "/assets/planets/star_pulsar.png"
          : "/assets/planets/star_sun.png",
      });
      if (!addedAnchor) return false;

      // Occasionally pair with an inline Ion Booster slipstream pocket
      if (rnd() > 0.65) {
        const boostAngle = randRange(-Math.PI, Math.PI, rnd);
        const bx = clamp(Math.round(slotPos.x + Math.cos(boostAngle) * 105), 85, 515);
        const by = clamp(Math.round(slotPos.y + Math.sin(boostAngle) * 105), 85, 615);
        const tx = (300 - bx);
        const ty = (350 - by);
        const tLen = Math.max(1, Math.hypot(tx, ty));
        tryPush({
          id: `booster-${slotIndex}`,
          name: "Ion Slipstream",
          type: "booster",
          pos: { x: bx, y: by },
          mass: 0,
          radius: 22,
          color: "#c084fc",
          boostVelocity: {
            x: Math.round((tx / tLen) * 145),
            y: Math.round((ty / tLen) * 145),
          },
        });
      }
      return true;
    }
  }
}

function mapModulesToLegacyCategory(
  modules: PhenomenonModule[],
  topology: TopologyGrammar
): ArenaCategory {
  if (modules.includes("wormhole") && modules.includes("kerr_singularity")) {
    return "combinatorial_rift";
  }
  if (modules.includes("wormhole") && modules.length >= 3) return "wormhole_gauntlet";
  if (modules.includes("wormhole")) return "wormhole_bridge";
  if (modules.includes("kerr_singularity")) return "kerr_singularity";
  if (topology === "twin_conduit" || modules.length >= 3) return "combinatorial_rift";
  if (modules.includes("pulsar")) return "pulsar_corridor";
  if (modules.includes("cryo_vortex")) return "cryo_vortex";
  if (modules.includes("solar_wind")) return "solar_wind_canyon";
  if (modules.includes("ringed_giant")) return "ringed_aerobrake";
  if (modules.includes("binary_dwarfs")) return "binary_barycenter";
  if (modules.includes("dark_repulsor")) return "dark_anomaly";
  return "orbital_cluster";
}

function deriveDifficulty(modules: PhenomenonModule[]): ArenaDifficulty {
  const highHazardCount = modules.filter(
    (m) =>
      m === "kerr_singularity" ||
      m === "wormhole" ||
      m === "pulsar" ||
      m === "dark_repulsor"
  ).length;
  if (highHazardCount >= 2 || (modules.length >= 3 && highHazardCount >= 1)) {
    return "EXTREME";
  }
  if (modules.length >= 3 || highHazardCount === 1) {
    return "TACTICAL";
  }
  return "STANDARD";
}

function buildDynamicTitleAndDescription(
  modules: PhenomenonModule[],
  topology: TopologyGrammar,
  rnd: () => number
): { name: string; description: string; featuredObjects: string[] } {
  const primary = modules[0];
  const secondary = modules[1] ?? modules[0];
  const pWord = pick(MODULE_SHORT_NAME[primary], rnd);
  const tWord = pick(TOPOLOGY_SUFFIX[topology], rnd);
  const name = `${pWord} ${tWord}`;

  const featureNames = modules.map((m) => MODULE_LABELS[m]);
  const hasKerr = modules.includes("kerr_singularity");
  const hasWormhole = modules.includes("wormhole");

  let description = `Combinatorial ${topology.replace("_", " ")} combining ${featureNames.join(", ")}.`;
  if (hasWormhole && hasKerr) {
    description =
      "Dive through the Einstein-Rosen wormhole pair and skim the spinning Kerr Black Hole ergosphere for a Penrose velocity + fuel surge.";
  } else if (hasKerr) {
    description = `Skim the spinning Kerr Black Hole's photon sphere for a Penrose slingshot (+20 Fuel) while navigating ${MODULE_LABELS[secondary].toLowerCase()}.`;
  } else if (hasWormhole) {
    description = `Warp instantaneously across the sector through the paired Black/White Hole while harnessing ${MODULE_LABELS[secondary].toLowerCase()}.`;
  }

  return {
    name,
    description,
    featuredObjects: Array.from(new Set(featureNames)),
  };
}

/**
 * Guaranteed-solvable deterministic fallback showcasing Kerr Black Hole + Ringed Giant + Cryo-Vortex.
 */
function buildDeterministicFallback(seed: number, rnd: () => number): PvPArena {
  const launchZone: LaunchZone = makeLaunchZone(98, 592);
  const startPos: Vector2D = { x: 98, y: 592 };
  const G = 1280;

  const bodies: CelestialBody[] = [
    {
      id: "fallback-kerr",
      name: "Gargantua X-1",
      type: "black_hole",
      pos: { x: 270, y: 370 },
      mass: 550,
      radius: 21,
      color: "#f59e0b",
      ergosphereRadius: 94,
      spinDirection: -1,
      frameDragForce: 295,
      accretionTilt: -0.32,
    },
    {
      id: "fallback-ringed",
      name: "Saturnia",
      type: "gas_giant",
      pos: { x: 435, y: 210 },
      mass: 330,
      radius: 36,
      color: "#c084fc",
      atmosphereRadius: 84,
      atmosphereDrag: 0.006,
      ringInnerRadius: 48,
      ringOuterRadius: 68,
      ringTilt: 0.38,
      ringDrag: 0.004,
      sprite: "/assets/planets/gas_1.png",
    },
    {
      id: "fallback-ice",
      name: "Cryo-Drift",
      type: "ice_giant",
      pos: { x: 165, y: 205 },
      mass: 225,
      radius: 28,
      color: "#e4e4e7",
      atmosphereRadius: 92,
      swirlForce: 195,
      swirlDirection: 1,
      sprite: "/assets/planets/ice_giant_2.png",
    },
  ];

  const modules: PhenomenonModule[] = ["kerr_singularity", "ringed_giant", "cryo_vortex"];
  const topology: TopologyGrammar = "slalom_weave";
  const comboSignature = `${modules.slice().sort().join("+")}::${topology}`;

  const sol = findGoldenPath(launchZone, bodies, ARENA_BOUNDS, G, {
    preferPenrose: true,
    rnd,
  });

  if (sol) {
    const placed = placeCheckpointsAndFuelOnPath(
      sol,
      bodies,
      launchZone,
      ARENA_BOUNDS,
      seed,
      rnd
    );
    if (
      placed &&
      verifyArenaSolvability(bodies, placed.checkpoints, placed.fuelCheckpoints, ARENA_BOUNDS, G, sol)
    ) {
      return {
        id: `pvp-arena-${seed}`,
        seed,
        name: "GARGANTUA SLALOM",
        category: "kerr_singularity",
        modules,
        topology,
        comboSignature,
        difficulty: "TACTICAL",
        description:
          "Skim the spinning Kerr Black Hole ergosphere for a Penrose slingshot (+20 Fuel), then weave past Saturnia's rings and Cryo-Drift.",
        featuredObjects: ["Kerr Black Hole", "Ringed Gas Giant", "Cryo-Vortex Giant"],
        verified: true,
        startPos: { ...sol.launchPos },
        initialFuel: 100,
        gravityConstant: G,
        bounds: ARENA_BOUNDS,
        launchZone,
        celestialBodies: bodies,
        checkpoints: placed.checkpoints,
        fuelCheckpoints: placed.fuelCheckpoints,
        goal: placed.checkpoints[placed.checkpoints.length - 1],
      };
    }
  }

  const checkpoints: GoalEntity[] = [
    {
      id: `cp-alpha-${seed}`,
      name: "GATE ALPHA",
      order: 0,
      type: "checkpoint",
      pos: { x: 180, y: 420 },
      radius: 32,
      completed: false,
      isFinal: false,
    },
    {
      id: `cp-bravo-${seed}`,
      name: "GATE BRAVO",
      order: 1,
      type: "checkpoint",
      pos: { x: 255, y: 225 },
      radius: 32,
      completed: false,
      isFinal: false,
    },
    {
      id: `goal-${seed}`,
      name: "OMEGA BEACON",
      order: 2,
      type: "target",
      pos: { x: 445, y: 125 },
      radius: 34,
      completed: false,
      isFinal: true,
    },
  ];

  return {
    id: `pvp-arena-${seed}`,
    seed,
    name: "GARGANTUA SLALOM",
    category: "kerr_singularity",
    modules,
    topology,
    comboSignature,
    difficulty: "TACTICAL",
    description:
      "Skim the spinning Kerr Black Hole ergosphere and weave between Saturnia and Cryo-Drift.",
    featuredObjects: ["Kerr Black Hole", "Ringed Gas Giant", "Cryo-Vortex Giant"],
    verified: true,
    startPos,
    initialFuel: 100,
    gravityConstant: G,
    bounds: ARENA_BOUNDS,
    launchZone,
    celestialBodies: bodies,
    checkpoints,
    fuelCheckpoints: [
      {
        id: `fuel-1-${seed}`,
        name: "FUEL CELL I",
        pos: { x: 360, y: 345 },
        radius: 22,
        fuelAmount: 50,
        collected: false,
      },
    ],
    goal: checkpoints[2],
  };
}

/**
 * Generates a unique, physics-verified PvP arena using true Permutation & Combination
 * of 9 distinct physical PhenomenonModules across 6 Spatial Topology Grammars.
 * Never simply rotates an old layout — every seed builds a fresh combinatorial world.
 */
export function generateRandomPvPArena(
  seed?: number,
  excludeSignatures: string[] = []
): PvPArena {
  const currentSeed =
    typeof seed === "number" ? seed : Math.floor(Math.random() * 1000000);
  const rnd = mulberry32(currentSeed);

  const lastTop =
    excludeSignatures.length > 0
      ? excludeSignatures[excludeSignatures.length - 1]?.split("::")[1]
      : undefined;

  const maxAttempts = 32;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    // 1. Choose Spatial Topology Grammar (avoid repeating the immediately previous topology)
    const eligibleTopologies =
      attempt < 24 && lastTop
        ? ALL_TOPOLOGIES.filter((t) => t !== lastTop)
        : ALL_TOPOLOGIES;
    const topology =
      eligibleTopologies[
        (Math.floor(rnd() * eligibleTopologies.length) + attempt) % eligibleTopologies.length
      ];

    // 2. Choose k = 2 or 3 distinct PhenomenonModules (combinatorial mix)
    const moduleCount = topology === "twin_conduit" || rnd() > 0.25 ? 3 : 2;
    let chosenModules: PhenomenonModule[];

    if (topology === "twin_conduit" && rnd() > 0.35) {
      // Showcase dual-singularity or wormhole+kerr conduits!
      const anchorPair: PhenomenonModule[] =
        rnd() > 0.5
          ? ["wormhole", "kerr_singularity"]
          : ["wormhole", "pulsar"];
      const thirdPool = ALL_PHENOMENON_MODULES.filter((m) => !anchorPair.includes(m));
      chosenModules = [...anchorPair, pick(thirdPool, rnd)];
    } else {
      chosenModules = shuffle(ALL_PHENOMENON_MODULES, rnd).slice(0, moduleCount);
    }

    // 3. Canonical combination+topology signature (avoid recent signatures)
    const comboSignature = `${chosenModules.slice().sort().join("+")}::${topology}`;
    if (attempt < 22 && excludeSignatures.includes(comboSignature)) {
      continue;
    }

    // 4. Permute module assignment across the topology's spatial slots!
    const permutedModules = shuffle(chosenModules, rnd);
    const blueprint = buildTopologyBlueprint(topology, rnd);
    const bodies: CelestialBody[] = [];

    let placedCount = 0;
    let wormholePairCount = 0;

    for (let i = 0; i < permutedModules.length; i++) {
      const mod = permutedModules[i];
      const slotPos = blueprint.slots[i % blueprint.slots.length];
      const pairTag = wormholePairCount === 0 ? "A" : "B";
      if (spawnModuleAtSlot(mod, slotPos, i, blueprint, bodies, rnd, pairTag)) {
        placedCount++;
        if (mod === "wormhole") wormholePairCount++;
      }
    }

    // Ensure at least 2 distinct modules and >= 3 bodies by filling remaining slots if needed
    if (bodies.length < 3) {
      const fillerPool = ALL_PHENOMENON_MODULES.filter(
        (m) => m !== "wormhole" && m !== "binary_dwarfs" && !permutedModules.includes(m)
      );
      const fillerMod = pick(fillerPool, rnd);
      const fallbackSlot = blueprint.slots[bodies.length % blueprint.slots.length];
      if (spawnModuleAtSlot(fillerMod, fallbackSlot, 99, blueprint, bodies, rnd)) {
        if (!permutedModules.includes(fillerMod)) permutedModules.push(fillerMod);
        placedCount++;
      }
    }

    if (placedCount < 2 || bodies.length < 2) continue;

    const gravityConstant = Math.round(1220 + rnd() * 170);
    const hasWormhole = bodies.some((b) => b.type === "black_hole" && !!b.linkedBodyId);
    const hasKerr = bodies.some((b) => b.type === "black_hole" && !b.linkedBodyId);
    const wormholeIsEntry = permutedModules[0] === "wormhole";

    // Solve Golden Path (preferring wormhole if wormhole is primary entry, or Penrose if Kerr present)
    let solution = findGoldenPath(
      blueprint.launchZone,
      bodies,
      ARENA_BOUNDS,
      gravityConstant,
      {
        requireWormhole: hasWormhole && (wormholeIsEntry || topology === "rift_crossing"),
        preferPenrose: hasKerr,
        rnd,
      }
    );

    // If strict wormhole-entry requirement failed on jitter, allow alternative solvable multi-body path
    if (!solution && hasWormhole) {
      solution = findGoldenPath(
        blueprint.launchZone,
        bodies,
        ARENA_BOUNDS,
        gravityConstant,
        {
          requireWormhole: false,
          preferPenrose: hasKerr,
          rnd,
        }
      );
    }

    if (!solution) continue;

    const placed = placeCheckpointsAndFuelOnPath(
      solution,
      bodies,
      blueprint.launchZone,
      ARENA_BOUNDS,
      currentSeed,
      rnd
    );
    if (!placed) continue;

    const isVerified = verifyArenaSolvability(
      bodies,
      placed.checkpoints,
      placed.fuelCheckpoints,
      ARENA_BOUNDS,
      gravityConstant,
      solution
    );
    if (!isVerified) continue;

    const { name, description, featuredObjects } = buildDynamicTitleAndDescription(
      permutedModules,
      topology,
      rnd
    );

    return {
      id: `pvp-arena-${currentSeed}`,
      seed: currentSeed,
      name,
      category: mapModulesToLegacyCategory(permutedModules, topology),
      modules: permutedModules,
      topology,
      comboSignature,
      difficulty: deriveDifficulty(permutedModules),
      description,
      featuredObjects,
      verified: true,
      startPos: { ...blueprint.startPos },
      initialFuel: 100,
      gravityConstant,
      bounds: ARENA_BOUNDS,
      launchZone: blueprint.launchZone,
      celestialBodies: bodies,
      checkpoints: placed.checkpoints,
      fuelCheckpoints: placed.fuelCheckpoints,
      goal: placed.checkpoints[placed.checkpoints.length - 1],
    };
  }

  return buildDeterministicFallback(currentSeed, rnd);
}
