import { Vector2D } from "../core/types";
import {
  ControllerConfig,
  DEFAULT_CONTROLLER_CONFIG,
  loadControllerConfig,
} from "./controllerConfig";
import { haptics } from "./haptics";

export type ControlDevice = "controller";

export interface PlayerActionState {
  aimVector: Vector2D;
  aimPower: number; // 0.05 to 1.0
  speedPercent: number; // 0 to 100
  isAiming: boolean;
  requestLaunch: boolean;
  posDelta: Vector2D; // Movement vector from D-pad
  positionConfirmed: boolean; // Confirmed by button
  thrustPrograde: boolean;
  thrustRetrograde: boolean;
  thrustPerpLeft: boolean;
  thrustPerpRight: boolean;
  /** Deadzone-normalized Right Joystick maneuver vector (-1..1 each axis) */
  maneuverVector: Vector2D;
  /** Analog mid-flight speed throttle from LT + Right Stick (-1 = max brake, +1 = max boost) */
  speedThrottle: number;
  /** True while Left Trigger [LT] speed-control modifier is engaged mid-flight */
  speedShiftActive: boolean;
  rawLx: number;
  rawRx: number;
  rawRy: number;
  rawLt: number;
}

export class PvPInputManager {
  // Assigned Gamepad Indices for Left (P1) and Right (P2) Screens
  public p1GamepadIndex: number = 0;
  public p2GamepadIndex: number | null = 1;
  public singleControllerMode: boolean = false;

  public p1Mode: ControlDevice = "controller";
  public p2Mode: ControlDevice = "controller";
  public splitX: number = 600;

  public config: ControllerConfig = DEFAULT_CONTROLLER_CONFIG;

  // Smoothed Aiming state for Player 1 (radians: 0 = East/Right)
  private p1AimAngle = 0;
  private p1AimPower = 0.65;
  private p1HasAim = false;
  public p1PositionConfirmed = false;
  private prevP1ConfirmBtn = false;

  // Smoothed Aiming state for Player 2 (radians)
  private p2AimAngle = 0;
  private p2AimPower = 0.65;
  private p2HasAim = false;
  public p2PositionConfirmed = false;
  private prevP2ConfirmBtn = false;

  // Gamepad button memory for triggers / releases & Hall-effect speed notch detents
  private p1GpLaunchHeld = false;
  private p2GpLaunchHeld = false;
  private p1LaunchButtonsCleared = false;
  private p2LaunchButtonsCleared = false;
  private prevP1RestartBtn = true;
  private prevP2RestartBtn = true;
  private prevP1MenuBtn = true;
  private prevP2MenuBtn = true;
  private prevP1BriefingBtn = true;
  private prevP2BriefingBtn = true;
  private prevP1RetryBtn = true;
  private prevP2RetryBtn = true;
  private prevP1AdvanceBtn = true;
  private prevP2AdvanceBtn = true;
  private p1LastSpeedNotch = 6;
  private p2LastSpeedNotch = 6;

  private lastTime: number = performance.now();

  public onRestartRequest?: () => void;
  public onPlayerRelaunch?: (player: 1 | 2) => void;
  public onRetryRequest?: () => void;
  public onMenuRequest?: () => void;
  public onBriefingRequest?: () => void;

  constructor() {
    this.config = loadControllerConfig();
  }

  public setConfig(config: ControllerConfig) {
    this.config = config;
  }

  public destroy() {
    // Pure controller input - no window DOM listeners to detach
  }

  /**
   * Helper: Count active connected gamepads
   */
  public static getConnectedGamepads(): Gamepad[] {
    if (typeof navigator === "undefined" || !navigator.getGamepads) return [];
    const gps = navigator.getGamepads();
    const active: Gamepad[] = [];
    for (let i = 0; i < gps.length; i++) {
      const g = gps[i];
      if (g && g.connected) active.push(g);
    }
    return active;
  }

  public static getConnectedGamepadsCount(): number {
    return this.getConnectedGamepads().length;
  }

  /**
   * Retrieves specific Gamepad by assigned index with strict isolation.
   * Player 1 is ALWAYS mapped to p1GamepadIndex (Left Screen).
   * Player 2 is ALWAYS mapped to p2GamepadIndex (Right Screen).
   * Player 2 NEVER reads Player 1's gamepad (zero crosstalk).
   */
  public getGamepadForPlayer(playerIndex: 1 | 2): Gamepad | null {
    if (typeof navigator === "undefined" || !navigator.getGamepads) return null;
    const gamepads = navigator.getGamepads();

    if (playerIndex === 1) {
      if (this.p1GamepadIndex >= 0 && this.p1GamepadIndex < gamepads.length) {
        const gp = gamepads[this.p1GamepadIndex];
        if (gp && gp.connected) return gp;
      }
      // Fallback: first connected gamepad
      const active = PvPInputManager.getConnectedGamepads();
      return active[0] || null;
    } else {
      if (this.singleControllerMode || this.p2GamepadIndex === null) {
        return null; // Player 2 is strictly disabled in single controller mode
      }
      // Strict isolation: Player 2 can NEVER read Player 1's gamepad
      if (this.p2GamepadIndex === this.p1GamepadIndex) {
        return null;
      }
      if (this.p2GamepadIndex >= 0 && this.p2GamepadIndex < gamepads.length) {
        const gp = gamepads[this.p2GamepadIndex];
        if (gp && gp.connected) return gp;
      }
      return null;
    }
  }

