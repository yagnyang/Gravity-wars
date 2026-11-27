"use client";

import React, { useEffect, useState, useCallback, useRef } from "react";
import { PvPInputManager } from "../game/input/pvpInputManager";
import {
  Gamepad2,
  CheckCircle2,
  HelpCircle,
  Swords,
  Sliders,
  Zap,
  Monitor,
  ArrowRight,
  ArrowLeftRight,
  RotateCcw,
  Sparkles,
  ShieldCheck,
  Radio,
} from "lucide-react";
import {
  ControllerConfig,
  loadControllerConfig,
  saveControllerConfig,
} from "../game/input/controllerConfig";
import { haptics } from "../game/input/haptics";
import { JoystickVisualizer } from "./JoystickVisualizer";
import { audio } from "../game/core/audio";

interface ControlsSetupModalProps {
  isOpen: boolean;
  isSuspended?: boolean;
  p1GamepadIndex?: number;
  p2GamepadIndex?: number | null;
  singleControllerMode?: boolean;
  onAssignControllers?: (p1Idx: number, p2Idx: number | null, singleMode: boolean) => void;
  onStartDuel: () => void;
  onOpenTutorial: () => void;
  // Backward compatibility props
  p1Mode?: any;
  p2Mode?: any;
  onP1ModeChange?: (mode: any) => void;
  onP2ModeChange?: (mode: any) => void;
}

