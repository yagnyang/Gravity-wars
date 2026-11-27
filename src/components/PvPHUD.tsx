"use client";

import React from "react";
import { PvPScore, RoundWinner } from "./PvPCanvas";
import { ControlDevice } from "../game/input/pvpInputManager";
import {
  RotateCcw,
  Dices,
  Sliders,
  ShieldCheck,
  Clock,
} from "lucide-react";
import { audio } from "../game/core/audio";

interface PlayerTelemetry {
  fuel: number;
  maxFuel?: number;
  velocity: number;
  status: string;
  checkpointsCompleted?: number;
  totalCheckpoints?: number;
  activeCheckpointName?: string;
  outOfBoundsRemaining?: number | null;
  fuelFlash?: boolean;
}

interface PvPHUDProps {
  score: PvPScore;
  roundNumber: number;
  maxStages?: number;
  roundHistory?: RoundWinner[];
  targetScore: number;
  secondsLeft: number;
  arenaNumber: number;
  totalArenas: number;
  isRandomArena?: boolean;
  p1: PlayerTelemetry;
  p2: PlayerTelemetry;
  p1Mode?: ControlDevice;
  p2Mode?: ControlDevice;
  singleControllerMode?: boolean;
  roundWinner: RoundWinner;
  roundMessage: string;
  autoAdvanceSeconds?: number | null;
  arenaName: string;
  arenaCategory: string;
  arenaModules?: string[];
  arenaTopology?: string;
  arenaDifficulty?: string;
  arenaSeed: number;
  onNextRound: () => void;
  onRetryArena?: () => void;
  onRerollSeed: () => void;
  onResetMatch: () => void;
  onOpenControlsSetup: () => void;
  onOpenTutorial: () => void;
  onOpenBriefing?: () => void;
}

