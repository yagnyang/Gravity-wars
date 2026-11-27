export interface Vector2D {
  x: number;
  y: number;
}

export type CelestialBodyType =
  | "sun"
  | "planet"
  | "neutron"
  | "negative_sun"
  | "planetoid"
  | "booster"
  | "black_hole"
  | "white_hole"
  | "pulsar"
  | "gas_giant"
  | "ice_giant"
  | "red_giant";

export interface CelestialBody {
  id: string;
  name: string;
  type: CelestialBodyType;
  pos: Vector2D;
  vel?: Vector2D;
  mass: number; // Positive = gravity attract, Negative = gravity repel!
  radius: number;
  color: string;
  atmosphereRadius?: number;
  atmosphereDrag?: number; // Drag factor inside atmosphere
  // Orbiting planetoid / binary dwarf properties
  orbitCenter?: Vector2D;
  orbitRadius?: number;
  orbitSpeed?: number;
  orbitAngle?: number;
  // Pulsing / visual
  pulsePhase?: number;
  // Visual sprite asset from APK
  sprite?: string;
  // Booster properties
  boostVelocity?: Vector2D;
  // Black Hole <-> White Hole Einstein-Rosen wormhole pair properties
  linkedBodyId?: string;
  pairLabel?: string; // e.g., "A", "B"
  exitSpeedMultiplier?: number; // Speed boost upon exiting white hole
  exitAngleOffset?: number; // Optional radians rotation applied on exit
  // Pulsar rotating relativistic beam properties
  beamAngle?: number; // Current orientation in radians
  beamRotationSpeed?: number; // Radians per second
  beamRange?: number; // Reach of twin relativistic beams
  beamHalfWidth?: number; // Half angular width of each beam cone (radians)
  beamPushAccel?: number; // Radiation pressure push acceleration
  // Ringed Gas Giant properties
  ringInnerRadius?: number;
  ringOuterRadius?: number;
  ringTilt?: number; // Visual ring inclination angle in radians
  ringDrag?: number; // Micro-drag when slicing through ring plane
  // Cryo-Vortex Ice Giant properties
  swirlForce?: number; // Tangential slipstream acceleration inside atmosphere
  swirlDirection?: 1 | -1; // +1 = CW, -1 = CCW
  // Solar-Wind Red Giant properties
  windRadius?: number; // Outer envelope of solar wind pressure
  windForce?: number; // Outward radial acceleration at surface, decaying to 0 at windRadius
  // Kerr Black Hole / Ergosphere frame-dragging properties
  ergosphereRadius?: number; // Outer frame-dragging zone (~3.6-4.5x radius)
  spinDirection?: 1 | -1; // +1 = CW, -1 = CCW
  frameDragForce?: number; // Tangential Lense-Thirring acceleration inside ergosphere
  accretionTilt?: number; // Visual 3D accretion disk inclination in radians
}

export type CometState =
  | "aiming"
  | "flying"
  | "crashed"
  | "goal_reached"
  | "out_of_bounds"
  | "locked";

export interface TrailPoint {
  x: number;
  y: number;
  alpha: number;
  size: number;
  isBreak?: boolean; // Breaks trail ribbon cleanly across wormhole jumps
}

export interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  maxLife: number;
  size: number;
}

export interface FuelCheckpoint {
  id: string;
  name: string;
  pos: Vector2D;
  radius: number;
  fuelAmount: number;
  collected: boolean;
  collectedTime?: number;
}

export interface CometEntity {
  pos: Vector2D;
  vel: Vector2D;
  mass: number;
  radius: number;
  fuel: number;
  maxFuel: number;
  state: CometState;
  flightTime: number;
  trail: TrailPoint[];
  sparks: SparkParticle[];
  crashReason?: string;
  // Wormhole, Penrose slingshot & booster cooldown tracking
  portalCooldown?: number;
  boosterCooldowns?: Record<string, number>;
  slingshotCooldowns?: Record<string, number>;
  // Out-of-bounds recovery countdown tracking (3.0s)
  outOfBoundsTimer: number;
  maxOutOfBoundsTime: number;
}

export type GoalType = "direction" | "orbit" | "star" | "target" | "checkpoint";

export interface GoalEntity {
  id: string;
  name?: string;
  order?: number; // 0, 1, 2... sequential checkpoint order
  isFinal?: boolean; // true for final destination beacon
  type: GoalType;
  pos: Vector2D;
  radius: number;
  completed: boolean;
  completedTime?: number;
  // For directional goal gates (like DirectionGoalController in APK)
  requiredDirection?: Vector2D; // Normalized vector direction the comet must travel through
  toleranceAngle?: number; // radians tolerance
  // For orbit insertion goals (like HomingTrigger in APK)
  targetBodyId?: string;
  targetAltitude?: number;
  requiredOrbitTime?: number;
  currentOrbitTime?: number;
}

export interface LevelDefinition {
  id: string;
  episode: number;
  levelNumber: number;
  name: string;
  subtitle: string;
  startPos: Vector2D;
  initialFuel: number;
  parTime?: number;
  celestialBodies: CelestialBody[];
  goals: GoalEntity[];
  fuelCheckpoints?: FuelCheckpoint[];
  bounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  };
  gravityConstant: number;
}

export interface ActionInputState {
  aimVector: Vector2D;
  aimPower: number; // 0.0 to 1.0
  speedPercent?: number; // 0 to 100
  isAiming: boolean;
  requestLaunch: boolean;
  posDelta?: Vector2D;
  positionConfirmed?: boolean;
  thrustPrograde: boolean;
  thrustRetrograde: boolean;
  thrustPerpLeft: boolean;
  thrustPerpRight: boolean;
  quickRestart: boolean;
  pauseToggle: boolean;
}