  /**
   * Instantaneous B-Button Allocation Resolver:
   * Whichever controller presses the B button (Button 1) is assigned Player 1 (Left Screen).
   * The remaining connected controller is automatically assigned Player 2 (Right Screen).
   */
  public static resolveAllocationOnBPress(
    pressedIndex: number,
    connectedPads: Gamepad[]
  ): { p1Index: number; p2Index: number | null; singleMode: boolean } {
    const p1Index = pressedIndex;
    const otherPads = connectedPads.filter(
      (p) => p && p.connected && p.index !== pressedIndex
    );

    if (otherPads.length > 0) {
      return {
        p1Index,
        p2Index: otherPads[0].index,
        singleMode: false,
      };
    } else {
      return {
        p1Index,
        p2Index: null,
        singleMode: true,
      };
    }
  }

  private getDeltaTime(): number {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;
    return dt > 0 ? dt : 0.016;
  }

  public resetForNewRound() {
    this.p1PositionConfirmed = false;
    this.p2PositionConfirmed = false;
    this.p1GpLaunchHeld = false;
    this.p2GpLaunchHeld = false;
    this.p1LaunchButtonsCleared = false;
    this.p2LaunchButtonsCleared = false;
    this.prevP1ConfirmBtn = true;
    this.prevP2ConfirmBtn = true;
    this.prevP1RestartBtn = true;
    this.prevP2RestartBtn = true;
    this.prevP1MenuBtn = true;
    this.prevP2MenuBtn = true;
    this.prevP1BriefingBtn = true;
    this.prevP2BriefingBtn = true;
    this.prevP1RetryBtn = true;
    this.prevP2RetryBtn = true;
    this.prevP1AdvanceBtn = true;
    this.prevP2AdvanceBtn = true;
  }

  /**
   * Immediately locks a player's trigger/launch state so they cannot fire or
   * maneuver their comet after the opponent completes the level.
   */
  public lockPlayer(playerIndex: 1 | 2) {
    if (playerIndex === 1) {
      this.p1GpLaunchHeld = false;
      this.p1LaunchButtonsCleared = false;
      this.prevP1ConfirmBtn = true;
    } else {
      this.p2GpLaunchHeld = false;
      this.p2LaunchButtonsCleared = false;
      this.prevP2ConfirmBtn = true;
    }
  }

  /**
   * Resets a single player's aiming/launch latch when their comet respawns
   * mid-stage within the 1-minute clock so held triggers don't immediately re-fire.
   */
  public resetPlayerForRespawn(playerIndex: 1 | 2) {
    if (playerIndex === 1) {
      this.p1PositionConfirmed = false;
      this.p1GpLaunchHeld = false;
      this.p1LaunchButtonsCleared = false;
      this.prevP1ConfirmBtn = true;
      this.prevP1RestartBtn = true;
    } else {
      this.p2PositionConfirmed = false;
      this.p2GpLaunchHeld = false;
      this.p2LaunchButtonsCleared = false;
      this.prevP2ConfirmBtn = true;
      this.prevP2RestartBtn = true;
    }
  }

  /**
   * Keeps button-edge memory synced while paused so releasing or holding a
   * modal button never causes a phantom trigger on the first gameplay frame.
   */
  public syncPausedState() {
    this.p1GpLaunchHeld = false;
    this.p2GpLaunchHeld = false;
    this.p1LaunchButtonsCleared = false;
    this.p2LaunchButtonsCleared = false;

    const gp1 = this.getGamepadForPlayer(1);
    if (gp1) {
      this.prevP1ConfirmBtn = !!(gp1.buttons[0]?.pressed || gp1.buttons[2]?.pressed);
      this.prevP1RestartBtn = !!gp1.buttons[3]?.pressed;
      this.prevP1RetryBtn = !!gp1.buttons[2]?.pressed;
      this.prevP1AdvanceBtn = !!gp1.buttons[0]?.pressed;
      this.prevP1MenuBtn = !!gp1.buttons[9]?.pressed;
      this.prevP1BriefingBtn = !!gp1.buttons[8]?.pressed;
    } else {
      this.prevP1ConfirmBtn = true;
      this.prevP1RestartBtn = true;
      this.prevP1RetryBtn = true;
      this.prevP1AdvanceBtn = true;
      this.prevP1MenuBtn = true;
      this.prevP1BriefingBtn = true;
    }

    const gp2 = this.getGamepadForPlayer(2);
    if (gp2) {
      this.prevP2ConfirmBtn = !!(gp2.buttons[0]?.pressed || gp2.buttons[2]?.pressed);
      this.prevP2RestartBtn = !!gp2.buttons[3]?.pressed;
      this.prevP2RetryBtn = !!gp2.buttons[2]?.pressed;
      this.prevP2AdvanceBtn = !!gp2.buttons[0]?.pressed;
      this.prevP2MenuBtn = !!gp2.buttons[9]?.pressed;
      this.prevP2BriefingBtn = !!gp2.buttons[8]?.pressed;
    } else {
      this.prevP2ConfirmBtn = true;
      this.prevP2RestartBtn = true;
      this.prevP2RetryBtn = true;
      this.prevP2AdvanceBtn = true;
      this.prevP2MenuBtn = true;
      this.prevP2BriefingBtn = true;
    }
  }