export const ControlsSetupModal: React.FC<ControlsSetupModalProps> = ({
  isOpen,
  isSuspended = false,
  p1GamepadIndex = 0,
  p2GamepadIndex = null,
  singleControllerMode = true,
  onAssignControllers,
  onStartDuel,
  onOpenTutorial,
}) => {
  const [activeTab, setActiveTab] = useState<"assign" | "config">("assign");

  // Allocation State
  const [assignedP1Index, setAssignedP1Index] = useState<number>(p1GamepadIndex);
  const [assignedP2Index, setAssignedP2Index] = useState<number | null>(p2GamepadIndex);
  const [isSingleMode, setIsSingleMode] = useState<boolean>(singleControllerMode);
  const [hasBClaimed, setHasBClaimed] = useState<boolean>(false);
  const [lastClaimedMessage, setLastClaimedMessage] = useState<string>("");

  const [gamepadCount, setGamepadCount] = useState<number>(0);
  const [connectedPads, setConnectedPads] = useState<Array<{ index: number; id: string }>>([]);

  // Controller Tuning State
  const [config, setConfig] = useState<ControllerConfig>(() => loadControllerConfig());
  const [activePreset, setActivePreset] = useState<"precision" | "balanced" | "snappy">("balanced");

  // Input debounces & edge-detection memory (prevents carry-over presses when modal opens)
  const lastBPressTimeRef = useRef<number>(0);
  const lastStartTimeRef = useRef<number>(0);
  const prevBtnsRef = useRef<
    Record<
      number,
      { a: boolean; b: boolean; x: boolean; y: boolean; lb: boolean; rb: boolean; start: boolean }
    >
  >({});

  // Sync props when opening
  useEffect(() => {
    if (isOpen) {
      setAssignedP1Index(p1GamepadIndex);
      setAssignedP2Index(p2GamepadIndex);
      setIsSingleMode(singleControllerMode);
    }
  }, [isOpen, p1GamepadIndex, p2GamepadIndex, singleControllerMode]);

  // Update connected gamepads
  const refreshGamepads = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.getGamepads) return;
    const pads = PvPInputManager.getConnectedGamepads();
    setGamepadCount(pads.length);
    setConnectedPads(pads.map((p) => ({ index: p.index, id: p.id })));

    // Auto-initialize if not set
    if (pads.length > 0 && !hasBClaimed) {
      if (pads.length >= 2) {
        setIsSingleMode(false);
        setAssignedP1Index(pads[0].index);
        setAssignedP2Index(pads[1].index);
      } else {
        setIsSingleMode(true);
        setAssignedP1Index(pads[0].index);
        setAssignedP2Index(null);
      }
    }
  }, [hasBClaimed]);

  useEffect(() => {
    refreshGamepads();
    window.addEventListener("gamepadconnected", refreshGamepads);
    window.addEventListener("gamepaddisconnected", refreshGamepads);
    const interval = setInterval(refreshGamepads, 800);
    return () => {
      window.removeEventListener("gamepadconnected", refreshGamepads);
      window.removeEventListener("gamepaddisconnected", refreshGamepads);
      clearInterval(interval);
    };
  }, [refreshGamepads]);

  // Execute instant B-button allocation
  const applyBAllocation = useCallback(
    (pressedIndex: number, padsList: Gamepad[]) => {
      const allocation = PvPInputManager.resolveAllocationOnBPress(pressedIndex, padsList);
      setAssignedP1Index(allocation.p1Index);
      setAssignedP2Index(allocation.p2Index);
      setIsSingleMode(allocation.singleMode);
      setHasBClaimed(true);

      audio.playUiClick();

      // Trigger distinct per-player tactile allocation pulses
      if (typeof navigator !== "undefined" && navigator.getGamepads) {
        const gps = navigator.getGamepads();
        const p1Gp = gps[allocation.p1Index];
        if (p1Gp) {
          haptics.playAllocatePulse(1, p1Gp);
        }
        if (allocation.p2Index !== null) {
          const p2Gp = gps[allocation.p2Index];
          if (p2Gp) {
            haptics.playCoordinateLock(2, p2Gp);
          }
        }
      }

      const p1Name = padsList.find((p) => p.index === allocation.p1Index)?.id.split("(")[0].trim() || `Controller #${allocation.p1Index + 1}`;
      if (allocation.p2Index !== null) {
        const p2Name = padsList.find((p) => p.index === allocation.p2Index)?.id.split("(")[0].trim() || `Controller #${allocation.p2Index + 1}`;
        setLastClaimedMessage(`[B] PRESSED: ${p1Name} -> LEFT SCREEN (P1) | ${p2Name} -> RIGHT SCREEN (P2)`);
      } else {
        setLastClaimedMessage(`[B] PRESSED: ${p1Name} -> LEFT SCREEN (P1) | SOLO FLIGHT READY`);
      }

      if (onAssignControllers) {
        onAssignControllers(allocation.p1Index, allocation.p2Index, allocation.singleMode);
      }
    },
    [onAssignControllers]
  );

  const handleUpdateConfig = useCallback((updates: Partial<ControllerConfig>) => {
    const next = saveControllerConfig(updates);
    setConfig(next);
  }, []);

  const handleApplyPreset = useCallback(
    (preset: "precision" | "balanced" | "snappy") => {
      setActivePreset(preset);
      if (preset === "precision") {
        handleUpdateConfig({
          sensitivity: 0.6,
          deadzone: 0.22,
          smoothing: 0.45,
          powerCurve: 1.8,
          fineAimDpad: true,
          precisionBumperMode: true,
        });
      } else if (preset === "balanced") {
        handleUpdateConfig({
          sensitivity: 0.75,
          deadzone: 0.18,
          smoothing: 0.38, // 38 out of 100 for enhanced dampening during initial aiming
          powerCurve: 1.6,
          fineAimDpad: true,
          precisionBumperMode: true,
        });
      } else if (preset === "snappy") {
        handleUpdateConfig({
          sensitivity: 1.15,
          deadzone: 0.14,
          smoothing: 0.2,
          powerCurve: 1.3,
          fineAimDpad: true,
          precisionBumperMode: false,
        });
      }
    },
    [handleUpdateConfig]
  );

  const handleManualSwap = useCallback(() => {
    if (assignedP2Index === null) return;
    const nextP1 = assignedP2Index;
    const nextP2 = assignedP1Index;
    setAssignedP1Index(nextP1);
    setAssignedP2Index(nextP2);
    setHasBClaimed(true);
    audio.playUiClick();
    if (onAssignControllers) {
      onAssignControllers(nextP1, nextP2, false);
    }
  }, [assignedP1Index, assignedP2Index, onAssignControllers]);

  const handleConfirmAndStart = useCallback(() => {
    if (gamepadCount === 0) return;
    audio.playUiClick();
    if (onAssignControllers) {
      onAssignControllers(assignedP1Index, assignedP2Index, isSingleMode);
    }
    onStartDuel();
  }, [gamepadCount, assignedP1Index, assignedP2Index, isSingleMode, onAssignControllers, onStartDuel]);

  // Pure Controller-Only Polling for Setup Navigation (Zero Keyboard Listeners)
  useEffect(() => {
    if (!isOpen || isSuspended) return;

    // Seed previous button snapshot on open so held buttons do not immediately re-trigger
    prevBtnsRef.current = {};
    if (typeof navigator !== "undefined" && navigator.getGamepads) {
      const gps = navigator.getGamepads();
      for (let i = 0; i < gps.length; i++) {
        const gp = gps[i];
        if (gp && gp.connected) {
          prevBtnsRef.current[gp.index] = {
            a: !!gp.buttons[0]?.pressed,
            b: !!(gp.buttons[1]?.pressed || (gp.buttons[1] && gp.buttons[1].value > 0.45)),
            x: !!gp.buttons[2]?.pressed,
            y: !!gp.buttons[3]?.pressed,
            lb: !!gp.buttons[4]?.pressed,
            rb: !!gp.buttons[5]?.pressed,
            start: !!gp.buttons[9]?.pressed,
          };
        }
      }
    }

    let animId: number;

    const pollGamepads = () => {
      const now = performance.now();
      if (typeof navigator !== "undefined" && navigator.getGamepads) {
        const gamepads = navigator.getGamepads();
        const active: Gamepad[] = [];
        for (let i = 0; i < gamepads.length; i++) {
          const gp = gamepads[i];
          if (gp && gp.connected) active.push(gp);
        }

        if (active.length !== gamepadCount) {
          refreshGamepads();
        }

        for (const gp of active) {
          const prev = prevBtnsRef.current[gp.index] || {
            a: true,
            b: true,
            x: true,
            y: true,
            lb: true,
            rb: true,
            start: true,
          };

          const a = !!gp.buttons[0]?.pressed;
          const b = !!(gp.buttons[1]?.pressed || (gp.buttons[1] && gp.buttons[1].value > 0.45));
          const x = !!gp.buttons[2]?.pressed;
          const y = !!gp.buttons[3]?.pressed;
          const lb = !!gp.buttons[4]?.pressed;
          const rb = !!gp.buttons[5]?.pressed;
          const start = !!gp.buttons[9]?.pressed;

          prevBtnsRef.current[gp.index] = { a, b, x, y, lb, rb, start };

          // Tab switching: [LB] / [RB]
          if ((lb && !prev.lb) || (rb && !prev.rb)) {
            audio.playUiClick();
            setActiveTab((t) => (t === "assign" ? "config" : "assign"));
            break;
          }

          // Guide/Tutorial: [Y]
          if (y && !prev.y) {
            audio.playUiClick();
            onOpenTutorial();
            break;
          }

          if (activeTab === "assign") {
            // 1. Instant B-Button Allocation Check
            if (b && !prev.b && now - lastBPressTimeRef.current > 350) {
              lastBPressTimeRef.current = now;
              applyBAllocation(gp.index, active);
              break;
            }

            // 2. Swap Left/Right sides: [X] (when 2+ controllers connected)
            if (x && !prev.x && active.length >= 2) {
              handleManualSwap();
              break;
            }

            // 3. Confirm & Enter Duel: [A] or [Start] (strictly requires at least 1 connected controller)
            if (((a && !prev.a) || (start && !prev.start)) && active.length > 0 && now - lastStartTimeRef.current > 450) {
              lastStartTimeRef.current = now;
              audio.playUiClick();
              if (onAssignControllers) {
                onAssignControllers(assignedP1Index, assignedP2Index, isSingleMode);
              }
              onStartDuel();
              return;
            }
          } else {
            // Calibration tab: [B] returns to Allocation, [X] cycles presets
            if (b && !prev.b) {
              audio.playUiClick();
              setActiveTab("assign");
              break;
            }
            if (x && !prev.x) {
              audio.playUiClick();
              const order: Array<"precision" | "balanced" | "snappy"> = ["precision", "balanced", "snappy"];
              const nextPreset = order[(order.indexOf(activePreset) + 1) % order.length];
              handleApplyPreset(nextPreset);
              break;
            }
          }
        }
      }

      animId = requestAnimationFrame(pollGamepads);
    };

    animId = requestAnimationFrame(pollGamepads);
    return () => cancelAnimationFrame(animId);
  }, [
    isOpen,
    isSuspended,
    activeTab,
    activePreset,
    gamepadCount,
    refreshGamepads,
    applyBAllocation,
    handleManualSwap,
    handleApplyPreset,
    assignedP1Index,
    assignedP2Index,
    isSingleMode,
    onAssignControllers,
    onStartDuel,
    onOpenTutorial,
  ]);

  if (!isOpen) return null;

  const p1ConnectedPad = connectedPads.find((p) => p.index === assignedP1Index);
  const p2ConnectedPad = assignedP2Index !== null ? connectedPads.find((p) => p.index === assignedP2Index) : null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-6 bg-black/95 backdrop-blur-2xl animate-in fade-in duration-200 select-none font-sans text-zinc-100">
      <div className="relative w-full max-w-5xl bg-[#05020a] border border-purple-500/20 rounded-3xl shadow-[0_0_90px_rgba(0,0,0,0.95),0_0_45px_rgba(147,51,234,0.12)] flex flex-col overflow-hidden text-zinc-100 p-5 sm:p-7 max-h-[92vh] overflow-y-auto">
        {/* Top Header */}
        <div className="flex items-center justify-between pb-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-purple-500/15 border border-purple-400/30 flex items-center justify-center text-white">
              <Swords className="w-4 h-4 text-purple-200" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-semibold tracking-wider text-white uppercase">
                  CONTROLLER ALLOCATION & PARALLEL LINK
                </h1>
                <span className="px-2 py-0.5 rounded-full bg-purple-500/15 border border-purple-400/35 text-purple-200 text-[10px] font-mono font-medium">
                  ISOLATED PARALLEL
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Player 1 is ALWAYS Left Screen (0..600). Player 2 is ALWAYS Right Screen (600..1200).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex bg-black/70 p-1 rounded-xl border border-white/[0.08]">
              <button
                onClick={() => setActiveTab("assign")}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition flex items-center gap-1.5 cursor-pointer ${
                  activeTab === "assign"
                    ? "bg-white text-black shadow-sm"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                <Gamepad2 className="w-3.5 h-3.5" />
                <span>ALLOCATION [LB]</span>
              </button>
              <button
                onClick={() => setActiveTab("config")}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition flex items-center gap-1.5 cursor-pointer ${
                  activeTab === "config"
                    ? "bg-purple-500 text-white shadow-[0_0_16px_rgba(168,85,247,0.45)]"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>CALIBRATION [RB]</span>
              </button>
            </div>

            <button
              onClick={onOpenTutorial}
              className="alive-btn px-3 py-1.5 rounded-xl border border-white/10 hover:bg-purple-500/10 text-zinc-300 text-xs transition flex items-center gap-1.5 cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5 text-purple-300" />
              <span className="hidden sm:inline">GUIDE [Y]</span>
            </button>
          </div>
        </div>

        {/* --- TAB 1: INSTANT B-BUTTON SCREEN ALLOCATION & REAL-TIME PARALLEL VERIFICATION --- */}
        {activeTab === "assign" && (
          <div className="my-5 space-y-5">
            {/* Primary Action Banner: Press [B] to Allocate */}
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#0d0618] via-black to-[#0d0618] border border-purple-500/25 p-5 text-center shadow-lg">
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 text-left">
                  <div className="w-12 h-12 rounded-2xl bg-white text-black flex items-center justify-center font-bold text-xl shrink-0 shadow-[0_0_24px_rgba(192,132,252,0.45)] animate-pulse">
                    B
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-base sm:text-lg font-bold tracking-tight text-white uppercase">
                        PRESS [B] TO CLAIM LEFT SCREEN (PLAYER 1)
                      </h2>
                      <span className="px-2 py-0.5 rounded bg-purple-500/15 border border-purple-400/25 text-[10px] font-mono text-purple-200">
                        XBOX B • PS CIRCLE · CONTROLLER-ONLY
                      </span>
                    </div>
                    <p className="text-xs text-zinc-300 mt-1 max-w-xl">
                      Whichever physical controller presses <strong className="text-white font-semibold">[B]</strong> immediately claims the <strong className="text-white">Left Screen (P1)</strong>. The remaining controller is automatically assigned to the <strong className="text-purple-300">Right Screen (P2)</strong>.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {gamepadCount >= 2 && (
                    <button
                      onClick={handleManualSwap}
                      className="alive-btn px-3 py-2 rounded-xl bg-white/[0.05] hover:bg-purple-500/15 border border-white/15 text-xs text-zinc-200 transition flex items-center gap-1.5 cursor-pointer"
                      title="Swap Left and Right Controllers [X]"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5 text-purple-300" />
                      <span>SWAP SIDES [X]</span>
                    </button>
                  )}
                  <div
                    className={`px-3 py-2 rounded-xl border text-xs font-mono flex items-center gap-1.5 ${
                      gamepadCount > 0
                        ? "bg-purple-500/20 border-purple-400/35 text-white"
                        : "bg-amber-500/10 border-amber-400/35 text-amber-200 animate-pulse"
                    }`}
                  >
                    <Radio className="w-3.5 h-3.5 text-purple-200" />
                    <span>
                      {gamepadCount >= 2
                        ? `${gamepadCount} CONTROLLERS LINKED`
                        : gamepadCount === 1
                        ? "1 CONTROLLER LINKED"
                        : "CONNECT & PRESS ANY BUTTON"}
                    </span>
                  </div>
                </div>
              </div>

              {lastClaimedMessage && (
                <div className="mt-3 pt-3 border-t border-white/[0.08] text-[11px] font-mono text-purple-300 flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-white" />
                  <span>{lastClaimedMessage}</span>
                </div>
              )}
            </div>

            {/* Split Screen Side-by-Side Verification Sectors */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* === LEFT SECTOR: PLAYER 1 (PURE WHITE ACCENT) === */}
              <div className="p-4 sm:p-5 rounded-2xl bg-black/80 border border-white/25 shadow-[0_0_32px_rgba(255,255,255,0.06)] flex flex-col space-y-3.5">
                <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.85)]"></span>
                    <span className="text-xs font-bold tracking-wider text-white uppercase">
                      LEFT SCREEN • PLAYER 1 (0..600)
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-white/10 border border-white/25 text-white">
                    {hasBClaimed ? "CLAIMED VIA [B]" : "PRIMARY LINK"}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs font-mono bg-white/[0.03] p-2.5 rounded-xl border border-white/[0.08]">
                  <div className="flex items-center gap-2">
                    <Gamepad2 className="w-4 h-4 text-white" />
                    <span className="text-white font-semibold truncate max-w-[190px]">
                      {p1ConnectedPad?.id.split("(")[0].trim() || `Hardware Index #${assignedP1Index}`}
                    </span>
                  </div>
                  <span className="text-[10px] text-zinc-400">Pad #{assignedP1Index}</span>
                </div>

                {/* Live Real-time Oscilloscope for Player 1 */}
                <div className="border border-white/10 rounded-xl overflow-hidden bg-black/60">
                  <div className="px-3 py-1.5 bg-white/[0.04] text-[10px] font-mono text-zinc-400 flex justify-between items-center">
                    <span>SECTOR 1 TELEMETRY</span>
                    <span className="text-white">PARALLEL THREAD</span>
                  </div>
                  <div className="p-2">
                    <JoystickVisualizer
                      config={config}
                      gamepadIndex={assignedP1Index}
                      compact={true}
                    />
                  </div>
                </div>

                <div className="text-[11px] text-zinc-400 leading-relaxed">
                  D-Pad positions, <strong className="text-white">[A]</strong> locks coordinates, Right Stick aims 360°, Left Stick adjusts speed, <strong className="text-white">[RT]/[A]</strong> launches.
                </div>
              </div>

              {/* === RIGHT SECTOR: PLAYER 2 (ELECTRIC PURPLE ACCENT) === */}
              <div className="p-4 sm:p-5 rounded-2xl bg-[#080311]/90 border border-purple-500/35 shadow-[0_0_32px_rgba(168,85,247,0.12)] flex flex-col space-y-3.5">
                <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-purple-400 shadow-[0_0_10px_rgba(192,132,252,0.85)]"></span>
                    <span className="text-xs font-bold tracking-wider text-purple-300 uppercase">
                      RIGHT SCREEN • PLAYER 2 (600..1200)
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-purple-500/15 border border-purple-400/35 text-purple-200">
                    {isSingleMode
                      ? "SOLO MODE (STANDBY)"
                      : assignedP2Index !== null
                      ? "AUTO-ASSIGNED VIA [B]"
                      : "STANDBY"}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs font-mono bg-purple-500/[0.06] p-2.5 rounded-xl border border-purple-500/20">
                  <div className="flex items-center gap-2">
                    <Gamepad2 className="w-4 h-4 text-purple-300" />
                    <span className="text-zinc-100 font-semibold truncate max-w-[190px]">
                      {isSingleMode
                        ? "1 Controller Mode (P2 Idle)"
                        : p2ConnectedPad?.id.split("(")[0].trim() ||
                          (assignedP2Index !== null
                            ? `Hardware Index #${assignedP2Index}`
                            : "No 2nd Gamepad")}
                    </span>
                  </div>
                  <span className="text-[10px] text-zinc-400">
                    {assignedP2Index !== null ? `Pad #${assignedP2Index}` : "Idle"}
                  </span>
                </div>

                {/* Live Real-time Oscilloscope for Player 2 */}
                <div className="border border-purple-500/20 rounded-xl overflow-hidden bg-black/60">
                  <div className="px-3 py-1.5 bg-purple-500/[0.06] text-[10px] font-mono text-zinc-400 flex justify-between items-center">
                    <span>SECTOR 2 TELEMETRY</span>
                    <span className="text-purple-300">ISOLATED THREAD</span>
                  </div>
                  <div className="p-2">
                    <JoystickVisualizer
                      config={config}
                      gamepadIndex={isSingleMode ? null : assignedP2Index}
                      compact={true}
                    />
                  </div>
                </div>

                <div className="text-[11px] text-zinc-400 leading-relaxed">
                  {isSingleMode
                    ? "Second controller can be connected anytime or press [B] to swap."
                    : "Independent analog stick and RCS thrusters. Strictly zero crosstalk."}
                </div>
              </div>
            </div>

            {/* Launch / Confirm Bar */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
              <div className="flex items-center gap-2 text-xs font-mono text-zinc-400">
                <ShieldCheck className="w-4 h-4 text-purple-300" />
                <span>
                  {gamepadCount > 0
                    ? "Controller-Only Lock Active · Simultaneous Hardware Threading Verified"
                    : "Controller-Only Lock: Connect a gamepad and press any button to unlock"}
                </span>
              </div>

              <div className="flex items-center gap-3 w-full sm:w-auto">
                <button
                  onClick={handleConfirmAndStart}
                  disabled={gamepadCount === 0}
                  className={`alive-btn w-full sm:w-auto px-8 py-3 rounded-xl font-bold text-xs tracking-wider transition-all duration-200 flex items-center justify-center gap-2 ${
                    gamepadCount > 0
                      ? "bg-white hover:bg-purple-100 text-black active:scale-95 shadow-[0_0_32px_rgba(168,85,247,0.35)] cursor-pointer"
                      : "bg-zinc-900 border border-white/10 text-zinc-500 cursor-not-allowed"
                  }`}
                >
                  <Swords className={`w-4 h-4 ${gamepadCount > 0 ? "text-black" : "text-zinc-500"}`} />
                  <span>
                    {gamepadCount > 0
                      ? "CONFIRM & ENTER DUEL [PRESS A / START]"
                      : "CONNECT CONTROLLER TO CONTINUE"}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* --- TAB 2: JOYSTICK SENSITIVITY CALIBRATION --- */}
        {activeTab === "config" && (
          <div className="my-5 space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-5 flex flex-col">
                <JoystickVisualizer
                  config={config}
                  gamepadIndex={assignedP1Index}
                />
              </div>

              <div className="lg:col-span-7 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
                  <span className="text-xs font-semibold text-zinc-300 tracking-wider">
                    CALIBRATION PRESETS [X TO CYCLE]
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => handleApplyPreset("precision")}
                      className="px-2.5 py-1 rounded-lg bg-black/60 hover:bg-purple-500/20 border border-white/10 hover:border-purple-400/35 text-[11px] text-zinc-300 transition cursor-pointer"
                    >
                      PRECISION
                    </button>
                    <button
                      onClick={() => handleApplyPreset("balanced")}
                      className="px-2.5 py-1 rounded-lg bg-black/60 hover:bg-purple-500/20 border border-white/10 hover:border-purple-400/35 text-[11px] text-zinc-300 transition cursor-pointer"
                    >
                      BALANCED
                    </button>
                    <button
                      onClick={() => handleApplyPreset("snappy")}
                      className="px-2.5 py-1 rounded-lg bg-black/60 hover:bg-purple-500/20 border border-white/10 hover:border-purple-400/35 text-[11px] text-zinc-300 transition cursor-pointer"
                    >
                      SNAPPY
                    </button>
                  </div>
                </div>

                {/* Deadzone */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-300 font-medium">INNER DEADZONE</span>
                    <span className="font-mono text-white">
                      {Math.round(config.deadzone * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.05"
                    max="0.45"
                    step="0.01"
                    value={config.deadzone}
                    onChange={(e) => handleUpdateConfig({ deadzone: parseFloat(e.target.value) })}
                    className="w-full h-1.5 bg-zinc-900 rounded-lg appearance-none cursor-pointer accent-purple-500"
                  />
                </div>

                {/* Sensitivity */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-300 font-medium">AIM SENSITIVITY</span>
                    <span className="font-mono text-white">
                      {config.sensitivity.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.30"
                    max="2.00"
                    step="0.05"
                    value={config.sensitivity}
                    onChange={(e) =>
                      handleUpdateConfig({ sensitivity: parseFloat(e.target.value) })
                    }
                    className="w-full h-1.5 bg-zinc-900 rounded-lg appearance-none cursor-pointer accent-purple-500"
                  />
                </div>

                {/* Smoothing */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-300 font-medium">ANGULAR DAMPING</span>
                    <span className="font-mono text-purple-200">
                      {Math.round(config.smoothing * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.00"
                    max="0.60"
                    step="0.02"
                    value={config.smoothing}
                    onChange={(e) => handleUpdateConfig({ smoothing: parseFloat(e.target.value) })}
                    className="w-full h-1.5 bg-zinc-900 rounded-lg appearance-none cursor-pointer accent-purple-500"
                  />
                </div>

                {/* Power Curve */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-300 font-medium">EXPONENTIAL POWER CURVE</span>
                    <span className="font-mono text-purple-200">
                      {config.powerCurve.toFixed(1)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="1.0"
                    max="2.5"
                    step="0.1"
                    value={config.powerCurve}
                    onChange={(e) => handleUpdateConfig({ powerCurve: parseFloat(e.target.value) })}
                    className="w-full h-1.5 bg-zinc-900 rounded-lg appearance-none cursor-pointer accent-purple-500"
                  />
                </div>

                {/* Toggles */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
                  <label className="flex items-center gap-2 p-2.5 rounded-xl bg-black/60 border border-purple-500/30 text-xs text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.vibrationEnabled}
                      onChange={(e) =>
                        handleUpdateConfig({ vibrationEnabled: e.target.checked })
                      }
                      className="rounded border-zinc-700 text-purple-500 focus:ring-0 accent-purple-500"
                    />
                    <span>Haptics &amp; Hull Effect</span>
                  </label>

                  <label className="flex items-center gap-2 p-2.5 rounded-xl bg-black/60 border border-white/[0.08] text-xs text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.fineAimDpad}
                      onChange={(e) => handleUpdateConfig({ fineAimDpad: e.target.checked })}
                      className="rounded border-zinc-700 text-purple-500 focus:ring-0 accent-purple-500"
                    />
                    <span>D-Pad Nudge</span>
                  </label>

                  <label className="flex items-center gap-2 p-2.5 rounded-xl bg-black/60 border border-white/[0.08] text-xs text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.precisionBumperMode}
                      onChange={(e) =>
                        handleUpdateConfig({ precisionBumperMode: e.target.checked })
                      }
                      className="rounded border-zinc-700 text-purple-500 focus:ring-0 accent-purple-500"
                    />
                    <span>LB Precision Aim</span>
                  </label>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setActiveTab("assign")}
                className="alive-btn px-6 py-2 rounded-xl bg-white text-black font-semibold text-xs tracking-wider transition hover:bg-purple-100 cursor-pointer"
              >
                RETURN TO ALLOCATION [B]
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
