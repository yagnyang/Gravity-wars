"use client";

import React from "react";
import { LevelDefinition } from "../game/core/types";
import {
  RotateCcw,
  Menu,
  Flame,
  Gauge,
  Sliders,
  Sparkles,
} from "lucide-react";
import { audio } from "../game/core/audio";

interface HUDProps {
  level: LevelDefinition;
  fuel: number;
  maxFuel: number;
  velocity: number;
  onRestart: () => void;
  onOpenLevelSelect: () => void;
  onTogglePause: () => void;
  isPaused: boolean;
}

export const HUD: React.FC<HUDProps> = ({
  level,
  fuel,
  maxFuel,
  velocity,
  onRestart,
  onOpenLevelSelect,
  onTogglePause,
  isPaused,
}) => {
  const fuelPct = Math.max(0, Math.min(100, (fuel / maxFuel) * 100));
  const isFuelLow = fuelPct < 25;

  return (
    <div className="absolute inset-0 pointer-events-none flex flex-col justify-between p-4 sm:p-6 select-none font-sans text-zinc-100 z-30">
      
      {/* Top Header Bar */}
      <div className="flex items-center justify-between gap-4">
        
        {/* Mission Info */}
        <div className="glass-panel rounded-2xl px-4 py-2.5 shadow-xl flex items-center gap-3 pointer-events-auto">
          <div className="w-8 h-8 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-center text-white font-mono font-semibold text-xs">
            E{level.episode}
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-zinc-400 font-medium flex items-center gap-1.5">
              <span>Level {level.levelNumber}</span>
              <span className="text-zinc-600">•</span>
              <span className="text-white font-semibold">{level.name}</span>
            </div>
            <div className="text-[11px] text-zinc-400 hidden sm:block max-w-sm truncate">
              {level.subtitle}
            </div>
          </div>
        </div>

        {/* Telemetry (Fuel & Velocity) */}
        <div className="flex items-center gap-3">
          
          {/* Fuel Bar */}
          <div className="glass-panel rounded-2xl px-4 py-2 shadow-xl flex items-center gap-2.5 min-w-[140px] sm:min-w-[160px] pointer-events-auto">
            <Flame
              className={`w-3.5 h-3.5 ${
                isFuelLow ? "text-zinc-400 animate-pulse" : "text-white"
              }`}
            />
            <div className="flex-1 font-mono">
              <div className="flex justify-between text-[10px] text-zinc-400 mb-1 tabular-nums">
                <span>FUEL</span>
                <span className="font-semibold text-zinc-200">{Math.round(fuel)}</span>
              </div>
              <div className="w-full h-1 bg-white/[0.08] rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-150 rounded-full ${
                    isFuelLow
                      ? "bg-zinc-400 shadow-[0_0_8px_rgba(255,255,255,0.4)]"
                      : "bg-white shadow-[0_0_8px_rgba(255,255,255,0.6)]"
                  }`}
                  style={{ width: `${fuelPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Velocity */}
          <div className="glass-panel rounded-2xl px-4 py-2 shadow-xl flex items-center gap-2.5 pointer-events-auto font-mono">
            <Gauge className="w-3.5 h-3.5 text-white" />
            <div>
              <div className="text-[9px] text-zinc-400 uppercase tracking-wider">
                VELOCITY
              </div>
              <div className="text-xs font-semibold text-zinc-100 tabular-nums">
                {velocity} <span className="text-[9px] text-zinc-400 font-normal">KM/S</span>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 pointer-events-auto">
            <button
              onClick={() => {
                audio.playUiClick();
                onRestart();
              }}
              onMouseEnter={() => audio.playUiHover()}
              title="Restart Level [Y]"
              className="alive-btn p-2.5 rounded-xl glass-panel text-zinc-300 hover:text-white transition cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              onClick={() => {
                audio.playUiClick();
                onOpenLevelSelect();
              }}
              onMouseEnter={() => audio.playUiHover()}
              title="Mission Catalog [START]"
              className="alive-btn p-2.5 rounded-xl glass-panel text-zinc-300 hover:text-white transition cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Controls Legend (Pure Controller) */}
      <div className="flex items-end justify-between gap-4">
        <div className="glass-panel-subtle rounded-xl px-4 py-2 text-xs text-zinc-400 shadow-lg flex flex-wrap items-center gap-3 sm:gap-4 pointer-events-auto font-mono text-[11px]">
          <div className="flex items-center gap-2">
            <span className="px-1.5 py-0.5 rounded bg-white/[0.08] border border-white/10 text-white font-semibold">
              L-STICK / [RT]
            </span>
            <span className="text-zinc-300">Aim &amp; Launch</span>
          </div>

          <div className="hidden sm:block w-px h-3 bg-white/10" />

          <div className="flex items-center gap-1.5">
            <span className="px-1.5 py-0.5 rounded bg-white/[0.04] text-zinc-300">R-Stick ▲</span>
            <span className="text-zinc-400">Boost</span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="px-1.5 py-0.5 rounded bg-white/[0.04] text-zinc-300">R-Stick ▼</span>
            <span className="text-zinc-400">Brake</span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="px-1.5 py-0.5 rounded bg-white/[0.04] text-zinc-300">R-Stick ◀▶</span>
            <span className="text-zinc-400">Steer</span>
          </div>
        </div>

        <div className="text-[11px] text-zinc-400 glass-panel-subtle px-3.5 py-1.5 rounded-xl border border-white/[0.06] hidden sm:block font-mono">
          Controller-Only Mode • [A / RT] Launch • [Y] Restart
        </div>
      </div>
    </div>
  );
};