  public getIdleAction(playerIndex: 1 | 2): PlayerActionState {
    const angle = playerIndex === 1 ? this.p1AimAngle : this.p2AimAngle;
    const power = playerIndex === 1 ? this.p1AimPower : this.p2AimPower;
    return {
      aimVector: { x: Math.cos(angle), y: Math.sin(angle) },
      aimPower: power,
      speedPercent: Math.round(power * 100),
      isAiming: false,
      requestLaunch: false,
      posDelta: { x: 0, y: 0 },
      positionConfirmed: playerIndex === 1 ? this.p1PositionConfirmed : this.p2PositionConfirmed,
      thrustPrograde: false,
      thrustRetrograde: false,
      thrustPerpLeft: false,
      thrustPerpRight: false,
      maneuverVector: { x: 0, y: 0 },
      speedThrottle: 0,
      speedShiftActive: false,
      rawLx: 0,
      rawRx: 0,
      rawRy: 0,
      rawLt: 0,
    };
  }

  /**
   * Polls only round-end / HUD navigation buttons (Next [Y]/[A], Retry [X], Menu [Start], Briefing [Back])
   * while keeping all comet aiming, positioning, launching, and thrust strictly locked out.
   */
  public pollRoundOverNavigation(allowRetryOnA: boolean = false) {
    this.p1GpLaunchHeld = false;
    this.p2GpLaunchHeld = false;
    this.p1LaunchButtonsCleared = false;
    this.p2LaunchButtonsCleared = false;

    const pollPad = (player: 1 | 2, gp: Gamepad | null) => {
      if (!gp) return;
      const yPressed = !!gp.buttons[3]?.pressed;
      const xPressed = !!gp.buttons[2]?.pressed;
      const aPressed = !!gp.buttons[0]?.pressed;
      const startPressed = !!gp.buttons[9]?.pressed;
      const backPressed = !!gp.buttons[8]?.pressed;

      const prevY = player === 1 ? this.prevP1RestartBtn : this.prevP2RestartBtn;
      const prevX = player === 1 ? this.prevP1RetryBtn : this.prevP2RetryBtn;
      const prevA = player === 1 ? this.prevP1AdvanceBtn : this.prevP2AdvanceBtn;
      const prevStart = player === 1 ? this.prevP1MenuBtn : this.prevP2MenuBtn;
      const prevBack = player === 1 ? this.prevP1BriefingBtn : this.prevP2BriefingBtn;

      if (player === 1) {
        this.prevP1RestartBtn = yPressed;
        this.prevP1RetryBtn = xPressed;
        this.prevP1AdvanceBtn = aPressed;
        this.prevP1MenuBtn = startPressed;
        this.prevP1BriefingBtn = backPressed;
      } else {
        this.prevP2RestartBtn = yPressed;
        this.prevP2RetryBtn = xPressed;
        this.prevP2AdvanceBtn = aPressed;
        this.prevP2MenuBtn = startPressed;
        this.prevP2BriefingBtn = backPressed;
      }

      if (yPressed && !prevY && this.onRestartRequest) {
        this.onRestartRequest();
      } else if (xPressed && !prevX && this.onRetryRequest) {
        this.onRetryRequest();
      } else if (aPressed && !prevA) {
        if (allowRetryOnA && this.onRetryRequest) {
          this.onRetryRequest();
        } else if (!allowRetryOnA && this.onRestartRequest) {
          this.onRestartRequest();
        }
      } else if (startPressed && !prevStart && this.onMenuRequest) {
        this.onMenuRequest();
      } else if (backPressed && !prevBack && this.onBriefingRequest) {
        this.onBriefingRequest();
      }
    };

    pollPad(1, this.getGamepadForPlayer(1));
    pollPad(2, this.getGamepadForPlayer(2));
  }

