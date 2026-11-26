/**
 * PvP Arena Catalogue — 10 Hand-Crafted, Zero-Thrust Physics-Verified Gravity Puzzles
 *
 * Design principles:
 * 1. Aim & Gravity First: Every arena has a verified ZERO-THRUST ballistic Golden Orbit
 *    (launch position + angle + speed alone clears Gate Alpha -> Gate Bravo -> Omega Beacon).
 * 2. Tight Corrective Fuel (45-55): Mid-flight thrusters are for subtle course trims only,
 *    preventing joystick brute-forcing so reading gravity wins.
 * 3. Cohesive Sequential Flow: Checkpoints follow the natural orbital curve with clean
 *    spacing (never scattered to opposite ends of the arena) and stay inside the interior
 *    safe region away from walls and HUD elements.
 *
 * Authored in 600x700 local space (P2 is auto-mirrored by +600 on x by PvPCanvas).
 */

import { PvPArena } from "./arenaGenerator";

export const PVP_ARENAS: PvPArena[] = [
  {
    "id": "pvp-craft-01",
    "seed": 10001,
    "name": "Helios Hook",
    "category": "orbital_cluster",
    "modules": [
      "neutron_anchor"
    ],
    "topology": "barycenter_hook",
    "comboSignature": "neutron_anchor::barycenter_hook",
    "difficulty": "STANDARD",
    "description": "Pure gravity slingshot. Aim past Helios so solar gravity hooks your comet smoothly through Alpha, Bravo, and Omega with zero thrust.",
    "featuredObjects": [
      "Helios"
    ],
    "verified": true,
    "startPos": {
      "x": 78,
      "y": 350
    },
    "initialFuel": 45,
    "gravityConstant": 4200,
    "bounds": {
      "minX": 0,
      "maxX": 600,
      "minY": 0,
      "maxY": 700
    },
    "launchZone": {
      "minX": 38,
      "maxX": 118,
      "minY": 280,
      "maxY": 420
    },
    "celestialBodies": [
      {
        "id": "craft01-sun",
        "name": "Helios",
        "type": "sun",
        "pos": {
          "x": 315,
          "y": 360
        },
        "mass": 820,
        "radius": 44,
        "color": "#fbbf24",
        "sprite": "/assets/planets/scorched_1.png"
      }
    ],
    "checkpoints": [
      {
        "id": "craft01-alpha",
        "name": "GATE ALPHA",
        "order": 0,
        "isFinal": false,
        "type": "checkpoint",
        "pos": {
          "x": 406,
          "y": 333
        },
        "radius": 30,
        "completed": false
      },
      {
        "id": "craft01-bravo",
        "name": "GATE BRAVO",
        "order": 1,
        "isFinal": false,
        "type": "checkpoint",
        "pos": {
          "x": 478,
          "y": 464
        },
        "radius": 30,
        "completed": false
      },
      {
        "id": "craft01-omega",
        "name": "OMEGA BEACON",
        "order": 2,
        "isFinal": true,
        "type": "checkpoint",
        "pos": {
          "x": 515,
          "y": 586
        },
        "radius": 34,
        "completed": false
      }
    ],
    "fuelCheckpoints": [
      {
        "id": "craft01-fuel1",
        "name": "FUEL CELL I",
        "pos": {
          "x": 402,
          "y": 423
        },
        "radius": 20,
        "fuelAmount": 35,
        "collected": false
      }
    ],
    "goal": {
      "id": "craft01-omega",
      "name": "OMEGA BEACON",
      "order": 2,
      "isFinal": true,
      "type": "checkpoint",
      "pos": {
        "x": 515,
        "y": 586
      },
      "radius": 34,
      "completed": false
    }
  },
  {
    "id": "pvp-craft-02",
    "seed": 10002,
    "name": "Aerobrake Curve",
    "category": "ringed_aerobrake",
    "modules": [
      "ringed_giant"
    ],
    "topology": "barycenter_hook",
    "comboSignature": "ringed_giant::barycenter_hook",
    "difficulty": "STANDARD",
    "description": "Skim Azurea's upper atmosphere — drag shaves off excess speed at periapsis so gravity tightens your turn straight through all three gates.",
    "featuredObjects": [
      "Azurea",
      "Pebble"
    ],
    "verified": true,
    "startPos": {
      "x": 78,
      "y": 508
    },
    "initialFuel": 45,
    "gravityConstant": 4000,
    "bounds": {
      "minX": 0,
      "maxX": 600,
      "minY": 0,
      "maxY": 700
    },
    "launchZone": {
      "minX": 38,
      "maxX": 118,
      "minY": 440,
      "maxY": 575
    },
    "celestialBodies": [
      {
        "id": "craft02-planet",
        "name": "Azurea",
        "type": "planet",
        "pos": {
          "x": 315,
          "y": 350
        },
        "mass": 780,
        "radius": 40,
        "color": "#38bdf8",
        "atmosphereRadius": 138,
        "atmosphereDrag": 0.006,
        "sprite": "/assets/planets/ocean_1.png"
      },
      {
        "id": "craft02-moon",
        "name": "Pebble",
        "type": "planet",
        "pos": {
          "x": 475,
          "y": 525
        },
        "mass": 280,
        "radius": 22,
        "color": "#94a3b8",
        "sprite": "/assets/planets/rocky_1.png"
      }
    ],
    "checkpoints": [
      {
        "id": "craft02-alpha",
        "name": "GATE ALPHA",
        "order": 0,
        "isFinal": false,
        "type": "checkpoint",
        "pos": {
          "x": 210,
          "y": 326
        },
        "radius": 30,
        "completed": false
      },
      {
        "id": "craft02-bravo",
        "name": "GATE BRAVO",
        "order": 1,
        "isFinal": false,
        "type": "checkpoint",
        "pos": {
          "x": 396,
          "y": 297
        },
        "radius": 30,
        "completed": false
      },
      {
        "id": "craft02-omega",
        "name": "OMEGA BEACON",
        "order": 2,
        "isFinal": true,
        "type": "checkpoint",
        "pos": {
          "x": 465,
          "y": 401
        },
        "radius": 34,
        "completed": false
      }
    ],
    "fuelCheckpoints": [
      {
        "id": "craft02-fuel1",
        "name": "FUEL CELL I",
        "pos": {
          "x": 293,
          "y": 224
        },
        "radius": 20,
        "fuelAmount": 35,
        "collected": false
      }
    ],
    "goal": {
      "id": "craft02-omega",
      "name": "OMEGA BEACON",
      "order": 2,
      "isFinal": true,
      "type": "checkpoint",
      "pos": {
        "x": 465,
        "y": 401
      },
      "radius": 34,
      "completed": false
    }
  },
  {
    "id": "pvp-craft-03",
    "seed": 10003,
    "name": "Binary Slalom",
    "category": "binary_barycenter",
    "modules": [
      "binary_dwarfs"
    ],
    "topology": "slalom_weave",
    "comboSignature": "binary_dwarfs::slalom_weave",
    "difficulty": "STANDARD",
    "description": "Thread the S-curve between twin suns. Let Alpha Solar bend you into the saddle point so Beta Solar slingshots you through Bravo and Omega.",
    "featuredObjects": [
      "Alpha Solar",
      "Beta Solar"
    ],
    "verified": true,
    "startPos": {
      "x": 78,
      "y": 535
    },
    "initialFuel": 50,
    "gravityConstant": 3800,
    "bounds": {
      "minX": 0,
      "maxX": 600,
      "minY": 0,
      "maxY": 700
    },
    "launchZone": {
      "minX": 38,
      "maxX": 118,
      "minY": 470,
      "maxY": 600
    },
    "celestialBodies": [
      {
        "id": "craft03-sun1",
        "name": "Alpha Solar",
        "type": "sun",
        "pos": {
          "x": 255,
          "y": 395
        },
        "mass": 620,
        "radius": 36,
        "color": "#f59e0b",
        "sprite": "/assets/planets/scorched_2.png"
      },
      {
        "id": "craft03-sun2",
        "name": "Beta Solar",
        "type": "sun",
        "pos": {
          "x": 405,
          "y": 245
        },
        "mass": 620,
        "radius": 36,
        "color": "#f97316",
        "sprite": "/assets/planets/volcanic_1.png"
      }
    ],
    "checkpoints": [
      {
        "id": "craft03-alpha",
        "name": "GATE ALPHA",
        "order": 0,
        "isFinal": false,
        "type": "checkpoint",
        "pos": {
          "x": 184,
          "y": 302
        },
        "radius": 30,
        "completed": false
      },
      {
        "id": "craft03-bravo",
        "name": "GATE BRAVO",
        "order": 1,
        "isFinal": false,
        "type": "checkpoint",
        "pos": {
          "x": 330,
          "y": 207
        },
        "radius": 30,
        "completed": false
      },
      {
        "id": "craft03-omega",
        "name": "OMEGA BEACON",
        "order": 2,
        "isFinal": true,
        "type": "checkpoint",
        "pos": {
          "x": 515,
          "y": 245
        },
        "radius": 34,
        "completed": false
      }
    ],
    "fuelCheckpoints": [
      {
        "id": "craft03-fuel1",
        "name": "FUEL CELL I",
        "pos": {
          "x": 280,
          "y": 294
        },
        "radius": 20,
        "fuelAmount": 35,
        "collected": false
      }
    ],
    "goal": {
      "id": "craft03-omega",
      "name": "OMEGA BEACON",
      "order": 2,
      "isFinal": true,
      "type": "checkpoint",
      "pos": {
        "x": 515,
        "y": 245
      },
      "radius": 34,
      "completed": false
    }
  },
  {
    "id": "pvp-craft-04",
    "seed": 10004,
    "name": "Repulsor Bank",
    "category": "dark_anomaly",
    "modules": [
      "dark_repulsor"
    ],
    "topology": "rift_crossing",
    "comboSignature": "dark_repulsor::rift_crossing",
    "difficulty": "TACTICAL",
    "description": "Anti-Sol repels every comet. Bank off its repulsive cushion so it deflects you straight into Gaea's gravitational capture curve.",
    "featuredObjects": [
      "Anti-Sol",
      "Gaea"
    ],
    "verified": true,
    "startPos": {
      "x": 78,
      "y": 523
    },
    "initialFuel": 50,
    "gravityConstant": 3800,
    "bounds": {
      "minX": 0,
      "maxX": 600,
      "minY": 0,
      "maxY": 700
    },
    "launchZone": {
      "minX": 38,
      "maxX": 118,
      "minY": 455,
      "maxY": 590
    },
    "celestialBodies": [
      {
        "id": "craft04-antisun",
        "name": "Anti-Sol",
        "type": "negative_sun",
        "pos": {
          "x": 255,
          "y": 410
        },
        "mass": -520,
        "radius": 38,
        "color": "#ec4899",
        "sprite": "/assets/planets/exotic_1.png"
      },
      {
        "id": "craft04-anchor",
        "name": "Gaea",
        "type": "planet",
        "pos": {
          "x": 400,
          "y": 265
        },
        "mass": 780,
        "radius": 34,
        "color": "#22c55e",
        "atmosphereRadius": 82,
        "atmosphereDrag": 0.0035,
        "sprite": "/assets/planets/ocean_2.png"
      }
    ],
    "checkpoints": [
      {
        "id": "craft04-alpha",
        "name": "GATE ALPHA",
        "order": 0,
        "isFinal": false,
        "type": "checkpoint",
        "pos": {
          "x": 184,
          "y": 357
        },
        "radius": 30,
        "completed": false
      },
      {
        "id": "craft04-bravo",
        "name": "GATE BRAVO",
        "order": 1,
        "isFinal": false,
        "type": "checkpoint",
        "pos": {
          "x": 146,
          "y": 257
        },
        "radius": 30,
        "completed": false
      },
      {
        "id": "craft04-omega",
        "name": "OMEGA BEACON",
        "order": 2,
        "isFinal": true,
        "type": "checkpoint",
        "pos": {
          "x": 99,
          "y": 110
        },
        "radius": 34,
        "completed": false
      }
    ],
    "fuelCheckpoints": [
      {
        "id": "craft04-fuel1",
        "name": "FUEL CELL I",
        "pos": {
          "x": 232,
          "y": 287
        },
        "radius": 20,
        "fuelAmount": 35,
        "collected": false
      }
    ],
    "goal": {
      "id": "craft04-omega",
      "name": "OMEGA BEACON",
      "order": 2,
      "isFinal": true,
      "type": "checkpoint",
      "pos": {
        "x": 99,
        "y": 110
      },
      "radius": 34,
      "completed": false
    }
  },
  {
    "id": "pvp-craft-05",
    "seed": 10005,
    "name": "Solar Wind Reef",
    "category": "solar_wind_canyon",
    "modules": [
      "solar_wind"
    ],
    "topology": "barycenter_hook",
    "comboSignature": "solar_wind::barycenter_hook",
    "difficulty": "TACTICAL",
    "description": "Betelgeuse's coronal wind pushes outward against its own gravity. Ride the equilibrium ridge to sweep around the star into Omega.",
    "featuredObjects": [
      "Betelgeuse",
      "Cinder"
    ],
    "verified": true,
    "startPos": {
      "x": 78,
      "y": 530
    },
    "initialFuel": 50,
    "gravityConstant": 4100,
    "bounds": {
      "minX": 0,
      "maxX": 600,
      "minY": 0,
      "maxY": 700
    },
    "launchZone": {
      "minX": 38,
      "maxX": 118,
      "minY": 465,
      "maxY": 595
    },
    "celestialBodies": [
      {
        "id": "craft05-redgiant",
        "name": "Betelgeuse",
        "type": "red_giant",
        "pos": {
          "x": 315,
          "y": 350
        },
        "mass": 880,
        "radius": 44,
        "color": "#ef4444",
        "windRadius": 190,
        "windForce": 290,
        "sprite": "/assets/planets/volcanic_2.png"
      },
      {
        "id": "craft05-rock",
        "name": "Cinder",
        "type": "planet",
        "pos": {
          "x": 475,
          "y": 215
        },
        "mass": 340,
        "radius": 25,
        "color": "#94a3b8",
        "sprite": "/assets/planets/rocky_2.png"
      }
    ],
    "checkpoints": [
      {
        "id": "craft05-alpha",
        "name": "GATE ALPHA",
        "order": 0,
        "isFinal": false,
        "type": "checkpoint",
        "pos": {
          "x": 180,
          "y": 344
        },
        "radius": 30,
        "completed": false
      },
      {
        "id": "craft05-bravo",
        "name": "GATE BRAVO",
        "order": 1,
        "isFinal": false,
        "type": "checkpoint",
        "pos": {
          "x": 316,
          "y": 217
        },
        "radius": 30,
        "completed": false
      },
      {
        "id": "craft05-omega",
        "name": "OMEGA BEACON",
        "order": 2,
        "isFinal": true,
        "type": "checkpoint",
        "pos": {
          "x": 413,
          "y": 169
        },
        "radius": 34,
        "completed": false
      }
    ],
    "fuelCheckpoints": [
      {
        "id": "craft05-fuel1",
        "name": "FUEL CELL I",
        "pos": {
          "x": 203,
          "y": 235
        },
        "radius": 20,
        "fuelAmount": 35,
        "collected": false
      }
    ],
    "goal": {
      "id": "craft05-omega",
      "name": "OMEGA BEACON",
      "order": 2,
      "isFinal": true,
      "type": "checkpoint",
      "pos": {
        "x": 413,
        "y": 169
      },
      "radius": 34,
      "completed": false
    }
  },
  {
    "id": "pvp-craft-06",
    "seed": 10006,
    "name": "Wormhole Express",
    "category": "wormhole_bridge",
    "modules": [
      "wormhole"
    ],
    "topology": "rift_crossing",
    "comboSignature": "wormhole::rift_crossing",
    "difficulty": "TACTICAL",
    "description": "Thread Alpha straight into Event Horizon A. Your entry vector sets the White Hole exit arc around Crux through Bravo and Omega.",
    "featuredObjects": [
      "Event Horizon A",
      "Event Horizon B",
      "Crux"
    ],
    "verified": true,
    "startPos": {
      "x": 78,
      "y": 528
    },
    "initialFuel": 45,
    "gravityConstant": 3200,
    "bounds": {
      "minX": 0,
      "maxX": 600,
      "minY": 0,
      "maxY": 700
    },
    "launchZone": {
      "minX": 38,
      "maxX": 118,
      "minY": 460,
      "maxY": 595
    },
    "celestialBodies": [
      {
        "id": "craft06-bh-a",
        "name": "Event Horizon A",
        "type": "black_hole",
        "pos": {
          "x": 255,
          "y": 440
        },
        "mass": 360,
        "radius": 28,
        "color": "#7c3aed",
        "linkedBodyId": "craft06-wh-b",
        "pairLabel": "A",
        "exitSpeedMultiplier": 1,
        "exitAngleOffset": 0.3
      },
      {
        "id": "craft06-wh-b",
        "name": "Event Horizon B",
        "type": "white_hole",
        "pos": {
          "x": 245,
          "y": 205
        },
        "mass": -90,
        "radius": 22,
        "color": "#e9d5ff",
        "linkedBodyId": "craft06-bh-a",
        "pairLabel": "A"
      },
      {
        "id": "craft06-anchor",
        "name": "Crux",
        "type": "sun",
        "pos": {
          "x": 405,
          "y": 315
        },
        "mass": 680,
        "radius": 34,
        "color": "#f59e0b",
        "sprite": "/assets/planets/scorched_1.png"
      }
    ],
    "checkpoints": [
      {
        "id": "craft06-alpha",
        "name": "GATE ALPHA",
        "order": 0,
        "isFinal": false,
        "type": "checkpoint",
        "pos": {
          "x": 169,
          "y": 435
        },
        "radius": 30,
        "completed": false
      },
      {
        "id": "craft06-bravo",
        "name": "GATE BRAVO",
        "order": 1,
        "isFinal": false,
        "type": "checkpoint",
        "pos": {
          "x": 399,
          "y": 206
        },
        "radius": 30,
        "completed": false
      },
      {
        "id": "craft06-omega",
        "name": "OMEGA BEACON",
        "order": 2,
        "isFinal": true,
        "type": "checkpoint",
        "pos": {
          "x": 514,
          "y": 218
        },
        "radius": 34,
        "completed": false
      }
    ],
    "fuelCheckpoints": [
      {
        "id": "craft06-fuel1",
        "name": "FUEL CELL I",
        "pos": {
          "x": 286,
          "y": 258
        },
        "radius": 20,
        "fuelAmount": 35,
        "collected": false
      }
    ],
    "goal": {
      "id": "craft06-omega",
      "name": "OMEGA BEACON",
      "order": 2,
      "isFinal": true,
      "type": "checkpoint",
      "pos": {
        "x": 514,
        "y": 218
      },
      "radius": 34,
      "completed": false
    }
  },
  {
    "id": "pvp-craft-07",
    "seed": 10007,
    "name": "Cryo Slipstream",
    "category": "cryo_vortex",
    "modules": [
      "cryo_vortex"
    ],
    "topology": "orbital_gauntlet",
    "comboSignature": "cryo_vortex::orbital_gauntlet",
    "difficulty": "TACTICAL",
    "description": "Enter Glacius's frost vortex prograde — its swirling slipstream accelerates and curls your trajectory cleanly through all three gates.",
    "featuredObjects": [
      "Glacius",
      "Rime"
    ],
    "verified": true,
    "startPos": {
      "x": 78,
      "y": 498
    },
    "initialFuel": 50,
    "gravityConstant": 1500,
    "bounds": {
      "minX": 0,
      "maxX": 600,
      "minY": 0,
      "maxY": 700
    },
    "launchZone": {
      "minX": 38,
      "maxX": 118,
      "minY": 430,
      "maxY": 565
    },
    "celestialBodies": [
      {
        "id": "craft07-cryo",
        "name": "Glacius",
        "type": "ice_giant",
        "pos": {
          "x": 315,
          "y": 340
        },
        "mass": 410,
        "radius": 40,
        "color": "#7dd3fc",
        "atmosphereRadius": 155,
        "atmosphereDrag": 0.0045,
        "swirlForce": 320,
        "swirlDirection": 1,
        "sprite": "/assets/planets/ice_giant_1.png"
      },
      {
        "id": "craft07-anchor",
        "name": "Rime",
        "type": "planet",
        "pos": {
          "x": 485,
          "y": 525
        },
        "mass": 200,
        "radius": 23,
        "color": "#cbd5e1",
        "sprite": "/assets/planets/frozen_2.png"
      }
    ],
    "checkpoints": [
      {
        "id": "craft07-alpha",
        "name": "GATE ALPHA",
        "order": 0,
        "isFinal": false,
        "type": "checkpoint",
        "pos": {
          "x": 400,
          "y": 370
        },
        "radius": 30,
        "completed": false
      },
      {
        "id": "craft07-bravo",
        "name": "GATE BRAVO",
        "order": 1,
        "isFinal": false,
        "type": "checkpoint",
        "pos": {
          "x": 388,
          "y": 473
        },
        "radius": 30,
        "completed": false
      },
      {
        "id": "craft07-omega",
        "name": "OMEGA BEACON",
        "order": 2,
        "isFinal": true,
        "type": "checkpoint",
        "pos": {
          "x": 317,
          "y": 603
        },
        "radius": 34,
        "completed": false
      }
    ],
    "fuelCheckpoints": [
      {
        "id": "craft07-fuel1",
        "name": "FUEL CELL I",
        "pos": {
          "x": 486,
          "y": 399
        },
        "radius": 20,
        "fuelAmount": 35,
        "collected": false
      }
    ],
    "goal": {
      "id": "craft07-omega",
      "name": "OMEGA BEACON",
      "order": 2,
      "isFinal": true,
      "type": "checkpoint",
      "pos": {
        "x": 317,
        "y": 603
      },
      "radius": 34,
      "completed": false
    }
  },
  {
    "id": "pvp-craft-08",
    "seed": 10008,
    "name": "Pulsar Slingshot",
    "category": "pulsar_corridor",
    "modules": [
      "pulsar"
    ],
    "topology": "slalom_weave",
    "comboSignature": "pulsar::slalom_weave",
    "difficulty": "EXTREME",
    "description": "A dense pulsar paired with a ringed gas giant. Read the deep gravity whip and release cleanly between sweeps of the twin plasma beams.",
    "featuredObjects": [
      "PSR-7",
      "Saturnis"
    ],
    "verified": true,
    "startPos": {
      "x": 78,
      "y": 533
    },
    "initialFuel": 50,
    "gravityConstant": 4000,
    "bounds": {
      "minX": 0,
      "maxX": 600,
      "minY": 0,
      "maxY": 700
    },
    "launchZone": {
      "minX": 38,
      "maxX": 118,
      "minY": 470,
      "maxY": 595
    },
    "celestialBodies": [
      {
        "id": "craft08-pulsar",
        "name": "PSR-7",
        "type": "pulsar",
        "pos": {
          "x": 310,
          "y": 360
        },
        "mass": 760,
        "radius": 21,
        "color": "#a78bfa",
        "beamAngle": 0.35,
        "beamRotationSpeed": 1.05,
        "beamRange": 215,
        "beamHalfWidth": 0.13,
        "beamPushAccel": 380,
        "sprite": "/assets/planets/Dead_2.png"
      },
      {
        "id": "craft08-ringed",
        "name": "Saturnis",
        "type": "gas_giant",
        "pos": {
          "x": 465,
          "y": 215
        },
        "mass": 480,
        "radius": 30,
        "color": "#d4a373",
        "atmosphereRadius": 72,
        "atmosphereDrag": 0.0038,
        "ringInnerRadius": 44,
        "ringOuterRadius": 68,
        "ringTilt": -0.35,
        "ringDrag": 0.0025,
        "sprite": "/assets/planets/gas_1.png"
      }
    ],
    "checkpoints": [
      {
        "id": "craft08-alpha",
        "name": "GATE ALPHA",
        "order": 0,
        "isFinal": false,
        "type": "checkpoint",
        "pos": {
          "x": 173,
          "y": 308
        },
        "radius": 30,
        "completed": false
      },
      {
        "id": "craft08-bravo",
        "name": "GATE BRAVO",
        "order": 1,
        "isFinal": false,
        "type": "checkpoint",
        "pos": {
          "x": 309,
          "y": 193
        },
        "radius": 30,
        "completed": false
      },
      {
        "id": "craft08-omega",
        "name": "OMEGA BEACON",
        "order": 2,
        "isFinal": true,
        "type": "checkpoint",
        "pos": {
          "x": 410,
          "y": 151
        },
        "radius": 34,
        "completed": false
      }
    ],
    "fuelCheckpoints": [
      {
        "id": "craft08-fuel1",
        "name": "FUEL CELL I",
        "pos": {
          "x": 267,
          "y": 287
        },
        "radius": 20,
        "fuelAmount": 35,
        "collected": false
      }
    ],
    "goal": {
      "id": "craft08-omega",
      "name": "OMEGA BEACON",
      "order": 2,
      "isFinal": true,
      "type": "checkpoint",
      "pos": {
        "x": 410,
        "y": 151
      },
      "radius": 34,
      "completed": false
    }
  },
  {
    "id": "pvp-craft-09",
    "seed": 10009,
    "name": "Orbital Clockwork",
    "category": "orbital_cluster",
    "modules": [
      "neutron_anchor"
    ],
    "topology": "orbital_gauntlet",
    "comboSignature": "neutron_anchor::orbital_gauntlet",
    "difficulty": "EXTREME",
    "description": "Two counter-orbiting moons reshape Solaris's gravity well in real time. Find the harmonic window and let the star swing you through all three gates.",
    "featuredObjects": [
      "Solaris",
      "Phobos",
      "Deimos"
    ],
    "verified": true,
    "startPos": {
      "x": 78,
      "y": 350
    },
    "initialFuel": 55,
    "gravityConstant": 4000,
    "bounds": {
      "minX": 0,
      "maxX": 600,
      "minY": 0,
      "maxY": 700
    },
    "launchZone": {
      "minX": 38,
      "maxX": 118,
      "minY": 280,
      "maxY": 420
    },
    "celestialBodies": [
      {
        "id": "craft09-sun",
        "name": "Solaris",
        "type": "sun",
        "pos": {
          "x": 315,
          "y": 355
        },
        "mass": 780,
        "radius": 40,
        "color": "#f59e0b",
        "sprite": "/assets/planets/scorched_2.png"
      },
      {
        "id": "craft09-moon1",
        "name": "Phobos",
        "type": "planetoid",
        "pos": {
          "x": 460,
          "y": 355
        },
        "mass": 165,
        "radius": 16,
        "color": "#f43f5e",
        "orbitCenter": {
          "x": 315,
          "y": 355
        },
        "orbitRadius": 145,
        "orbitSpeed": 0.68,
        "orbitAngle": 0,
        "sprite": "/assets/planets/Dead_1.png"
      },
      {
        "id": "craft09-moon2",
        "name": "Deimos",
        "type": "planetoid",
        "pos": {
          "x": 95,
          "y": 355
        },
        "mass": 150,
        "radius": 15,
        "color": "#06b6d4",
        "orbitCenter": {
          "x": 315,
          "y": 355
        },
        "orbitRadius": 220,
        "orbitSpeed": -0.44,
        "orbitAngle": 3.141592653589793,
        "sprite": "/assets/planets/frozen_1.png"
      }
    ],
    "checkpoints": [
      {
        "id": "craft09-alpha",
        "name": "GATE ALPHA",
        "order": 0,
        "isFinal": false,
        "type": "checkpoint",
        "pos": {
          "x": 273,
          "y": 277
        },
        "radius": 30,
        "completed": false
      },
      {
        "id": "craft09-bravo",
        "name": "GATE BRAVO",
        "order": 1,
        "isFinal": false,
        "type": "checkpoint",
        "pos": {
          "x": 413,
          "y": 414
        },
        "radius": 30,
        "completed": false
      },
      {
        "id": "craft09-omega",
        "name": "OMEGA BEACON",
        "order": 2,
        "isFinal": true,
        "type": "checkpoint",
        "pos": {
          "x": 405,
          "y": 601
        },
        "radius": 34,
        "completed": false
      }
    ],
    "fuelCheckpoints": [
      {
        "id": "craft09-fuel1",
        "name": "FUEL CELL I",
        "pos": {
          "x": 404,
          "y": 282
        },
        "radius": 20,
        "fuelAmount": 35,
        "collected": false
      }
    ],
    "goal": {
      "id": "craft09-omega",
      "name": "OMEGA BEACON",
      "order": 2,
      "isFinal": true,
      "type": "checkpoint",
      "pos": {
        "x": 405,
        "y": 601
      },
      "radius": 34,
      "completed": false
    }
  },
  {
    "id": "pvp-craft-10",
    "seed": 10010,
    "name": "Penrose Horizon",
    "category": "kerr_singularity",
    "modules": [
      "kerr_singularity"
    ],
    "topology": "twin_conduit",
    "comboSignature": "kerr_singularity::twin_conduit",
    "difficulty": "EXTREME",
    "description": "Skim Kerr Prime's spinning ergosphere prograde to harvest a Penrose slingshot — spacetime frame-dragging whips you cleanly through all three gates.",
    "featuredObjects": [
      "Kerr Prime",
      "Ironveil"
    ],
    "verified": true,
    "startPos": {
      "x": 78,
      "y": 513
    },
    "initialFuel": 50,
    "gravityConstant": 2800,
    "bounds": {
      "minX": 0,
      "maxX": 600,
      "minY": 0,
      "maxY": 700
    },
    "launchZone": {
      "minX": 38,
      "maxX": 118,
      "minY": 440,
      "maxY": 585
    },
    "celestialBodies": [
      {
        "id": "craft10-kerr",
        "name": "Kerr Prime",
        "type": "black_hole",
        "pos": {
          "x": 305,
          "y": 355
        },
        "mass": 540,
        "radius": 26,
        "color": "#000000",
        "ergosphereRadius": 128,
        "spinDirection": 1,
        "frameDragForce": 360,
        "accretionTilt": 0.45
      },
      {
        "id": "craft10-anchor",
        "name": "Ironveil",
        "type": "planet",
        "pos": {
          "x": 475,
          "y": 495
        },
        "mass": 320,
        "radius": 26,
        "color": "#78716c",
        "atmosphereRadius": 68,
        "atmosphereDrag": 0.003,
        "sprite": "/assets/planets/rocky_2.png"
      }
    ],
    "checkpoints": [
      {
        "id": "craft10-alpha",
        "name": "GATE ALPHA",
        "order": 0,
        "isFinal": false,
        "type": "checkpoint",
        "pos": {
          "x": 179,
          "y": 393
        },
        "radius": 30,
        "completed": false
      },
      {
        "id": "craft10-bravo",
        "name": "GATE BRAVO",
        "order": 1,
        "isFinal": false,
        "type": "checkpoint",
        "pos": {
          "x": 368,
          "y": 306
        },
        "radius": 30,
        "completed": false
      },
      {
        "id": "craft10-omega",
        "name": "OMEGA BEACON",
        "order": 2,
        "isFinal": true,
        "type": "checkpoint",
        "pos": {
          "x": 480,
          "y": 310
        },
        "radius": 34,
        "completed": false
      }
    ],
    "fuelCheckpoints": [
      {
        "id": "craft10-fuel1",
        "name": "FUEL CELL I",
        "pos": {
          "x": 212,
          "y": 301
        },
        "radius": 20,
        "fuelAmount": 35,
        "collected": false
      }
    ],
    "goal": {
      "id": "craft10-omega",
      "name": "OMEGA BEACON",
      "order": 2,
      "isFinal": true,
      "type": "checkpoint",
      "pos": {
        "x": 480,
        "y": 310
      },
      "radius": 34,
      "completed": false
    }
  }
];

export const TOTAL_ARENAS = PVP_ARENAS.length; // 10