function formatClock(seconds: number): string {
  const clamped = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function formatCompactStatus(
  status: string,
  oobRemaining: number | null | undefined
): string | null {
  if (oobRemaining !== null && oobRemaining !== undefined) {
    return `${oobRemaining.toFixed(1)}s`;
  }
  if (status === "ORBIT_CLEAR") return "CLEAR";
  if (status === "LOCKED") return "LOCKED";
  if (status === "SIGNAL_LOST") return "LOST";
  if (status === "IMPACT") return "IMPACT";
  return null;
}

export const PvPHUD: React.FC<PvPHUDProps> = ({
  score,
  roundNumber,
  maxStages = 6,
  roundHistory = [],
  targetScore,
  secondsLeft,
  arenaNumber,
  totalArenas,
  isRandomArena = false,
  p1,
  p2,
  singleControllerMode = false,
  roundWinner,
  roundMessage,
  autoAdvanceSeconds = null,
  arenaName,
  arenaDifficulty,
  arenaSeed,
  onNextRound,
  onRetryArena,
  onRerollSeed,
  onOpenControlsSetup,
  onOpenBriefing,
}) => {
  const isMatchOver =
    score.p1 >= targetScore ||
    score.p2 >= targetScore ||
    roundHistory.length >= maxStages;
  const p1MaxFuel = p1.maxFuel ?? 100;
  const p2MaxFuel = p2.maxFuel ?? 100;
  const p1FuelPct = Math.max(0, Math.min(100, (p1.fuel / p1MaxFuel) * 100));
  const p2FuelPct = Math.max(0, Math.min(100, (p2.fuel / p2MaxFuel) * 100));
  const p1IsOob = p1.outOfBoundsRemaining !== null && p1.outOfBoundsRemaining !== undefined;
  const p2IsOob = p2.outOfBoundsRemaining !== null && p2.outOfBoundsRemaining !== undefined;
  const p1Badge = formatCompactStatus(p1.status, p1.outOfBoundsRemaining);
  const p2Badge = formatCompactStatus(p2.status, p2.outOfBoundsRemaining);
  const gateSymbols = ["α", "β", "Ω"] as const;

  const timerColorClass =
    secondsLeft <= 10
      ? "text-red-400 animate-pulse drop-shadow-[0_0_12px_rgba(248,113,113,0.75)]"
      : secondsLeft <= 20
      ? "text-amber-400 drop-shadow-[0_0_10px_rgba(251,191,36,0.5)]"
      : "text-white drop-shadow-[0_0_10px_rgba(255,255,255,0.3)]";

  return (
    <div className="fixed inset-0 pointer-events-none flex flex-col justify-between p-3 sm:p-4 select-none font-sans z-30">
      {/* --- TOP HEADER: SYMMETRIC 3-COLUMN SPLIT-ALIGNED TELEMETRY & CENTER CLOCK --- */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2 sm:gap-3 w-full">
        {/* P1 Top-Left Capsule (Pure White & Obsidian) */}
        <div className="justify-self-start max-w-full glass-panel rounded-full px-3 sm:px-4 py-1.5 sm:py-2 flex items-center gap-2 sm:gap-3.5 border border-white/15 hover:border-white/30 shadow-[0_8px_32px_rgba(0,0,0,0.7)] pointer-events-auto transition">
          {/* Identity */}
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.9)] animate-beacon shrink-0" />
            <span className="text-[11px] font-bold tracking-[0.2em] text-white">P1</span>
            {p1Badge && (
              <span
                className={`text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded-full border ${
                  p1IsOob
                    ? "bg-purple-500/20 border-purple-400/50 text-purple-200 shadow-[0_0_10px_rgba(192,132,252,0.45)] animate-pulse"
                    : p1.status === "ORBIT_CLEAR"
                    ? "bg-white text-black border-white"
                    : "bg-purple-500/15 border-purple-400/35 text-purple-300"
                }`}
              >
                {p1Badge}
              </span>
            )}
          </div>

          <div className="h-5 w-px bg-white/10" />

          {/* Fuel */}
          <div className="flex flex-col justify-center min-w-[56px]">
            <div className="flex items-baseline justify-between gap-1.5">
              <span className="text-[7.5px] font-mono tracking-[0.18em] text-zinc-500">FUEL</span>
              <span
                className={`text-[11px] font-mono font-semibold tabular-nums transition-colors ${
                  p1.fuelFlash ? "text-purple-200" : "text-white"
                }`}
              >
                {p1.fuel}
              </span>
            </div>
            <div className="w-14 h-[3px] bg-black/80 rounded-full mt-1 overflow-hidden border border-white/10">
              <div
                className={`h-full transition-all duration-150 ${
                  p1.fuelFlash
                    ? "bg-purple-400 shadow-[0_0_10px_rgba(192,132,252,0.95)]"
                    : p1FuelPct < 25
                    ? "bg-purple-500/85"
                    : "bg-white shadow-[0_0_8px_rgba(255,255,255,0.6)]"
                }`}
                style={{ width: `${p1FuelPct}%` }}
              />
            </div>
          </div>

          <div className="h-5 w-px bg-white/10" />

          {/* Velocity */}
          <div className="flex flex-col justify-center">
            <span className="text-[7.5px] font-mono tracking-[0.18em] text-zinc-500 leading-none">
              VEL
            </span>
            <div className="flex items-baseline gap-1 mt-0.5 tabular-nums font-mono leading-none">
              <span className="text-[11px] font-semibold text-zinc-100">{p1.velocity}</span>
              <span className="text-[8px] text-zinc-500">KM/S</span>
            </div>
          </div>

          <div className="h-5 w-px bg-white/10" />

          {/* Connected Orbital Gate Nodes */}
          <div className="flex items-center">
            {gateSymbols.map((sym, idx) => {
              const cleared = (p1.checkpointsCompleted ?? 0) >= idx + 1;
              return (
                <React.Fragment key={sym}>
                  {idx > 0 && (
                    <div
                      className={`w-3 h-px mb-2.5 transition-colors ${
                        (p1.checkpointsCompleted ?? 0) >= idx ? "bg-white/60" : "bg-white/15"
                      }`}
                    />
                  )}
                  <div className="flex flex-col items-center gap-0.5">
                    <span
                      className={`w-2 h-2 rounded-full transition-all ${
                        cleared
                          ? "bg-white shadow-[0_0_8px_rgba(255,255,255,0.95)]"
                          : "border border-white/25 bg-black"
                      }`}
                    />
                    <span
                      className={`text-[8px] font-mono leading-none ${
                        cleared ? "text-white font-semibold" : "text-zinc-500"
                      }`}
                    >
                      {sym}
                    </span>
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Center Floating Architectural Score & 60s Session Clock Island (Locked on 50% Split Divider) */}
        <div className="justify-self-center glass-panel rounded-3xl px-4 sm:px-5 py-1.5 flex flex-col items-center shadow-2xl pointer-events-auto border-t-purple-400/50 border-white/10 shrink-0">
          <div className="flex items-center gap-5">
            <span className="font-mono text-xl sm:text-2xl font-extrabold tracking-tight text-white tabular-nums drop-shadow-[0_0_12px_rgba(255,255,255,0.35)]">
              {score.p1}
            </span>
            <div className="flex flex-col items-center">
              <div className={`flex items-center gap-1.5 font-mono text-xl sm:text-2xl font-bold tracking-wider tabular-nums leading-none transition-colors ${timerColorClass}`}>
                <Clock className="w-3.5 h-3.5 opacity-75" />
                <span>{formatClock(secondsLeft)}</span>
              </div>
              <span className="text-[10px] font-semibold tracking-wider text-zinc-200 uppercase leading-tight mt-1">
                {arenaName}
              </span>
            </div>
            <span className="font-mono text-xl sm:text-2xl font-extrabold tracking-tight text-purple-400 tabular-nums drop-shadow-[0_0_12px_rgba(192,132,252,0.45)]">
              {score.p2}
            </span>
          </div>

          <div className="flex items-center gap-1.5 mt-0.5 text-[8.5px] font-mono tracking-wider">
            <span className="text-purple-300 uppercase">
              STAGE {Math.min(roundNumber, maxStages)}/{maxStages} · FT{targetScore}
            </span>
            <span className="text-zinc-600">·</span>
            <span className="text-zinc-300 uppercase">
              {isRandomArena ? `RANDOM #${arenaSeed}` : `LVL ${arenaNumber}/${totalArenas}`}
            </span>
            {arenaDifficulty && (
              <span
                className={`px-1.5 py-0.2 rounded border uppercase ${
                  arenaDifficulty === "EXTREME"
                    ? "bg-red-500/15 border-red-400/35 text-red-200"
                    : arenaDifficulty === "TACTICAL"
                    ? "bg-purple-500/15 border-purple-400/30 text-purple-200"
                    : "bg-white/[0.06] border-white/15 text-zinc-200"
                }`}
              >
                {arenaDifficulty}
              </span>
            )}
          </div>
        </div>

        {/* P2 Top-Right Capsule (Electric Purple & Obsidian — Exact Mirror) */}
        <div className="justify-self-end max-w-full glass-panel rounded-full px-3 sm:px-4 py-1.5 sm:py-2 flex items-center gap-2 sm:gap-3.5 border border-purple-500/30 hover:border-purple-400/50 shadow-[0_8px_32px_rgba(0,0,0,0.7),0_0_24px_rgba(147,51,234,0.14)] pointer-events-auto transition">
          {/* Connected Orbital Gate Nodes */}
          <div className="flex items-center">
            {gateSymbols.map((sym, idx) => {
              const cleared = (p2.checkpointsCompleted ?? 0) >= idx + 1;
              return (
                <React.Fragment key={sym}>
                  {idx > 0 && (
                    <div
                      className={`w-3 h-px mb-2.5 transition-colors ${
                        (p2.checkpointsCompleted ?? 0) >= idx
                          ? "bg-purple-400/70"
                          : "bg-purple-500/20"
                      }`}
                    />
                  )}
                  <div className="flex flex-col items-center gap-0.5">
                    <span
                      className={`w-2 h-2 rounded-full transition-all ${
                        cleared
                          ? "bg-purple-400 shadow-[0_0_8px_rgba(192,132,252,0.95)]"
                          : "border border-purple-400/35 bg-black"
                      }`}
                    />
                    <span
                      className={`text-[8px] font-mono leading-none ${
                        cleared ? "text-purple-200 font-semibold" : "text-zinc-500"
                      }`}
                    >
                      {sym}
                    </span>
                  </div>
                </React.Fragment>
              );
            })}
          </div>

          <div className="h-5 w-px bg-purple-500/20" />

          {/* Velocity */}
          <div className="flex flex-col justify-center text-right">
            <span className="text-[7.5px] font-mono tracking-[0.18em] text-zinc-500 leading-none">
              VEL
            </span>
            <div className="flex items-baseline justify-end gap-1 mt-0.5 tabular-nums font-mono leading-none">
              <span className="text-[11px] font-semibold text-zinc-100">{p2.velocity}</span>
              <span className="text-[8px] text-zinc-500">KM/S</span>
            </div>
          </div>

          <div className="h-5 w-px bg-purple-500/20" />

          {/* Fuel */}
          <div className="flex flex-col justify-center min-w-[56px]">
            <div className="flex items-baseline justify-between gap-1.5">
              <span
                className={`text-[11px] font-mono font-semibold tabular-nums transition-colors ${
                  p2.fuelFlash ? "text-white" : "text-purple-200"
                }`}
              >
                {p2.fuel}
              </span>
              <span className="text-[7.5px] font-mono tracking-[0.18em] text-zinc-500">FUEL</span>
            </div>
            <div className="w-14 h-[3px] bg-black/80 rounded-full mt-1 overflow-hidden border border-purple-500/25">
              <div
                className={`h-full transition-all duration-150 ml-auto ${
                  p2.fuelFlash
                    ? "bg-white shadow-[0_0_10px_rgba(255,255,255,0.95)]"
                    : p2FuelPct < 25
                    ? "bg-purple-600"
                    : "bg-purple-400 shadow-[0_0_8px_rgba(192,132,252,0.6)]"
                }`}
                style={{ width: `${p2FuelPct}%` }}
              />
            </div>
          </div>

          <div className="h-5 w-px bg-purple-500/20" />

          {/* Identity */}
          <div className="flex items-center gap-2">
            {p2Badge ? (
              <span
                className={`text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded-full border ${
                  p2IsOob
                    ? "bg-purple-500/25 border-purple-400/55 text-white shadow-[0_0_10px_rgba(217,70,239,0.5)] animate-pulse"
                    : p2.status === "ORBIT_CLEAR"
                    ? "bg-purple-500 text-white border-purple-400"
                    : "bg-purple-500/15 border-purple-400/35 text-purple-200"
                }`}
              >
                {p2Badge}
              </span>
            ) : singleControllerMode ? (
              <span className="text-[8.5px] font-mono tracking-wider text-purple-300/65 uppercase">
                SOLO
              </span>
            ) : null}
            <span className="text-[11px] font-bold tracking-[0.2em] text-purple-300">P2</span>
            <span className="w-2 h-2 rounded-full bg-purple-400 shadow-[0_0_10px_rgba(192,132,252,0.9)] animate-beacon shrink-0" />
          </div>
        </div>
      </div>

      {/* --- ROUND BANNER OVERLAY (OBSIDIAN & ELECTRIC PURPLE) --- */}
      {roundWinner && (
        <div className="self-center pointer-events-auto glass-panel-purple rounded-3xl px-7 py-5 flex flex-col items-center gap-2.5 shadow-[0_0_60px_rgba(0,0,0,0.9),0_0_40px_rgba(168,85,247,0.2)] animate-in fade-in zoom-in-95 duration-200 text-center">
          {(roundWinner === "p1" || roundWinner === "p2") && (
            <div className="flex items-center gap-2">
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold tracking-widest uppercase ${
                  roundWinner === "p1"
                    ? "bg-white text-black shadow-[0_0_16px_rgba(255,255,255,0.45)]"
                    : "bg-purple-500 text-white shadow-[0_0_16px_rgba(168,85,247,0.55)]"
                }`}
              >
                {roundWinner === "p1" ? "PLAYER 1 +1 POINT" : "PLAYER 2 +1 POINT"}
              </span>
              <span className="text-[10px] font-mono text-zinc-300 tracking-wider">
                {score.p1} – {score.p2} (FIRST TO {targetScore})
              </span>
            </div>
          )}

          <div
            className={`text-sm font-semibold tracking-wide ${
              roundWinner === "failed" ? "text-purple-200" : "text-white"
            }`}
          >
            {roundMessage}
          </div>

          {isMatchOver ? (
            <div className="text-[11px] font-mono tracking-widest text-purple-200 uppercase animate-pulse">
              {score.p1 >= targetScore
                ? `PLAYER 1 REACHED ${targetScore} POINTS — SESSION COMPLETE`
                : score.p2 >= targetScore
                ? `PLAYER 2 REACHED ${targetScore} POINTS — SESSION COMPLETE`
                : `${maxStages}/${maxStages} STAGES COMPLETED — SESSION COMPLETE`}
            </div>
          ) : autoAdvanceSeconds !== null ? (
            <div className="flex flex-col items-center gap-2 mt-0.5">
              <div className="text-[11px] font-mono tracking-widest text-purple-200 uppercase">
                MOVING TO STAGE {Math.min(roundNumber + 1, maxStages)}/{maxStages} IN {Math.max(1, autoAdvanceSeconds)}s...
              </div>
              <button
                onClick={() => {
                  audio.playUiClick();
                  onNextRound();
                }}
                onMouseEnter={() => audio.playUiHover()}
                className="alive-btn px-5 py-2 rounded-xl bg-white hover:bg-purple-100 text-black font-semibold text-xs tracking-wider transition shadow-lg cursor-pointer"
              >
                NEXT STAGE NOW [A / Y]
              </button>
            </div>
          ) : null}
        </div>
      )}

      {/* --- BOTTOM CENTERED FLOATING DOCK WITH 6-STAGE SESSION PROGRESS --- */}
      <div className="flex flex-col items-center gap-1.5 font-mono">
        <div className="glass-panel rounded-full px-3 py-1 flex items-center gap-1.5 border border-white/10">
          {Array.from({ length: maxStages }, (_, idx) => {
            const pastResult = roundHistory[idx];
            const isCurrent = idx === roundHistory.length && !isMatchOver;
            return (
              <span
                key={idx}
                className={`rounded-full transition-all ${
                  pastResult === "p1"
                    ? "w-2 h-2 bg-white shadow-[0_0_8px_rgba(255,255,255,0.85)]"
                    : pastResult === "p2"
                    ? "w-2 h-2 bg-purple-400 shadow-[0_0_8px_rgba(192,132,252,0.95)]"
                    : pastResult === "draw" || pastResult === "failed"
                    ? "w-2 h-2 bg-zinc-500"
                    : isCurrent
                    ? "w-2.5 h-2.5 border border-purple-300 bg-purple-400/40 shadow-[0_0_8px_rgba(192,132,252,0.95)] animate-pulse"
                    : "w-1.5 h-1.5 bg-white/20"
                }`}
                title={`Stage ${idx + 1} of ${maxStages}`}
              />
            );
          })}
          <span className="text-[9px] text-zinc-400 ml-1.5 tabular-nums">
            STAGE {Math.min(roundNumber, maxStages)}/{maxStages}
          </span>
        </div>
        <div className="pointer-events-auto glass-panel rounded-2xl p-1 flex items-center gap-1 border-white/10 shadow-[0_8px_32px_rgba(0,0,0,0.75)]">
          {onOpenBriefing && (
            <button
              onClick={() => {
                audio.playUiClick();
                onOpenBriefing();
              }}
              onMouseEnter={() => audio.playUiHover()}
              className="alive-btn rounded-xl px-3 py-1.5 text-zinc-300 hover:text-white hover:bg-purple-500/15 transition text-[11px] flex items-center gap-1.5 cursor-pointer"
              title="Pre-duel recon & rules [BACK]"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-purple-300" />
              <span>RECON [BACK]</span>
            </button>
          )}

          <button
            onClick={() => {
              audio.playUiClick();
              onOpenControlsSetup();
            }}
            onMouseEnter={() => audio.playUiHover()}
            className="alive-btn rounded-xl px-3 py-1.5 text-zinc-300 hover:text-white hover:bg-purple-500/15 transition text-[11px] flex items-center gap-1.5 cursor-pointer"
            title="Controller assignment & tuning [START]"
          >
            <Sliders className="w-3.5 h-3.5 text-purple-300" />
            <span>CONTROLS [START]</span>
          </button>

          <button
            onClick={() => {
              audio.playUiClick();
              onRerollSeed();
            }}
            onMouseEnter={() => audio.playUiHover()}
            className="alive-btn rounded-xl px-3 py-1.5 text-zinc-300 hover:text-white hover:bg-purple-500/15 transition text-[11px] flex items-center gap-1.5 cursor-pointer"
            title="Play a random procedural arena"
          >
            <Dices className="w-3.5 h-3.5 text-purple-300" />
            <span>RANDOM</span>
          </button>

          <button
            onClick={() => {
              audio.playUiClick();
              onNextRound();
            }}
            onMouseEnter={() => audio.playUiHover()}
            className="alive-btn rounded-xl px-3 py-1.5 bg-purple-500/20 border border-purple-400/30 text-white hover:bg-purple-500/35 transition text-[11px] flex items-center gap-1.5 cursor-pointer"
            title="Relaunch comet in-flight [Y] / Advance stage when done"
          >
            <RotateCcw className="w-3.5 h-3.5 text-purple-200" />
            <span>RELAUNCH [Y]</span>
          </button>
        </div>
      </div>
    </div>
  );
};