  // --- PLAYER 1 ACTION STATE (Strictly Controller Only - Left Screen) ---
  public getP1Action(cometPos: Vector2D, cometState: string, frameDt?: number): PlayerActionState {
    if (cometState === "locked" || cometState === "goal_reached" || cometState === "crashed" || cometState === "out_of_bounds") {
      this.p1GpLaunchHeld = false;
      const gp = this.getGamepadForPlayer(1);
      if (gp) {
        const restartPressed = !!gp.buttons[3]?.pressed;
        const menuPressed = !!gp.buttons[9]?.pressed;
        const briefingPressed = !!gp.buttons[8]?.pressed;
        if (restartPressed && !this.prevP1RestartBtn) {
          if ((cometState === "crashed" || cometState === "out_of_bounds") && this.onPlayerRelaunch) {
            this.onPlayerRelaunch(1);
          }
        } else if (menuPressed && !this.prevP1MenuBtn && this.onMenuRequest) {
          this.onMenuRequest();
        } else if (briefingPressed && !this.prevP1BriefingBtn && this.onBriefingRequest) {
          this.onBriefingRequest();
        }
        this.prevP1RestartBtn = restartPressed;
        this.prevP1MenuBtn = menuPressed;
        this.prevP1BriefingBtn = briefingPressed;
        this.prevP1RetryBtn = !!gp.buttons[2]?.pressed;
        this.prevP1AdvanceBtn = !!gp.buttons[0]?.pressed;
      }
      return this.getIdleAction(1);
    }

    const dt = typeof frameDt === "number" && frameDt > 0 ? frameDt : this.getDeltaTime();
    const isAiming = cometState === "aiming";
    let aimVector: Vector2D = {
      x: Math.cos(this.p1AimAngle),
      y: Math.sin(this.p1AimAngle),
    };
    let aimPower = this.p1AimPower;
    let speedPercent = Math.round(this.p1AimPower * 100);
    let requestLaunch = false;
    let posDelta: Vector2D = { x: 0, y: 0 };
    let thrustPrograde = false;
    let thrustRetrograde = false;
    let thrustPerpLeft = false;
    let thrustPerpRight = false;
    let maneuverVector: Vector2D = { x: 0, y: 0 };
    let speedThrottle = 0;
    let speedShiftActive = false;
    let hasAimInput = false;
    let rawLx = 0;
    let rawRx = 0;
    let rawRy = 0;
    let rawLt = 0;

    const gp = this.getGamepadForPlayer(1);
    if (gp) {
      // 0. Controller HUD shortcuts: [Y] Relaunch own comet while flying (3), [Start] Setup (9), [Back] Recon (8)
      const restartPressed = !!gp.buttons[3]?.pressed;
      const menuPressed = !!gp.buttons[9]?.pressed;
      const briefingPressed = !!gp.buttons[8]?.pressed;
      if (restartPressed && !this.prevP1RestartBtn) {
        if (cometState === "flying" && this.onPlayerRelaunch) {
          this.onPlayerRelaunch(1);
        }
      } else if (menuPressed && !this.prevP1MenuBtn && this.onMenuRequest) {
        this.onMenuRequest();
      } else if (briefingPressed && !this.prevP1BriefingBtn && this.onBriefingRequest) {
        this.onBriefingRequest();
      }
      this.prevP1RestartBtn = restartPressed;
      this.prevP1MenuBtn = menuPressed;
      this.prevP1BriefingBtn = briefingPressed;
      this.prevP1RetryBtn = !!gp.buttons[2]?.pressed;
      this.prevP1AdvanceBtn = !!gp.buttons[0]?.pressed;

      // Sticks
      rawLx = gp.axes[0] || 0;
      const rawLy = (gp.axes[1] || 0) * (this.config.invertY ? -1 : 1);
      rawRx = gp.axes[2] || 0;
      rawRy = (gp.axes[3] || 0) * (this.config.invertY ? -1 : 1);
      const rightStickMag = Math.hypot(rawRx, rawRy);

      // Triggers (Analog values: 0.0 to 1.0)
      rawLt = gp.buttons[6]?.value !== undefined ? gp.buttons[6].value : (gp.buttons[6]?.pressed ? 1.0 : 0);
      const rawRt = gp.buttons[7]?.value !== undefined ? gp.buttons[7].value : (gp.buttons[7]?.pressed ? 1.0 : 0);

      const effectiveSens = this.config.sensitivity;

      // D-Pad buttons: 12=Up, 13=Down, 14=Left, 15=Right
      const dpadLeft = !!gp.buttons[14]?.pressed;
      const dpadRight = !!gp.buttons[15]?.pressed;
      const dpadUp = !!gp.buttons[12]?.pressed;
      const dpadDown = !!gp.buttons[13]?.pressed;
      const anyDpad = dpadLeft || dpadRight || dpadUp || dpadDown;

      // Position confirmation button: [A] (Button 0) or [X] (Button 2)
      const confirmBtnPressed = !!(gp.buttons[0]?.pressed || gp.buttons[2]?.pressed);

      if (isAiming) {
        // 1. D-Pad handles (X, Y) Coordinate Positioning
        const moveSpeed = 240; // px/sec
        if (dpadLeft) posDelta.x -= moveSpeed * dt;
        if (dpadRight) posDelta.x += moveSpeed * dt;
        if (dpadUp) posDelta.y -= moveSpeed * dt;
        if (dpadDown) posDelta.y += moveSpeed * dt;

        // If D-Pad is moved, unlock confirmation to allow active re-positioning
        if (anyDpad && this.p1PositionConfirmed) {
          this.p1PositionConfirmed = false;
        }

        // 2. Button confirms the comet position
        if (confirmBtnPressed && !this.prevP1ConfirmBtn && !this.p1PositionConfirmed) {
          this.p1PositionConfirmed = true;
          haptics.playCoordinateLock(1, gp);
        }

        // 3. Right Thumbstick sets Direction with Ultra-Smooth Aerospace Dampening
        if (rightStickMag > this.config.deadzone) {
          const targetAngle = Math.atan2(rawRy, rawRx);
          let angleDiff = targetAngle - this.p1AimAngle;
          while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
          while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;

          // Progressive Deflection Curve: light tilt = micro precision; full tilt = steady slew
          const normalizedMag = Math.min(
            1.0,
            (rightStickMag - this.config.deadzone) / (1.0 - this.config.deadzone)
          );
          const deflectionScale = Math.pow(normalizedMag, 1.6);

          // Proximity Soft-Landing Dampener: softens angular velocity when close to target angle
          const absDiff = Math.abs(angleDiff);
          const proximityDamp = Math.min(1.0, 0.15 + (absDiff / 0.6) * 0.85);

          // Precision Modifier: Hold LB for Sniper Lock (35% aim slew speed)
          const precisionHold =
            this.config.precisionBumperMode && !!gp.buttons[4]?.pressed;
          const precisionMultiplier = precisionHold ? 0.35 : 1.0;

          // Heavily damped tracking rate (damped from 26 down to 8.2 for buttery smooth aim tracking)
          const trackingMultiplier = 8.2;
          const dampingFactor = Math.max(0.12, 1.0 - this.config.smoothing * 0.85);

          const smoothRate = Math.min(
            1.0,
            dampingFactor * effectiveSens * dt * trackingMultiplier * deflectionScale * proximityDamp * precisionMultiplier
          );

          this.p1AimAngle += angleDiff * smoothRate;
          this.p1HasAim = true;
          hasAimInput = true;
        }

        // 4. Launch speed controlled cleanly by Left Thumbstick (LT is reserved for mid-flight speed combo)
        // Push right to increase launch speed, push left to decrease launch speed
        if (rawLx > 0.12) {
          const boostRate = (rawLx - 0.12) * 0.85 * dt;
          this.p1AimPower = Math.min(1.0, this.p1AimPower + boostRate);
          this.p1HasAim = true;
          hasAimInput = true;
        } else if (rawLx < -0.12) {
          const brakeRate = (-rawLx - 0.12) * 0.85 * dt;
          this.p1AimPower = Math.max(0.05, this.p1AimPower - brakeRate);
          this.p1HasAim = true;
          hasAimInput = true;
        }

        aimVector = {
          x: Math.cos(this.p1AimAngle),
          y: Math.sin(this.p1AimAngle),
        };
        aimPower = Math.max(0.05, Math.min(1.0, this.p1AimPower));
        speedPercent = Math.round(aimPower * 100);

        // Hall-effect magnetic detent micro-tick on every 5% launch speed notch
        const notch1 = Math.floor(speedPercent / 5);
        if (notch1 !== this.p1LastSpeedNotch) {
          this.p1LastSpeedNotch = notch1;
          haptics.playMagneticDetent(1, gp, 0.46);
        }

        // 5. Launch Execution:
        // Require all launch buttons to be released once after round start/unpause to prevent accidental firing
        const anyLaunchTriggerHeld =
          !!gp.buttons[0]?.pressed || rawRt > 0.25 || !!gp.buttons[5]?.pressed;
        if (!this.p1LaunchButtonsCleared) {
          if (!anyLaunchTriggerHeld) {
            this.p1LaunchButtonsCleared = true;
          }
        } else {
          // When position is confirmed: [A] (Button 0), Right Trigger [RT] (Button 7), or [RB] (Button 5)
          const btnLaunch =
            (this.p1PositionConfirmed && !!gp.buttons[0]?.pressed) ||
            rawRt > 0.35 ||
            !!gp.buttons[5]?.pressed;

          if (btnLaunch) {
            this.p1GpLaunchHeld = true;
            hasAimInput = true;
            haptics.updateAimChargeTension(1, gp, aimPower, performance.now());
          } else if (this.p1GpLaunchHeld) {
            requestLaunch = true;
            this.p1GpLaunchHeld = false;
          }
        }
      } else {
        // --- IN-FLIGHT MANEUVER & LT+RIGHT-STICK SPEED CONTROL ---
        // Right Joystick alone: Smooth 360° screen-directional orbital maneuvering/steering.
        // Hold Left Trigger [LT] + Right Joystick: Analog mid-flight speed boost (Up) & brake (Down),
        // scaled smoothly by LT analog pull depth × stick deflection, with subtle X-axis trim.
        // Note: Continuous flight & hull-stress haptics are driven by PvPCanvas via haptics.updateContinuousFlight.
        speedShiftActive = rawLt > 0.1;
        const dz = this.config.deadzone;

        if (rightStickMag > dz) {
          const normMag = Math.min(1.0, (rightStickMag - dz) / Math.max(0.05, 1.0 - dz));
          const curvedMag = Math.pow(normMag, 1.35);
          const nx = (rawRx / rightStickMag) * curvedMag;
          const ny = (rawRy / rightStickMag) * curvedMag;

          if (speedShiftActive) {
            const ltFactor = Math.min(1.0, (rawLt - 0.1) / 0.85);
            const throttleGain = 0.45 + 0.55 * ltFactor;
            // Stick UP (ny < 0) increases speed (+); Stick DOWN (ny > 0) decreases speed (-)
            if (Math.abs(rawRy) > dz) {
              const ryNorm = Math.min(1.0, (Math.abs(rawRy) - dz) / Math.max(0.05, 1.0 - dz));
              const rySign = rawRy < 0 ? 1 : -1;
              speedThrottle = rySign * Math.pow(ryNorm, 1.25) * throttleGain;
            }
            // Allow gentle lateral steering trim via X-axis while adjusting speed
            maneuverVector = { x: nx * 0.55, y: 0 };
          } else {
            // Pure orbital maneuvering via Right Joystick
            maneuverVector = { x: nx, y: ny };
          }

          thrustPrograde = speedThrottle > 0.04;
          thrustRetrograde = speedThrottle < -0.04;
          thrustPerpLeft = !speedShiftActive ? nx < -0.12 : nx < -0.22;
          thrustPerpRight = !speedShiftActive ? nx > 0.12 : nx > 0.22;
        }
      }

      this.prevP1ConfirmBtn = confirmBtnPressed;
    }

    return {
      aimVector,
      aimPower,
      speedPercent,
      isAiming: hasAimInput || this.p1HasAim,
      requestLaunch,
      posDelta,
      positionConfirmed: this.p1PositionConfirmed,
      thrustPrograde,
      thrustRetrograde,
      thrustPerpLeft,
      thrustPerpRight,
      maneuverVector,
      speedThrottle,
      speedShiftActive,
      rawLx,
      rawRx,
      rawRy,
      rawLt,
    };
  }

