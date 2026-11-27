import { ActionInputState, Vector2D } from "../core/types";
import {
  ControllerConfig,
  DEFAULT_CONTROLLER_CONFIG,
  loadControllerConfig,
  triggerHaptic,
} from "./controllerConfig";

/**
 * Pure Controller-Only Single-Player Input Manager.
 * All keyboard, mouse, and touchpad inputs have been removed.
 */
export class InputManager {
  // Gamepad aiming state (radians: 0 = rightward)
  private aimAngle: number = 0;
  private aimPower: number = 0.65;
  private isAimingActive: boolean = false;

  // Gamepad state
  public config: ControllerConfig = DEFAULT_CONTROLLER_CONFIG;
  private gpLaunchHeld: boolean = false;
  private prevGpRestart: boolean = true;
  private prevGpPause: boolean = true;
  private dpadLeftPrev: boolean = false;
  private dpadRightPrev: boolean = false;
  private dpadUpPrev: boolean = false;
  private dpadDownPrev: boolean = false;
  private lastTime: number = performance.now();

  constructor() {
    this.config = loadControllerConfig();
  }

  public setConfig(cfg: ControllerConfig) {
    this.config = cfg;
  }

  private getActiveGamepad(): Gamepad | null {
    if (typeof navigator === "undefined" || !navigator.getGamepads) return null;
    const gps = navigator.getGamepads();
    for (let i = 0; i < gps.length; i++) {
      if (gps[i] && gps[i]!.connected) return gps[i];
    }
    return null;
  }

  public getActionState(
    _cometPos: Vector2D,
    cometState: string
  ): ActionInputState {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastTime) / 1000) || 0.016;
    this.lastTime = now;

    let aimVector: Vector2D = {
      x: Math.cos(this.aimAngle),
      y: Math.sin(this.aimAngle),
    };
    let aimPower = this.aimPower;
    let isAiming = this.isAimingActive;
    let requestLaunch = false;
    let thrustPrograde = false;
    let thrustRetrograde = false;
    let thrustPerpLeft = false;
    let thrustPerpRight = false;
    let quickRestart = false;
    let pauseToggle = false;

    const gp = this.getActiveGamepad();
    if (gp) {
      const rawLx = gp.axes[0] || 0;
      const rawLy = (gp.axes[1] || 0) * (this.config.invertY ? -1 : 1);
      const rawRx = gp.axes[2] || 0;
      const rawRy = (gp.axes[3] || 0) * (this.config.invertY ? -1 : 1);
      const stickMag = Math.hypot(rawLx, rawLy);
      const rightStickMag = Math.hypot(rawRx, rawRy);

      const precisionMode =
        this.config.precisionBumperMode &&
        (gp.buttons[4]?.pressed || (gp.buttons[6] && gp.buttons[6].value > 0.25));

      const effectiveSens = precisionMode
        ? this.config.sensitivity * 0.35
        : this.config.sensitivity;

      if (cometState === "aiming") {
        if (stickMag > this.config.deadzone) {
          const normalizedMag = Math.min(
            1.0,
            (stickMag - this.config.deadzone) / (1.0 - this.config.deadzone)
          );
          const targetPower = Math.pow(normalizedMag, this.config.powerCurve);
          const targetAngle = Math.atan2(rawLy, rawLx);

          let angleDiff = targetAngle - this.aimAngle;
          while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
          while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;

          const smoothRate = Math.min(
            1.0,
            (1.0 - this.config.smoothing * 0.75) * effectiveSens * dt * 26
          );
          this.aimAngle += angleDiff * smoothRate;
          this.aimPower += (targetPower - this.aimPower) * smoothRate;

          aimVector = {
            x: Math.cos(this.aimAngle),
            y: Math.sin(this.aimAngle),
          };
          aimPower = Math.max(0.12, Math.min(1.0, this.aimPower));
          this.isAimingActive = true;
          isAiming = true;
        }

        // D-Pad fine aiming
        if (this.config.fineAimDpad) {
          const dLeft = !!gp.buttons[14]?.pressed;
          const dRight = !!gp.buttons[15]?.pressed;
          const dUp = !!gp.buttons[12]?.pressed;
          const dDown = !!gp.buttons[13]?.pressed;

          if (dLeft) {
            this.aimAngle -= (this.dpadLeftPrev ? 0.015 : 0.035) * effectiveSens;
            isAiming = true;
          }
          if (dRight) {
            this.aimAngle += (this.dpadRightPrev ? 0.015 : 0.035) * effectiveSens;
            isAiming = true;
          }
          if (dUp) {
            this.aimPower = Math.min(1.0, this.aimPower + (this.dpadUpPrev ? 0.01 : 0.03));
            isAiming = true;
          }
          if (dDown) {
            this.aimPower = Math.max(0.08, this.aimPower - (this.dpadDownPrev ? 0.01 : 0.03));
            isAiming = true;
          }

          this.dpadLeftPrev = dLeft;
          this.dpadRightPrev = dRight;
          this.dpadUpPrev = dUp;
          this.dpadDownPrev = dDown;

          if (dLeft || dRight || dUp || dDown) {
            aimVector = {
              x: Math.cos(this.aimAngle),
              y: Math.sin(this.aimAngle),
            };
            aimPower = this.aimPower;
            this.isAimingActive = true;
          }
        }

        // Gamepad Launch: Button A (0), RT (7), or RB (5)
        const btnLaunch =
          gp.buttons[0]?.pressed ||
          (gp.buttons[7] && gp.buttons[7].value > 0.3) ||
          gp.buttons[5]?.pressed;

        if (btnLaunch) {
          this.gpLaunchHeld = true;
          isAiming = true;
        } else if (this.gpLaunchHeld) {
          requestLaunch = true;
          this.gpLaunchHeld = false;
          if (this.config.vibrationEnabled) {
            triggerHaptic(gp, { duration: 130, strongMagnitude: 0.6, weakMagnitude: 0.85 });
          }
        }
      } else if (cometState === "flying") {
        // Right stick exclusively controls mid-flight maneuvering
        if (rightStickMag > this.config.deadzone) {
          thrustPrograde = rawRy < -this.config.deadzone;
          thrustRetrograde = rawRy > this.config.deadzone;
          thrustPerpLeft = rawRx < -this.config.deadzone;
          thrustPerpRight = rawRx > this.config.deadzone;
        }

        if (
          this.config.vibrationEnabled &&
          (thrustPrograde || thrustRetrograde || thrustPerpLeft || thrustPerpRight)
        ) {
          triggerHaptic(gp, { duration: 40, strongMagnitude: 0.15, weakMagnitude: 0.25 });
        }
      }

      // Controller Quick Restart (Y / Button 3 or Back / Button 8)
      const gpRestart = !!(gp.buttons[3]?.pressed || gp.buttons[8]?.pressed);
      if (gpRestart && !this.prevGpRestart) {
        quickRestart = true;
      }
      this.prevGpRestart = gpRestart;

      // Controller Pause Toggle (Start / Button 9)
      const gpPause = !!gp.buttons[9]?.pressed;
      if (gpPause && !this.prevGpPause) {
        pauseToggle = true;
      }
      this.prevGpPause = gpPause;
    }

    return {
      aimVector,
      aimPower,
      isAiming,
      requestLaunch,
      thrustPrograde,
      thrustRetrograde,
      thrustPerpLeft,
      thrustPerpRight,
      quickRestart,
      pauseToggle,
    };
  }
}
