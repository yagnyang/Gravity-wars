"use client";

import React, { useState, useEffect, useCallback } from "react";
import { PvPArena } from "../game/pvp/arenaGenerator";
import {
  ShieldCheck,
  Target,
  Compass,
  Zap,
  Flame,
  Orbit,
  Gamepad2,
  Clock,
  ArrowRight,
  Sliders,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Fuel,
  Radio,
  Wind,
  Disc,
  Snowflake,
} from "lucide-react";
import { audio } from "../game/core/audio";
import { haptics } from "../game/input/haptics";

interface PreDuelBriefingModalProps {
  isOpen: boolean;
  arena: PvPArena;
  roundNumber: number;
  maxStages?: number;
  targetScore: number;
  arenaNumber?: number;
  totalArenas?: number;
  isRandomArena?: boolean;
  singleControllerMode?: boolean;
  p1GamepadIndex?: number;
  p2GamepadIndex?: number | null;
  onLaunchMatch: () => void;
  onBackToSetup: () => void;
}

export const PreDuelBriefingModal: React.FC<PreDuelBriefingModalProps> = ({
  isOpen,
  arena,
  roundNumber,
  maxStages = 6,
  targetScore,
  arenaNumber = 1,
  totalArenas = 10,
  isRandomArena = false,
  singleControllerMode = true,
  p1GamepadIndex = 0,
  p2GamepadIndex = null,
  onLaunchMatch,
  onBackToSetup,
}) => {
  const [p1Locked, setP1Locked] = useState<boolean>(false);
  const [p2Locked, setP2Locked] = useState<boolean>(false);
  const [countdown, setCountdown] = useState<number | null>(null);

  // Reset locks when modal opens
  useEffect(() => {
    if (isOpen) {
      setP1Locked(false);
      setP2Locked(false);
      setCountdown(null);
    }
  }, [isOpen, arena.seed]);

  // Synchronized Countdown Timer when both players lock in
  useEffect(() => {
    if (!isOpen) return;

    if (p1Locked && p2Locked) {
      const pulseBoth = (isFinal: boolean) => {
        if (typeof navigator !== "undefined" && navigator.getGamepads) {
          const gps = navigator.getGamepads();
          if (gps[p1GamepadIndex]) haptics.playCountdownTick(1, gps[p1GamepadIndex], isFinal);
          if (p2GamepadIndex !== null && gps[p2GamepadIndex]) {
            haptics.playCountdownTick(2, gps[p2GamepadIndex], isFinal);
          }
        }
      };

      // Start 3-second synchronized launch countdown (pure tactile haptic pulses)
      setCountdown(3);
      audio.playCountdownBeep(false);
      pulseBoth(false);

      const interval = setInterval(() => {
        setCountdown((prev) => {
          if (prev === null) return null;
          if (prev <= 1) {
            clearInterval(interval);
            audio.playCountdownBeep(true);
            pulseBoth(true);
            setTimeout(() => {
              onLaunchMatch();
            }, 300);
            return 0;
          }
          audio.playCountdownBeep(false);
          pulseBoth(false);
          return prev - 1;
        });
      }, 1000);

      return () => clearInterval(interval);
    } else {
      setCountdown(null);
    }
  }, [p1Locked, p2Locked, isOpen, onLaunchMatch, p1GamepadIndex, p2GamepadIndex]);

  // Pure Controller-Only Polling for Ready Locks ([A / RT]), Instant Launch ([START]), and Setup ([B])
  useEffect(() => {
    if (!isOpen) return;

    let animId: number;
    // Seed initial held states so buttons held from Controller Setup do not immediately fire
    let p1PrevReady = true;
    let p2PrevReady = true;
    let prevStart = true;
    let prevBack = true;

    const getAssignedPads = () => {
      if (typeof navigator === "undefined" || !navigator.getGamepads) {
        return { gp1: null as Gamepad | null, gp2: null as Gamepad | null };
      }
      const gps = navigator.getGamepads();
      if (singleControllerMode) {
        const gp1 =
          p1GamepadIndex >= 0 && p1GamepadIndex < gps.length && gps[p1GamepadIndex]?.connected
            ? gps[p1GamepadIndex]
            : gps[0]?.connected
            ? gps[0]
            : null;
        return { gp1, gp2: null };
      }
      const gp1 =
        p1GamepadIndex >= 0 && p1GamepadIndex < gps.length && gps[p1GamepadIndex]?.connected
          ? gps[p1GamepadIndex]
          : null;
      const gp2 =
        p2GamepadIndex !== null &&
        p2GamepadIndex !== p1GamepadIndex &&
        p2GamepadIndex >= 0 &&
        p2GamepadIndex < gps.length &&
        gps[p2GamepadIndex]?.connected
          ? gps[p2GamepadIndex]
          : null;
      return { gp1, gp2 };
    };

    const pollGamepads = () => {
      const { gp1, gp2 } = getAssignedPads();

      const startPressed = !!(gp1?.buttons[9]?.pressed || gp2?.buttons[9]?.pressed);
      const backPressed = !!(gp1?.buttons[1]?.pressed || gp2?.buttons[1]?.pressed);

      if (startPressed && !prevStart) {
        audio.playUiClick();
        onLaunchMatch();
        return;
      }
      if (backPressed && !prevBack) {
        audio.playUiClick();
        onBackToSetup();
        return;
      }
      prevStart = startPressed;
      prevBack = backPressed;

      if (singleControllerMode) {
        if (gp1) {
          const p1Btn = !!(
            gp1.buttons[0]?.pressed ||
            (gp1.buttons[7] && gp1.buttons[7].value > 0.4)
          );
          if (p1Btn && !p1PrevReady) {
            audio.playUiClick();
            haptics.playCoordinateLock(1, gp1);
            setP1Locked((prev) => !prev);
            setP2Locked((prev) => !prev);
          }
          p1PrevReady = p1Btn;
        }
      } else {
        if (gp1) {
          const p1Btn = !!(
            gp1.buttons[0]?.pressed ||
            (gp1.buttons[7] && gp1.buttons[7].value > 0.4)
          );
          if (p1Btn && !p1PrevReady) {
            audio.playUiClick();
            haptics.playCoordinateLock(1, gp1);
            setP1Locked((prev) => !prev);
          }
          p1PrevReady = p1Btn;
        }

        if (gp2) {
          const p2Btn = !!(
            gp2.buttons[0]?.pressed ||
            (gp2.buttons[7] && gp2.buttons[7].value > 0.4)
          );
          if (p2Btn && !p2PrevReady) {
            audio.playUiClick();
            haptics.playCoordinateLock(2, gp2);
            setP2Locked((prev) => !prev);
          }
          p2PrevReady = p2Btn;
        }
      }

      animId = requestAnimationFrame(pollGamepads);
    };

    animId = requestAnimationFrame(pollGamepads);
    return () => cancelAnimationFrame(animId);
  }, [isOpen, singleControllerMode, p1GamepadIndex, p2GamepadIndex, onLaunchMatch, onBackToSetup]);

  if (!isOpen) return null;

  // Analyze arena topology for intelligent tactical reconnaissance
  const suns = arena.celestialBodies.filter((b) => b.type === "sun");
  const redGiants = arena.celestialBodies.filter((b) => b.type === "red_giant");
  const wormholeBlackHoles = arena.celestialBodies.filter(
    (b) => b.type === "black_hole" && !!b.linkedBodyId
  );
  const kerrBlackHoles = arena.celestialBodies.filter(
    (b) => b.type === "black_hole" && !b.linkedBodyId
  );
  const pulsars = arena.celestialBodies.filter((b) => b.type === "pulsar");
  const iceGiants = arena.celestialBodies.filter((b) => b.type === "ice_giant");
  const gasGiants = arena.celestialBodies.filter((b) => b.type === "gas_giant");
  const atmospheres = arena.celestialBodies.filter(
    (b) => b.type !== "ice_giant" && b.type !== "gas_giant" && b.atmosphereRadius && b.atmosphereRadius > b.radius
  );
  const negativeSuns = arena.celestialBodies.filter((b) => b.type === "negative_sun");
  const orbitingBodies = arena.celestialBodies.filter((b) => b.orbitCenter && b.orbitRadius);
  const fuelPods = arena.fuelCheckpoints || [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/95 backdrop-blur-2xl animate-in fade-in duration-200 select-none font-sans text-zinc-100">
      <div className="relative w-full max-w-4xl bg-[#05020a] border border-purple-500/25 rounded-3xl shadow-[0_0_90px_rgba(0,0,0,0.95),0_0_50px_rgba(147,51,234,0.14)] flex flex-col overflow-hidden p-5 sm:p-7 max-h-[92vh] overflow-y-auto">
        
        {/* --- HEADER: MATCHUP BRIEFING & FAIR-PLAY CERTIFICATION --- */}
        <div className="flex items-center justify-between pb-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-purple-500/15 border border-purple-400/35 flex items-center justify-center text-white">
              <ShieldCheck className="w-4 h-4 text-purple-200" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-sm sm:text-base font-semibold tracking-wider text-white uppercase">
                  PRE-DUEL RECON & FAIR MATCHUP BRIEFING
                </h1>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/20 text-white font-mono font-medium">
                  FAIR & SQUARE VERIFIED
                </span>
                {arena.verified && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/15 border border-purple-400/35 text-purple-200 font-mono font-medium">
                    SOLVABLE PATH ✓
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Confirm combinatorial orbital topology & mechanics before synchronized launch
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                audio.playUiClick();
                onBackToSetup();
              }}
              onMouseEnter={() => audio.playUiHover()}
              className="alive-btn px-3 py-1.5 rounded-xl border border-white/10 hover:bg-purple-500/10 text-zinc-300 text-xs transition flex items-center gap-1.5 cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5 text-purple-300" />
              <span>CONTROLLER SETUP [B]</span>
            </button>
          </div>
        </div>

        {/* --- MAIN BRIEFING GRID --- */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 my-5">
          
          {/* COLUMN 1: ARENA TOPOLOGY & HAZARD RECONNAISSANCE */}
          <div className="flex flex-col justify-between p-4 rounded-2xl bg-white/[0.02] border border-white/[0.08] space-y-4">
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-zinc-200 tracking-wider uppercase flex items-center gap-1.5">
                  <Compass className="w-3.5 h-3.5 text-purple-300" />
                  <span>ARENA BRIEFING &amp; SENSORS</span>
                </span>
                <span className="text-[10px] font-mono text-purple-300 font-semibold">
                  {isRandomArena ? `RANDOM #${arena.seed}` : `ARENA ${arenaNumber} / ${totalArenas}`}
                </span>
              </div>

              {/* Arena Identity Card */}
              <div className="p-3.5 rounded-xl bg-black/75 border border-purple-500/20 mb-3 space-y-2.5">
                <div className="text-xs font-semibold text-white tracking-wide flex items-center justify-between gap-2">
                  <span>{arena.name}</span>
                  <span
                    className={`text-[10px] uppercase font-mono px-2 py-0.5 rounded border ${
                      arena.difficulty === "EXTREME"
                        ? "bg-red-500/15 border-red-400/35 text-red-200"
                        : arena.difficulty === "TACTICAL"
                        ? "bg-purple-500/15 border-purple-400/30 text-purple-200"
                        : "bg-white/[0.06] border-white/15 text-zinc-200"
                    }`}
                  >
                    {arena.difficulty}
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-purple-500/10 border border-purple-400/20 text-[11px] text-purple-100 leading-relaxed italic">
                  &ldquo;{arena.description}&rdquo;
                </div>
              </div>

              {/* Detected Gravitational Features */}
              <div className="space-y-2">
                <div className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
                  GRAVITATIONAL RADAR READOUT
                </div>

                <div className="grid grid-cols-1 gap-1.5 text-[11px] font-mono">
                  {kerrBlackHoles.length > 0 && (
                    <div className="p-2 rounded-lg bg-purple-500/10 border border-purple-400/30 text-zinc-100 flex items-center gap-2.5">
                      <span className="w-5 h-5 rounded-md bg-purple-500/20 border border-purple-400/35 flex items-center justify-center shrink-0">
                        <Orbit className="w-3 h-3 text-purple-200" />
                      </span>
                      <span>
                        <strong className="text-purple-200">Kerr Singularity:</strong> Skim spinning Ergosphere for Penrose boost &amp; +20 Fuel; avoid horizon
                      </span>
                    </div>
                  )}

                  {wormholeBlackHoles.length > 0 && (
                    <div className="p-2 rounded-lg bg-white/[0.03] border border-purple-400/25 text-zinc-200 flex items-center gap-2.5">
                      <span className="w-5 h-5 rounded-md bg-purple-500/15 border border-purple-400/30 flex items-center justify-center shrink-0">
                        <Orbit className="w-3 h-3 text-white" />
                      </span>
                      <span>
                        <strong className="text-white">Wormhole Pair:</strong> Enter Black Hole horizon to warp out White Hole +12 Fuel
                      </span>
                    </div>
                  )}

                  {pulsars.length > 0 && (
                    <div className="p-2 rounded-lg bg-white/[0.025] border border-white/10 text-zinc-200 flex items-center gap-2.5">
                      <span className="w-5 h-5 rounded-md bg-purple-500/15 border border-purple-400/30 flex items-center justify-center shrink-0">
                        <Radio className="w-3 h-3 text-purple-200" />
                      </span>
                      <span>{pulsars.length} Sweeping Pulsar: Twin plasma plumes push comets outward</span>
                    </div>
                  )}

                  {iceGiants.length > 0 && (
                    <div className="p-2 rounded-lg bg-white/[0.025] border border-white/10 text-zinc-200 flex items-center gap-2.5">
                      <span className="w-5 h-5 rounded-md bg-purple-500/15 border border-purple-400/30 flex items-center justify-center shrink-0">
                        <Snowflake className="w-3 h-3 text-white" />
                      </span>
                      <span>{iceGiants.length} Cryo-Vortex Giant: Swirling frost-mist slipstream whips trajectory</span>
                    </div>
                  )}

                  {redGiants.length > 0 && (
                    <div className="p-2 rounded-lg bg-white/[0.025] border border-white/10 text-zinc-200 flex items-center gap-2.5">
                      <span className="w-5 h-5 rounded-md bg-purple-500/15 border border-purple-400/30 flex items-center justify-center shrink-0">
                        <Wind className="w-3 h-3 text-purple-200" />
                      </span>
                      <span>{redGiants.length} Red Giant: Outward coronal wind cushion opposes gravity pull</span>
                    </div>
                  )}

                  {gasGiants.length > 0 && (
                    <div className="p-2 rounded-lg bg-white/[0.025] border border-white/10 text-zinc-200 flex items-center gap-2.5">
                      <span className="w-5 h-5 rounded-md bg-purple-500/15 border border-purple-400/30 flex items-center justify-center shrink-0">
                        <Disc className="w-3 h-3 text-purple-200" />
                      </span>
                      <span>{gasGiants.length} Ringed Gas Giant: Atmosphere &amp; ring plane aerobrake velocity</span>
                    </div>
                  )}

                  {suns.length > 0 && (
                    <div className="p-2 rounded-lg bg-white/[0.025] border border-white/10 text-zinc-200 flex items-center gap-2.5">
                      <span className="w-5 h-5 rounded-md bg-purple-500/15 border border-purple-400/30 flex items-center justify-center shrink-0">
                        <Flame className="w-3 h-3 text-white" />
                      </span>
                      <span>{suns.length} Primary Star: High delta-V gravity slingshot anchor</span>
                    </div>
                  )}

                  {atmospheres.length > 0 && (
                    <div className="p-2 rounded-lg bg-white/[0.025] border border-white/10 text-zinc-200 flex items-center gap-2.5">
                      <span className="w-5 h-5 rounded-md bg-purple-500/15 border border-purple-400/30 flex items-center justify-center shrink-0">
                        <Zap className="w-3 h-3 text-white" />
                      </span>
                      <span>{atmospheres.length} Atmosphere Zones: Bends trajectory &amp; drains kinetic speed</span>
                    </div>
                  )}

                  {negativeSuns.length > 0 && (
                    <div className="p-2 rounded-lg bg-white/[0.025] border border-white/10 text-zinc-200 flex items-center gap-2.5">
                      <span className="w-5 h-5 rounded-md bg-purple-500/15 border border-purple-400/30 flex items-center justify-center shrink-0">
                        <AlertTriangle className="w-3 h-3 text-purple-300" />
                      </span>
                      <span>{negativeSuns.length} Dark Repulsor: Propels comets away from core</span>
                    </div>
                  )}

                  {orbitingBodies.length > 0 && (
                    <div className="p-2 rounded-lg bg-white/[0.025] border border-white/10 text-zinc-200 flex items-center gap-2.5">
                      <span className="w-5 h-5 rounded-md bg-purple-500/15 border border-purple-400/30 flex items-center justify-center shrink-0">
                        <Orbit className="w-3 h-3 text-white" />
                      </span>
                      <span>{orbitingBodies.length} Moving Planetoids: Timing orbital launch windows is vital</span>
                    </div>
                  )}

                  {fuelPods.length > 0 && (
                    <div className="p-2 rounded-lg bg-purple-500/10 border border-purple-400/30 text-purple-100 flex items-center gap-2.5">
                      <span className="w-5 h-5 rounded-md bg-purple-500/20 border border-purple-400/35 flex items-center justify-center shrink-0">
                        <Fuel className="w-3 h-3 text-purple-200" />
                      </span>
                      <span>{fuelPods.length} Fuel Pocket{fuelPods.length > 1 ? "s" : ""}: Fly through anytime for +{fuelPods[0].fuelAmount} Fuel</span>
                    </div>
                  )}

                  <div className="p-2 rounded-lg bg-white/[0.04] border border-white/15 text-zinc-200 flex items-center gap-2.5">
                    <span className="w-5 h-5 rounded-md bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
                      <Target className="w-3 h-3 text-white" />
                    </span>
                    <span>3-Gate Slalom: Gate Alpha → Gate Bravo → Omega Beacon</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Symmetrical Parity Proof */}
            <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06] text-[10px] text-zinc-400 flex items-center justify-between font-mono">
              <span>INITIAL FUEL: {arena.initialFuel}</span>
              <span>MASS: 1.0</span>
              <span>START SPEED: 0 KM/S</span>
            </div>
          </div>

          {/* COLUMN 2: FAIR-PLAY PROTOCOLS & CONTROLS TUTORIAL */}
          <div className="flex flex-col justify-between p-4 rounded-2xl bg-white/[0.02] border border-white/[0.08] space-y-4">
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-zinc-200 tracking-wider uppercase flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-purple-300" />
                  <span>MATCH RULES &amp; CONTROLS TUTORIAL</span>
                </span>
                <span className="text-[10px] font-mono text-zinc-400">
                  STAGE {Math.min(roundNumber, maxStages)}/{maxStages} · FIRST TO {targetScore}
                </span>
              </div>

              {/* Fair-Play Conditions Checklist */}
              <div className="space-y-1.5 mb-4">
                <div className="flex items-start gap-2 text-xs text-zinc-300">
                  <CheckCircle2 className="w-3.5 h-3.5 text-white shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">Mirrored Gravity:</strong> Left and right sectors have mathematically identical gravitational fields.
                  </span>
                </div>
                <div className="flex items-start gap-2 text-xs text-zinc-300">
                  <CheckCircle2 className="w-3.5 h-3.5 text-purple-300 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">Simultaneous Start:</strong> Launch countdown starts only when both players lock their readiness.
                  </span>
                </div>
                <div className="flex items-start gap-2 text-xs text-zinc-300">
                  <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">1-Minute Stage Limit (Max {maxStages} Stages):</strong> Complete all 3 markers within 1:00 to lock out your opponent &amp; score +1 point (crashes auto-relaunch). First to {targetScore} wins — max {maxStages} stages per session!
                  </span>
                </div>
                <div className="flex items-start gap-2 text-xs text-zinc-300">
                  <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">Sector Bounds (3s Rule):</strong> Leaving your visible sector triggers a thin neon border &amp; 3.0s timer — return inside or lose your comet!
                  </span>
                </div>
              </div>

              {/* 3-Step Execution Tutorial */}
              <div className="p-3.5 rounded-xl bg-black/75 border border-white/[0.06] space-y-2.5">
                <div className="text-[10px] font-semibold tracking-wider text-purple-200 uppercase">
                  3-STEP ORBITAL EXECUTION DRILL
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex items-start gap-2.5">
                    <span className="w-4 h-4 rounded-full bg-purple-500/25 border border-purple-400/40 text-white font-mono text-[10px] flex items-center justify-center shrink-0">1</span>
                    <div>
                      <span className="font-semibold text-zinc-200">Launch Zone Positioning: </span>
                      <span className="text-zinc-400">Use D-Pad to move inside the launch zone; press [A] to lock coordinates.</span>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <span className="w-4 h-4 rounded-full bg-purple-500/25 border border-purple-400/40 text-white font-mono text-[10px] flex items-center justify-center shrink-0">2</span>
                    <div>
                      <span className="font-semibold text-zinc-200">Aim &amp; Launch Speed: </span>
                      <span className="text-zinc-400">Aim 360° with Right Stick; push Left Stick ◀ / ▶ to dial launch speed, then pull [RT] to launch.</span>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <span className="w-4 h-4 rounded-full bg-purple-500/25 border border-purple-400/40 text-white font-mono text-[10px] flex items-center justify-center shrink-0">3</span>
                    <div>
                      <span className="font-semibold text-zinc-200">Mid-Flight Maneuver &amp; Speed Control: </span>
                      <span className="text-zinc-400">Steer 360° with Right Stick; hold Left Trigger [LT] + Right Stick UP/DOWN to boost or brake mid-flight.</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Quick-Skip Hint (Controller-Only) */}
            <div className="text-[10px] text-zinc-400 text-center font-mono">
              Press [START] on either controller to launch immediately · [B] Setup
            </div>
          </div>
        </div>

        {/* --- BOTTOM SECTION: SYNCHRONIZED DUAL READY LOCK --- */}
        <div className="pt-4 border-t border-white/[0.08] flex flex-col sm:flex-row items-center justify-between gap-4">
          
          {/* PLAYER 1 READY LOCK BUTTON (WHITE ACCENT) */}
          <button
            onClick={() => {
              audio.playUiClick();
              setP1Locked(!p1Locked);
            }}
            onMouseEnter={() => audio.playUiHover()}
            className={`alive-btn w-full sm:w-auto flex-1 py-3 px-5 rounded-2xl border text-xs font-semibold tracking-wider transition-all duration-200 flex items-center justify-center gap-2.5 cursor-pointer ${
              p1Locked
                ? "bg-white text-black border-white shadow-[0_0_24px_rgba(255,255,255,0.35)]"
                : "bg-white/[0.03] border-white/15 hover:bg-white/[0.06] text-zinc-300"
            }`}
          >
            <div className={`w-2.5 h-2.5 rounded-full ${p1Locked ? "bg-black shadow-[0_0_6px_rgba(0,0,0,0.8)]" : "bg-zinc-600"}`} />
            <span>{p1Locked ? "PLAYER 1 LOCKED IN ✓" : "PLAYER 1: LOCK READY [A / RT]"}</span>
          </button>

          {/* SYNCHRONIZED COUNTDOWN OR WAITING BADGE */}
          <div className="flex flex-col items-center min-w-[170px] shrink-0">
            {countdown !== null ? (
              <div className="flex flex-col items-center animate-in zoom-in-95 duration-150">
                <span className="text-[10px] font-mono tracking-widest text-purple-300 font-semibold uppercase animate-pulse">
                  SYNCHRONIZED LAUNCH
                </span>
                <span className="text-2xl sm:text-3xl font-extrabold font-mono text-white tracking-widest drop-shadow-[0_0_16px_rgba(168,85,247,0.8)]">
                  {countdown === 0 ? "LAUNCH!" : countdown}
                </span>
              </div>
            ) : (
              <div className="text-center">
                <span className="text-[10px] font-mono tracking-wider text-zinc-400 uppercase block">
                  DUAL-LOCK PROTOCOL
                </span>
                <span className="text-xs text-zinc-300 font-medium">
                  {p1Locked && !p2Locked
                    ? "Waiting for Player 2..."
                    : !p1Locked && p2Locked
                    ? "Waiting for Player 1..."
                    : "Both players must lock in"}
                </span>
              </div>
            )}
          </div>

          {/* PLAYER 2 READY LOCK BUTTON (ELECTRIC PURPLE ACCENT) */}
          <button
            onClick={() => {
              audio.playUiClick();
              setP2Locked(!p2Locked);
            }}
            onMouseEnter={() => audio.playUiHover()}
            className={`alive-btn w-full sm:w-auto flex-1 py-3 px-5 rounded-2xl border text-xs font-semibold tracking-wider transition-all duration-200 flex items-center justify-center gap-2.5 cursor-pointer ${
              p2Locked
                ? "bg-purple-500 text-white border-purple-400 shadow-[0_0_26px_rgba(168,85,247,0.5)]"
                : "bg-purple-500/[0.06] border-purple-500/25 hover:bg-purple-500/15 text-purple-100"
            }`}
          >
            <div className={`w-2.5 h-2.5 rounded-full ${p2Locked ? "bg-white shadow-[0_0_6px_rgba(255,255,255,0.85)]" : "bg-purple-500/40"}`} />
            <span>{p2Locked ? "PLAYER 2 LOCKED IN ✓" : "PLAYER 2: LOCK READY [A / RT]"}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