  // --- PLAYER 2 ACTION STATE (Strictly Controller Only - Right Screen) ---
  public getP2Action(cometPos: Vector2D, cometState: string, frameDt?: number): PlayerActionState {
    if (cometState === "locked" || cometState === "goal_reached" || cometState === "crashed" || cometState === "out_of_bounds") {
      this.p2GpLaunchHeld = false;
      const gp = this.getGamepadForPlayer(2);
      if (gp) {
        const restartPressed = !!gp.buttons[3]?.pressed;
        const menuPressed = !!gp.buttons[9]?.pressed;
        const briefingPressed = !!gp.buttons[8]?.pressed;
        if (restartPressed && !this.prevP2RestartBtn) {
          if ((cometState === "crashed" || cometState === "out_of_bounds") && this.onPlayerRelaunch) {
            this.onPlayerRelaunch(2);
          }
        } else if (menuPressed && !this.prevP2MenuBtn && this.onMenuRequest) {
          this.onMenuRequest();
        } else if (briefingPressed && !this.prevP2BriefingBtn && this.onBriefingRequest) {
          this.onBriefingRequest();
        }
        this.prevP2RestartBtn = restartPressed;
        this.prevP2MenuBtn = menuPressed;
        this.prevP2BriefingBtn = briefingPressed;
        this.prevP2RetryBtn = !!gp.buttons[2]?.pressed;
        this.prevP2AdvanceBtn = !!gp.buttons[0]?.pressed;
      }
      return this.getIdleAction(2);
    }

    const dt = typeof frameDt === "number" && frameDt > 0 ? frameDt : this.getDeltaTime();
    const isAiming = cometState === "aiming";
    let aimVector: Vector2D = {
      x: Math.cos(this.p2AimAngle),
      y: Math.sin(this.p2AimAngle),
    };
    let aimPower = this.p2AimPower;
    let speedPercent = Math.round(this.p2AimPower * 100);
    let requestLaunch = false;
    let posDelta: Vector2D = { x: 0, y: 0 };
    let thrustPrograde = false;
    let thrustRetrograde = false;
    let thrustPerpLeft = false;
    let thrustPerpRight = false;
    let maneuverVector: Vector2D = { x: 0, y: 0 };
    let speedThrottle = 0;
    let speedShiftActive = false;
    let hasAimInput = false;
    let rawLx = 0;
    let rawRx = 0;
    let rawRy = 0;
    let rawLt = 0;

    const gp = this.getGamepadForPlayer(2);
    if (gp) {
      // 0. Controller HUD shortcuts: [Y] Relaunch own comet while flying (3), [Start] Setup (9), [Back] Recon (8)
      const restartPressed = !!gp.buttons[3]?.pressed;
      const menuPressed = !!gp.buttons[9]?.pressed;
      const briefingPressed = !!gp.buttons[8]?.pressed;
      if (restartPressed && !this.prevP2RestartBtn) {
        if (cometState === "flying" && this.onPlayerRelaunch) {
          this.onPlayerRelaunch(2);
        }
      } else if (menuPressed && !this.prevP2MenuBtn && this.onMenuRequest) {
        this.onMenuRequest();
      } else if (briefingPressed && !this.prevP2BriefingBtn && this.onBriefingRequest) {
        this.onBriefingRequest();
      }
      this.prevP2RestartBtn = restartPressed;
      this.prevP2MenuBtn = menuPressed;
      this.prevP2BriefingBtn = briefingPressed;
      this.prevP2RetryBtn = !!gp.buttons[2]?.pressed;
      this.prevP2AdvanceBtn = !!gp.buttons[0]?.pressed;

      // Sticks
      rawLx = gp.axes[0] || 0;
      const rawLy = (gp.axes[1] || 0) * (this.config.invertY ? -1 : 1);
      rawRx = gp.axes[2] || 0;
      rawRy = (gp.axes[3] || 0) * (this.config.invertY ? -1 : 1);
      const rightStickMag = Math.hypot(rawRx, rawRy);

      // Triggers (Analog values: 0.0 to 1.0)
      rawLt = gp.buttons[6]?.value !== undefined ? gp.buttons[6].value : (gp.buttons[6]?.pressed ? 1.0 : 0);
      const rawRt = gp.buttons[7]?.value !== undefined ? gp.buttons[7].value : (gp.buttons[7]?.pressed ? 1.0 : 0);

      const effectiveSens = this.config.sensitivity;

      // D-Pad buttons: 12=Up, 13=Down, 14=Left, 15=Right
      const dpadLeft = !!gp.buttons[14]?.pressed;
      const dpadRight = !!gp.buttons[15]?.pressed;
      const dpadUp = !!gp.buttons[12]?.pressed;
      const dpadDown = !!gp.buttons[13]?.pressed;
      const anyDpad = dpadLeft || dpadRight || dpadUp || dpadDown;

      // Position confirmation button: [A] (Button 0) or [X] (Button 2)
      const confirmBtnPressed = !!(gp.buttons[0]?.pressed || gp.buttons[2]?.pressed);

      if (isAiming) {
        // 1. D-Pad handles (X, Y) Coordinate Positioning
        const moveSpeed = 240; // px/sec
        if (dpadLeft) posDelta.x -= moveSpeed * dt;
        if (dpadRight) posDelta.x += moveSpeed * dt;
        if (dpadUp) posDelta.y -= moveSpeed * dt;
        if (dpadDown) posDelta.y += moveSpeed * dt;

        // If D-Pad is moved, unlock confirmation to allow active re-positioning
        if (anyDpad && this.p2PositionConfirmed) {
          this.p2PositionConfirmed = false;
        }

        // 2. Button confirms the comet position
        if (confirmBtnPressed && !this.prevP2ConfirmBtn && !this.p2PositionConfirmed) {
          this.p2PositionConfirmed = true;
          haptics.playCoordinateLock(2, gp);
        }

        // 3. Right Thumbstick sets Direction with Ultra-Smooth Aerospace Dampening
        if (rightStickMag > this.config.deadzone) {
          const targetAngle = Math.atan2(rawRy, rawRx);
          let angleDiff = targetAngle - this.p2AimAngle;
          while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
          while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;

          // Progressive Deflection Curve: light tilt = micro precision; full tilt = steady slew
          const normalizedMag = Math.min(
            1.0,
            (rightStickMag - this.config.deadzone) / (1.0 - this.config.deadzone)
          );
          const deflectionScale = Math.pow(normalizedMag, 1.6);

          // Proximity Soft-Landing Dampener: softens angular velocity when close to target angle
          const absDiff = Math.abs(angleDiff);
          const proximityDamp = Math.min(1.0, 0.15 + (absDiff / 0.6) * 0.85);

          // Precision Modifier: Hold LB for Sniper Lock (35% aim slew speed)
          const precisionHold =
            this.config.precisionBumperMode && !!gp.buttons[4]?.pressed;
          const precisionMultiplier = precisionHold ? 0.35 : 1.0;

          // Heavily damped tracking rate (damped from 26 down to 8.2 for buttery smooth aim tracking)
          const trackingMultiplier = 8.2;
          const dampingFactor = Math.max(0.12, 1.0 - this.config.smoothing * 0.85);

          const smoothRate = Math.min(
            1.0,
            dampingFactor * effectiveSens * dt * trackingMultiplier * deflectionScale * proximityDamp * precisionMultiplier
          );

          this.p2AimAngle += angleDiff * smoothRate;
          this.p2HasAim = true;
          hasAimInput = true;
        }

        // 4. Launch speed controlled cleanly by Left Thumbstick (LT is reserved for mid-flight speed combo)
        // Push right to increase launch speed, push left to decrease launch speed
        if (rawLx > 0.12) {
          const boostRate = (rawLx - 0.12) * 0.85 * dt;
          this.p2AimPower = Math.min(1.0, this.p2AimPower + boostRate);
          this.p2HasAim = true;
          hasAimInput = true;
        } else if (rawLx < -0.12) {
          const brakeRate = (-rawLx - 0.12) * 0.85 * dt;
          this.p2AimPower = Math.max(0.05, this.p2AimPower - brakeRate);
          this.p2HasAim = true;
          hasAimInput = true;
        }

        aimVector = {
          x: Math.cos(this.p2AimAngle),
          y: Math.sin(this.p2AimAngle),
        };
        aimPower = Math.max(0.05, Math.min(1.0, this.p2AimPower));
        speedPercent = Math.round(aimPower * 100);

        // Hall-effect magnetic detent micro-tick on every 5% launch speed notch
        const notch2 = Math.floor(speedPercent / 5);
        if (notch2 !== this.p2LastSpeedNotch) {
          this.p2LastSpeedNotch = notch2;
          haptics.playMagneticDetent(2, gp, 0.46);
        }

        // 5. Launch Execution:
        // Require all launch buttons to be released once after round start/unpause to prevent accidental firing
        const anyLaunchTriggerHeld =
          !!gp.buttons[0]?.pressed || rawRt > 0.25 || !!gp.buttons[5]?.pressed;
        if (!this.p2LaunchButtonsCleared) {
          if (!anyLaunchTriggerHeld) {
            this.p2LaunchButtonsCleared = true;
          }
        } else {
          // When position is confirmed: [A] (Button 0), Right Trigger [RT] (Button 7), or [RB] (Button 5)
          const btnLaunch =
            (this.p2PositionConfirmed && !!gp.buttons[0]?.pressed) ||
            rawRt > 0.35 ||
            !!gp.buttons[5]?.pressed;

          if (btnLaunch) {
            this.p2GpLaunchHeld = true;
            hasAimInput = true;
            haptics.updateAimChargeTension(2, gp, aimPower, performance.now());
          } else if (this.p2GpLaunchHeld) {
            requestLaunch = true;
            this.p2GpLaunchHeld = false;
          }
        }
      } else {
        // --- IN-FLIGHT MANEUVER & LT+RIGHT-STICK SPEED CONTROL ---
        // Right Joystick alone: Smooth 360° screen-directional orbital maneuvering/steering.
        // Hold Left Trigger [LT] + Right Joystick: Analog mid-flight speed boost (Up) & brake (Down),
        // scaled smoothly by LT analog pull depth × stick deflection, with subtle X-axis trim.
        // Note: Continuous flight & hull-stress haptics are driven by PvPCanvas via haptics.updateContinuousFlight.
        speedShiftActive = rawLt > 0.1;
        const dz = this.config.deadzone;

        if (rightStickMag > dz) {
          const normMag = Math.min(1.0, (rightStickMag - dz) / Math.max(0.05, 1.0 - dz));
          const curvedMag = Math.pow(normMag, 1.35);
          const nx = (rawRx / rightStickMag) * curvedMag;
          const ny = (rawRy / rightStickMag) * curvedMag;

          if (speedShiftActive) {
            const ltFactor = Math.min(1.0, (rawLt - 0.1) / 0.85);
            const throttleGain = 0.45 + 0.55 * ltFactor;
            if (Math.abs(rawRy) > dz) {
              const ryNorm = Math.min(1.0, (Math.abs(rawRy) - dz) / Math.max(0.05, 1.0 - dz));
              const rySign = rawRy < 0 ? 1 : -1;
              speedThrottle = rySign * Math.pow(ryNorm, 1.25) * throttleGain;
            }
            maneuverVector = { x: nx * 0.55, y: 0 };
          } else {
            maneuverVector = { x: nx, y: ny };
          }

          thrustPrograde = speedThrottle > 0.04;
          thrustRetrograde = speedThrottle < -0.04;
          thrustPerpLeft = !speedShiftActive ? nx < -0.12 : nx < -0.22;
          thrustPerpRight = !speedShiftActive ? nx > 0.12 : nx > 0.22;
        }
      }

      this.prevP2ConfirmBtn = confirmBtnPressed;
    }

    return {
      aimVector,
      aimPower,
      speedPercent,
      isAiming: hasAimInput || this.p2HasAim,
      requestLaunch,
      posDelta,
      positionConfirmed: this.p2PositionConfirmed,
      thrustPrograde,
      thrustRetrograde,
      thrustPerpLeft,
      thrustPerpRight,
      maneuverVector,
      speedThrottle,
      speedShiftActive,
      rawLx,
      rawRx,
      rawRy,
      rawLt,
    };
  }
}
