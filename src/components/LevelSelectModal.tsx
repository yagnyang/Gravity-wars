"use client";

import React, { useState } from "react";
import { LevelDefinition } from "../game/core/types";
import { X, Play, Sparkles, Orbit, Compass, Zap } from "lucide-react";
import { audio } from "../game/core/audio";

interface LevelSelectModalProps {
  levels: LevelDefinition[];
  currentLevelId: string;
  onSelectLevel: (level: LevelDefinition) => void;
  onClose: () => void;
}

export const LevelSelectModal: React.FC<LevelSelectModalProps> = ({
  levels,
  currentLevelId,
  onSelectLevel,
  onClose,
}) => {
  const [activeEpisode, setActiveEpisode] = useState<number>(1);

  const episodes = [
    { id: 1, title: "Solar Systems", icon: Orbit, subtitle: "Multi-Sun Orbits" },
    { id: 2, title: "Anomalies", icon: Zap, subtitle: "Negative Suns & Boosters" },
    { id: 3, title: "Moving Planetoids", icon: Compass, subtitle: "Dynamic Time-Window Orbits" },
  ];

  const filteredLevels = levels.filter((l) => l.episode === activeEpisode);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-2xl select-none font-sans text-zinc-100">
      <div className="relative w-full max-w-2xl bg-zinc-950 border border-white/10 rounded-3xl shadow-[0_0_80px_rgba(0,0,0,0.95)] overflow-hidden flex flex-col max-h-[85vh]">
        
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between bg-white/[0.02]">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-center text-white">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            <div>
              <h2 className="text-xs sm:text-sm font-semibold text-white tracking-wider uppercase">
                CAMPAIGN MISSION SELECTOR
              </h2>
              <p className="text-[11px] text-zinc-400">Choose orbital gravity mission parameters</p>
            </div>
          </div>
          <button
            onClick={() => {
              audio.playUiClick();
              onClose();
            }}
            onMouseEnter={() => audio.playUiHover()}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] transition cursor-pointer"
          >
            <X className="w-4 h-4 text-zinc-400" />
          </button>
        </div>

        {/* Episode Tabs */}
        <div className="grid grid-cols-3 border-b border-white/[0.08] bg-black/40">
          {episodes.map((ep) => {
            const Icon = ep.icon;
            const isActive = activeEpisode === ep.id;
            return (
              <button
                key={ep.id}
                onClick={() => {
                  audio.playUiClick();
                  setActiveEpisode(ep.id);
                }}
                onMouseEnter={() => audio.playUiHover()}
                className={`py-3 px-3 text-left transition flex flex-col gap-0.5 border-b-2 cursor-pointer ${
                  isActive
                    ? "border-white bg-white/[0.06] text-white"
                    : "border-transparent text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-medium">
                  <Icon className={`w-3.5 h-3.5 ${isActive ? "text-white" : "text-zinc-500"}`} />
                  Episode {ep.id}
                </div>
                <div className="text-[10px] text-zinc-400 truncate">{ep.title}</div>
              </button>
            );
          })}
        </div>

        {/* Level List */}
        <div className="p-6 overflow-y-auto space-y-2.5 max-h-[55vh]">
          {filteredLevels.map((lvl) => {
            const isCurrent = lvl.id === currentLevelId;
            return (
              <button
                key={lvl.id}
                onClick={() => {
                  audio.playUiClick();
                  onSelectLevel(lvl);
                }}
                onMouseEnter={() => audio.playUiHover()}
                className={`alive-btn w-full p-4 rounded-2xl border text-left flex items-center justify-between transition-all duration-200 cursor-pointer ${
                  isCurrent
                    ? "bg-white/10 border-white/20 text-white shadow-sm"
                    : "bg-white/[0.02] border-white/[0.06] hover:bg-white/[0.05] text-zinc-300"
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center font-mono text-xs font-semibold ${
                      isCurrent
                        ? "bg-white text-black shadow-[0_0_12px_rgba(255,255,255,0.4)]"
                        : "bg-white/[0.04] border border-white/10 text-zinc-400"
                    }`}
                  >
                    {lvl.levelNumber}
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-white tracking-wide">
                      {lvl.name}
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-0.5 max-w-sm truncate">
                      {lvl.subtitle}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div className="text-[10px] font-mono text-zinc-400 hidden sm:block">
                    {lvl.celestialBodies.length} BODIES
                  </div>
                  <div
                    className={`p-2 rounded-xl transition ${
                      isCurrent
                        ? "bg-white/20 text-white"
                        : "bg-white/[0.04] text-zinc-400 group-hover:text-white"
                    }`}
                  >
                    <Play className="w-3.5 h-3.5" />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
