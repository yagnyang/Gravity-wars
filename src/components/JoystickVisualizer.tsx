"use client";

import React, { useEffect, useRef, useState } from "react";
import { ControllerConfig } from "../game/input/controllerConfig";
import { haptics } from "../game/input/haptics";

interface JoystickVisualizerProps {
  config: ControllerConfig;
  playerIndex?: 1 | 2;
  gamepadIndex?: number | null;
  compact?: boolean;
}

export const JoystickVisualizer: React.FC<JoystickVisualizerProps> = ({
  config,
  playerIndex = 1,
  gamepadIndex,
  compact = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [gpInfo, setGpInfo] = useState<{
    id: string;
    connected: boolean;
    lx: number;
    ly: number;
    rx: number;
    ry: number;
    mag: number;
    angleDeg: number;
    btnA: boolean;
    btnB: boolean;
    btnX: boolean;
    btnY: boolean;
    btnLB: boolean;
    btnRB: boolean;
    btnLT: number;
    btnRT: number;
    dpadLeft: boolean;
    dpadRight: boolean;
    dpadUp: boolean;
    dpadDown: boolean;
  }>({
    id: "No controller detected",
    connected: false,
    lx: 0,
    ly: 0,
    rx: 0,
    ry: 0,
    mag: 0,
    angleDeg: 0,
    btnA: false,
    btnB: false,
    btnX: false,
    btnY: false,
    btnLB: false,
    btnRB: false,
    btnLT: 0,
    btnRT: 0,
    dpadLeft: false,
    dpadRight: false,
    dpadUp: false,
    dpadDown: false,
  });

  useEffect(() => {
    let animId: number;

    const poll = () => {
      if (typeof navigator !== "undefined" && navigator.getGamepads) {
        const gps = navigator.getGamepads();
        let targetGp: Gamepad | null = null;
        if (typeof gamepadIndex === "number") {
          targetGp =
            gamepadIndex >= 0 &&
            gamepadIndex < gps.length &&
            gps[gamepadIndex] &&
            gps[gamepadIndex]!.connected
              ? gps[gamepadIndex]
              : null;
        } else if (gamepadIndex === null) {
          targetGp = null;
        } else {
          const active: Gamepad[] = [];
          for (let i = 0; i < gps.length; i++) {
            if (gps[i] !== null && gps[i]!.connected) active.push(gps[i]!);
          }
          targetGp = playerIndex === 1 ? active[0] || null : active.length > 1 ? active[1] : null;
        }

        if (!targetGp) {
          setGpInfo({
            id:
              typeof gamepadIndex === "number"
                ? `Gamepad #${gamepadIndex + 1} (Disconnected)`
                : "No controller assigned",
            connected: false,
            lx: 0,
            ly: 0,
            rx: 0,
            ry: 0,
            mag: 0,
            angleDeg: 0,
            btnA: false,
            btnB: false,
            btnX: false,
            btnY: false,
            btnLB: false,
            btnRB: false,
            btnLT: 0,
            btnRT: 0,
            dpadLeft: false,
            dpadRight: false,
            dpadUp: false,
            dpadDown: false,
          });
          return;
        }
        const rawLx = targetGp.axes[0] || 0;
        const rawLy = (targetGp.axes[1] || 0) * (config.invertY ? -1 : 1);
        const rawRx = targetGp.axes[2] || 0;
        const rawRy = targetGp.axes[3] || 0;
        const mag = Math.hypot(rawLx, rawLy);
        const angleRad = Math.atan2(rawLy, rawLx);
        const angleDeg = Math.round((angleRad * 180) / Math.PI);

        setGpInfo({
          id: targetGp.id.split("(")[0].trim() || "Gamepad",
          connected: true,
          lx: rawLx,
          ly: rawLy,
          rx: rawRx,
          ry: rawRy,
          mag,
          angleDeg: angleDeg < 0 ? angleDeg + 360 : angleDeg,
          btnA: !!targetGp.buttons[0]?.pressed,
          btnB: !!targetGp.buttons[1]?.pressed,
          btnX: !!targetGp.buttons[2]?.pressed,
          btnY: !!targetGp.buttons[3]?.pressed,
          btnLB: !!targetGp.buttons[4]?.pressed,
          btnRB: !!targetGp.buttons[5]?.pressed,
          btnLT: targetGp.buttons[6]?.value || 0,
          btnRT: targetGp.buttons[7]?.value || 0,
          dpadUp: !!targetGp.buttons[12]?.pressed,
          dpadDown: !!targetGp.buttons[13]?.pressed,
          dpadLeft: !!targetGp.buttons[14]?.pressed,
          dpadRight: !!targetGp.buttons[15]?.pressed,
        });
      }

      animId = requestAnimationFrame(poll);
    };

    animId = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(animId);
  }, [playerIndex, config.invertY, gamepadIndex]);

  // Render Oscilloscope Radar Reticle on Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const maxR = w * 0.42;

    ctx.clearRect(0, 0, w, h);

    // Outer boundary ring
    ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, maxR, 0, Math.PI * 2);
    ctx.stroke();

    // Crosshairs
    ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(cx, cy - maxR);
    ctx.lineTo(cx, cy + maxR);
    ctx.moveTo(cx - maxR, cy);
    ctx.lineTo(cx + maxR, cy);
    ctx.stroke();
    ctx.setLineDash([]);

    // Deadzone Circle (translucent electric purple)
    const deadzoneR = maxR * config.deadzone;
    ctx.fillStyle = "rgba(168, 85, 247, 0.12)";
    ctx.strokeStyle = "rgba(192, 132, 252, 0.5)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, deadzoneR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Live Stick Position Vector
    const stickX = cx + gpInfo.lx * maxR;
    const stickY = cy + gpInfo.ly * maxR;
    const isOutsideDeadzone = gpInfo.mag > config.deadzone;

    // Vector line
    if (gpInfo.mag > 0.03) {
      ctx.strokeStyle = isOutsideDeadzone
        ? "rgba(255, 255, 255, 0.95)"
        : "rgba(192, 132, 252, 0.35)";
      ctx.lineWidth = isOutsideDeadzone ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(stickX, stickY);
      ctx.stroke();
    }

    // Stick Head
    ctx.fillStyle = isOutsideDeadzone ? "#ffffff" : "#a855f7";
    ctx.shadowColor = isOutsideDeadzone ? "rgba(192, 132, 252, 0.85)" : "transparent";
    ctx.shadowBlur = isOutsideDeadzone ? 10 : 0;
    ctx.beginPath();
    ctx.arc(stickX, stickY, isOutsideDeadzone ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }, [gpInfo, config.deadzone]);

  const handleTestRumble = () => {
    if (typeof navigator !== "undefined" && navigator.getGamepads) {
      const gps = navigator.getGamepads();
      const targetGp =
        gamepadIndex !== undefined && gamepadIndex !== null
          ? gps[gamepadIndex]
          : playerIndex === 1
          ? gps[0]
          : gps[1] || gps[0];
      if (targetGp) {
        haptics.playPenroseSlingshot(playerIndex, targetGp);
      }
    }
  };

  const isAimActive = gpInfo.mag > config.deadzone;
  const effectivePower = isAimActive
    ? Math.round(
        Math.pow(
          Math.min(1.0, (gpInfo.mag - config.deadzone) / (1.0 - config.deadzone)),
          config.powerCurve
        ) * 100
      )
    : 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-2xl bg-black/60 border border-purple-500/20 backdrop-blur-xl">
      {/* Radar Canvas */}
      <div className="relative flex flex-col items-center">
        <canvas
          ref={canvasRef}
          width={140}
          height={140}
          className="rounded-full bg-black/80 border border-purple-500/25 shadow-inner"
        />
        <div className="text-[10px] tracking-widest text-zinc-400 mt-2 font-mono">
          {isAimActive ? (
            <span className="text-purple-200 font-semibold">
              ANG: {gpInfo.angleDeg}° | PWR: {effectivePower}%
            </span>
          ) : (
            <span className="text-zinc-500">IN DEADZONE (&lt;{Math.round(config.deadzone * 100)}%)</span>
          )}
        </div>
      </div>

      {/* Controller Diagnostic Badges */}
      <div className="flex-1 space-y-2.5 w-full">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                gpInfo.connected ? "bg-purple-400 shadow-[0_0_8px_rgba(192,132,252,0.9)]" : "bg-zinc-700"
              }`}
            />
            <span className="text-xs font-medium text-zinc-200 truncate max-w-[200px]">
              {gpInfo.connected ? gpInfo.id : "Connect Gamepad to Calibrate"}
            </span>
          </div>

          {gpInfo.connected && (
            <button
              onClick={handleTestRumble}
              className="px-2.5 py-1 rounded-lg text-[10px] font-semibold tracking-wider text-black bg-white hover:bg-purple-100 transition active:scale-95 cursor-pointer shadow-sm"
            >
              TEST RUMBLE
            </button>
          )}
        </div>

        {/* Live Button Grid */}
        <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5 text-[10px] font-mono">
          <div
            className={`px-2 py-1 rounded border text-center transition ${
              gpInfo.btnA
                ? "bg-purple-500 text-white font-bold border-purple-400 shadow-[0_0_10px_rgba(168,85,247,0.6)]"
                : "bg-white/[0.02] border-white/[0.07] text-zinc-400"
            }`}
          >
            A / [RT]
          </div>
          <div
            className={`px-2 py-1 rounded border text-center transition ${
              gpInfo.btnB
                ? "bg-purple-500 text-white font-bold border-purple-400"
                : "bg-white/[0.02] border-white/[0.07] text-zinc-400"
            }`}
          >
            B
          </div>
          <div
            className={`px-2 py-1 rounded border text-center transition ${
              gpInfo.btnLT > 0.1
                ? "bg-white text-black font-bold border-white shadow-[0_0_8px_rgba(255,255,255,0.45)]"
                : "bg-white/[0.02] border-white/[0.07] text-zinc-400"
            }`}
          >
            LT: {Math.round(gpInfo.btnLT * 100)}%
          </div>
          <div
            className={`px-2 py-1 rounded border text-center transition ${
              gpInfo.btnRT > 0.2 || gpInfo.btnRB
                ? "bg-white text-black font-bold border-white"
                : "bg-white/[0.02] border-white/[0.07] text-zinc-400"
            }`}
          >
            RT: {Math.round(gpInfo.btnRT * 100)}%
          </div>
          <div
            className={`px-2 py-1 rounded border text-center transition ${
              gpInfo.dpadLeft || gpInfo.dpadRight
                ? "bg-white text-black font-bold border-white"
                : "bg-white/[0.02] border-white/[0.07] text-zinc-400"
            }`}
          >
            DPAD ◀▶
          </div>
          <div
            className={`px-2 py-1 rounded border text-center transition ${
              gpInfo.dpadUp || gpInfo.dpadDown
                ? "bg-white text-black font-bold border-white"
                : "bg-white/[0.02] border-white/[0.07] text-zinc-400"
            }`}
          >
            DPAD ▲▼
          </div>
        </div>

        {/* Realtime Feedback Status Line */}
        <div className="text-[10px] text-zinc-400 flex items-center justify-between">
          <span>Stick Deflection: {Math.round(gpInfo.mag * 100)}%</span>
          <span className="text-zinc-400">
            {gpInfo.btnLT > 0.1 ? (
              <span className="text-purple-300 font-medium">LT SPEED THROTTLE (R-STICK ▲/▼)</span>
            ) : gpInfo.btnLB ? (
              <span className="text-purple-300 font-medium">LB PRECISION LOCK (0.35x)</span>
            ) : isAimActive ? (
              <span className="text-white font-semibold">Stick Active</span>
            ) : (
              "Idle / Centered"
            )}
          </span>
        </div>
      </div>
    </div>
  );
};
