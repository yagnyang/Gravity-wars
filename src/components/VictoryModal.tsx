"use client";

import React from "react";
import { Star, RotateCcw, ArrowRight, Menu, Trophy, Flame, Clock } from "lucide-react";
import { LevelDefinition } from "../game/core/types";
import { audio } from "../game/core/audio";

interface VictoryModalProps {
  level: LevelDefinition;
  flightTime: number;
  remainingFuel: number;
  onNextLevel: () => void;
  onReplay: () => void;
  onOpenLevelSelect: () => void;
  hasNextLevel: boolean;
}

export const VictoryModal: React.FC<VictoryModalProps> = ({
  level,
  flightTime,
  remainingFuel,
  onNextLevel,
  onReplay,
  onOpenLevelSelect,
  hasNextLevel,
}) => {
  const fuelPct = (remainingFuel / level.initialFuel) * 100;
  const starsEarned = fuelPct >= 50 ? 3 : fuelPct >= 20 ? 2 : 1;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-2xl animate-in fade-in duration-200 select-none font-sans text-zinc-100">
      <div className="relative w-full max-w-md bg-zinc-950 border border-white/10 rounded-3xl shadow-[0_0_80px_rgba(0,0,0,0.95)] p-6 text-center overflow-hidden">
        
        {/* Glow backdrop */}
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-48 h-48 bg-white/[0.04] rounded-full blur-3xl pointer-events-none" />

        <div className="inline-flex p-3 rounded-2xl bg-white/[0.04] border border-white/10 text-white mb-3 shadow-inner">
          <Trophy className="w-7 h-7 text-white" />
        </div>

        <h2 className="text-lg font-semibold text-white tracking-wider uppercase">
          ORBIT ACHIEVED
        </h2>
        <p className="text-xs text-zinc-400 mt-0.5">
          {level.name} completed
        </p>

        {/* Stars */}
        <div className="flex items-center justify-center gap-3 my-5">
          {[1, 2, 3].map((starIdx) => {
            const isEarned = starIdx <= starsEarned;
            return (
              <Star
                key={starIdx}
                className={`w-8 h-8 transition-all duration-300 ${
                  isEarned
                    ? "text-white fill-white filter drop-shadow-[0_0_12px_rgba(255,255,255,0.6)] scale-110"
                    : "text-zinc-800"
                }`}
              />
            );
          })}
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-2 gap-3 mb-6 font-mono text-xs">
          <div className="p-3 rounded-2xl bg-white/[0.02] border border-white/[0.06] flex items-center gap-3">
            <Clock className="w-4 h-4 text-white" />
            <div className="text-left">
              <div className="text-[10px] text-zinc-400">FLIGHT TIME</div>
              <div className="font-semibold text-zinc-100">{flightTime.toFixed(1)}s</div>
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-white/[0.02] border border-white/[0.06] flex items-center gap-3">
            <Flame className="w-4 h-4 text-white" />
            <div className="text-left">
              <div className="text-[10px] text-zinc-400">REMAINING FUEL</div>
              <div className="font-semibold text-zinc-100">{Math.round(remainingFuel)}</div>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => {
              audio.playUiClick();
              onOpenLevelSelect();
            }}
            onMouseEnter={() => audio.playUiHover()}
            title="Episode Missions"
            className="alive-btn p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/10 text-zinc-300 transition cursor-pointer"
          >
            <Menu className="w-4 h-4" />
          </button>
          
          <button
            onClick={() => {
              audio.playUiClick();
              onReplay();
            }}
            onMouseEnter={() => audio.playUiHover()}
            className="alive-btn flex-1 py-3 px-4 rounded-xl border border-white/10 hover:bg-white/[0.06] text-zinc-200 text-xs font-semibold tracking-wider transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>REPLAY</span>
          </button>

          {hasNextLevel && (
            <button
              onClick={() => {
                audio.playUiClick();
                onNextLevel();
              }}
              onMouseEnter={() => audio.playUiHover()}
              className="alive-btn flex-1 py-3 px-4 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-semibold tracking-wider transition flex items-center justify-center gap-2 shadow-lg cursor-pointer"
            >
              <span>NEXT</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
