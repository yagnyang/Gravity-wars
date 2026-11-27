"use client";

import React, { useEffect, useState } from "react";
import { X, Sparkles, Gamepad2, Compass, ShieldAlert, Zap, Monitor } from "lucide-react";
import { audio } from "../game/core/audio";

interface TutorialModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const TABS: Array<"gameplay" | "controls" | "mechanics"> = ["gameplay", "controls", "mechanics"];

export const TutorialModal: React.FC<TutorialModalProps> = ({ isOpen, onClose }) => {
  const [activeTab, setActiveTab] = useState<"gameplay" | "controls" | "mechanics">("gameplay");

  // Pure controller navigation for Manual: [LB/RB] or D-Pad Left/Right switch tabs, [B]/[A]/[START] closes
  useEffect(() => {
    if (!isOpen) return;

    let animId: number;
    let prevLeft = true;
    let prevRight = true;
    let prevClose = true;

    const poll = () => {
      if (typeof navigator !== "undefined" && navigator.getGamepads) {
        const gps = navigator.getGamepads();
        const pads: Gamepad[] = [];
        for (let i = 0; i < gps.length; i++) {
          if (gps[i]?.connected) pads.push(gps[i]!);
        }

        const leftPressed = pads.some((g) => !!(g.buttons[4]?.pressed || g.buttons[14]?.pressed));
        const rightPressed = pads.some((g) => !!(g.buttons[5]?.pressed || g.buttons[15]?.pressed));
        const closePressed = pads.some(
          (g) => !!(g.buttons[1]?.pressed || g.buttons[0]?.pressed || g.buttons[9]?.pressed)
        );

        if (leftPressed && !prevLeft) {
          audio.playUiClick();
          setActiveTab((curr) => TABS[(TABS.indexOf(curr) + TABS.length - 1) % TABS.length]);
        } else if (rightPressed && !prevRight) {
          audio.playUiClick();
          setActiveTab((curr) => TABS[(TABS.indexOf(curr) + 1) % TABS.length]);
        } else if (closePressed && !prevClose) {
          audio.playUiClick();
          onClose();
          return;
        }

        prevLeft = leftPressed;
        prevRight = rightPressed;
        prevClose = closePressed;
      }
      animId = requestAnimationFrame(poll);
    };

    animId = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(animId);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/95 backdrop-blur-2xl animate-in fade-in duration-150 select-none font-sans text-zinc-100">
      <div className="relative w-full max-w-2xl bg-[#06030b] border border-purple-500/25 rounded-2xl shadow-[0_0_80px_rgba(0,0,0,0.95),0_0_40px_rgba(147,51,234,0.12)] flex flex-col overflow-hidden text-zinc-100">
        {/* Top Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08] bg-purple-950/15">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-purple-500/15 border border-purple-400/35 flex items-center justify-center text-purple-200">
              <Sparkles className="w-3.5 h-3.5 text-purple-300" />
            </div>
            <div>
              <h2 className="text-xs sm:text-sm font-semibold text-white tracking-wider uppercase">
                COSMIC DUEL — FIELD MANUAL
              </h2>
              <p className="text-[10px] text-zinc-400">
                Relativistic orbital mechanics, controller isolation & flight systems
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              audio.playUiClick();
              onClose();
            }}
            onMouseEnter={() => audio.playUiHover()}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-purple-500/15 transition cursor-pointer"
          >
            <X className="w-4 h-4 text-white" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-white/[0.08] bg-black/60 text-xs">
          <button
            onClick={() => {
              audio.playUiClick();
              setActiveTab("gameplay");
            }}
            onMouseEnter={() => audio.playUiHover()}
            className={`flex-1 py-3 text-center transition font-medium tracking-wide flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === "gameplay"
                ? "text-white border-b-2 border-purple-400 bg-purple-500/10"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Compass className="w-3.5 h-3.5 text-purple-300" />
            <span>OBJECTIVE</span>
          </button>
          <button
            onClick={() => {
              audio.playUiClick();
              setActiveTab("controls");
            }}
            onMouseEnter={() => audio.playUiHover()}
            className={`flex-1 py-3 text-center transition font-medium tracking-wide flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === "controls"
                ? "text-white border-b-2 border-purple-400 bg-purple-500/10"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Gamepad2 className="w-3.5 h-3.5 text-purple-300" />
            <span>CONTROLLER LAYOUT</span>
          </button>
          <button
            onClick={() => {
              audio.playUiClick();
              setActiveTab("mechanics");
            }}
            onMouseEnter={() => audio.playUiHover()}
            className={`flex-1 py-3 text-center transition font-medium tracking-wide flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === "mechanics"
                ? "text-white border-b-2 border-purple-400 bg-purple-500/10"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5 text-purple-300" />
            <span>ORBITAL PHYSICS</span>
          </button>
        </div>

        {/* Tab Content */}
        <div className="p-6 space-y-4 max-h-[60vh] overflow-y-auto text-xs sm:text-sm">
          {activeTab === "gameplay" && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.08]">
                <div className="text-white font-medium text-xs mb-1">
                  Pure Controller Cosmic Arena
                </div>
                <p className="text-zinc-400 text-xs leading-relaxed">
                  Both pilots navigate symmetrical gravitational sectors rendered against authentic
                  astronomical starfields from the HYG catalog. The game is played strictly via
                  physical gamepads.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-black border border-white/[0.06]">
                  <div className="text-white font-semibold text-xs mb-1 flex items-center gap-1.5">
                    <Monitor className="w-3.5 h-3.5 text-white" />
                    <span>Sector Assignment</span>
                  </div>
                  <p className="text-zinc-400 text-xs leading-normal">
                    Interact with your controller (move joystick or tap any button) to claim the
                    Left or Right screen sector. 1-Controller solo practice is supported seamlessly!
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-black border border-white/[0.06]">
                  <div className="text-white font-semibold text-xs mb-1 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-white" />
                    <span>Scoring & Victory</span>
                  </div>
                  <p className="text-zinc-400 text-xs leading-normal">
                    Each stage has a strict <span className="text-white font-semibold">1-minute</span>{" "}
                    clock (crashes auto-relaunch). First pilot through all markers locks the
                    opponent&apos;s comet and scores{" "}
                    <span className="text-white font-semibold">+1 point</span>. First to{" "}
                    <span className="text-white font-semibold">3 points</span> (or leader after{" "}
                    <span className="text-white font-semibold">6 stages</span> max) wins the session.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === "controls" && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-black border border-white/10">
                <div className="text-white font-semibold text-xs mb-1 flex items-center gap-2">
                  <Gamepad2 className="w-4 h-4 text-white" />
                  <span>Precision Analog Input Architecture</span>
                </div>
                <p className="text-zinc-300 text-xs leading-relaxed">
                  Gamepads feature calibrated zero-jitter deadzones, polynomial power curves, and
                  angular low-pass smoothing for ultra-smooth trajectory control.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-black border border-white/[0.06]">
                  <div className="text-white font-semibold text-xs mb-2 flex items-center gap-1.5">
                    <Gamepad2 className="w-3.5 h-3.5 text-white" />
                    <span>Launch Zone & Aim Controls</span>
                  </div>
                  <ul className="text-zinc-400 text-xs space-y-1.5 font-mono">
                    <li>
                      • <span className="text-zinc-200">D-Pad:</span> Position in Bottom-Left Zone
                    </li>
                    <li>
                      • <span className="text-zinc-200">Button [A]:</span> Confirm & Lock Coordinates
                    </li>
                    <li>
                      • <span className="text-zinc-200">Right Stick:</span> 360° Launch Direction
                    </li>
                    <li>
                      • <span className="text-zinc-200">Left Stick:</span> ◀ -Speed | +Speed ▶ Launch Speed
                    </li>
                    <li>
                      • <span className="text-zinc-200">Hold [LB]:</span> Sniper Precision Aim
                    </li>
                    <li>
                      • <span className="text-zinc-200">[RT] / [A]:</span> Fire Launch
                    </li>
                  </ul>
                </div>

                <div className="p-3.5 rounded-xl bg-black border border-white/[0.06]">
                  <div className="text-white font-semibold text-xs mb-2 flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-white" />
                    <span>In-Flight Maneuver & Speed Control</span>
                  </div>
                  <ul className="text-zinc-400 text-xs space-y-1.5 font-mono">
                    <li>
                      • <span className="text-zinc-200">Right Stick:</span> 360° Orbital Maneuver & Steering
                    </li>
                    <li>
                      • <span className="text-purple-200">[LT] + Right Stick Up:</span> Increase Speed (Analog Boost)
                    </li>
                    <li>
                      • <span className="text-purple-200">[LT] + Right Stick Down:</span> Decrease Speed (Analog Brake)
                    </li>
                    <li>
                      • <span className="text-zinc-200">[Y] / [Triangle]:</span> Relaunch Own Comet (Keeps 1:00 Clock)
                    </li>
                    <li>
                      • <span className="text-zinc-200">[Start] / [Options]:</span> Controller Menu
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          )}

          {activeTab === "mechanics" && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-black border border-purple-500/35">
                <div className="text-purple-300 font-semibold text-xs mb-1">
                  Kerr Black Holes & Penrose Ergosphere Slingshot
                </div>
                <p className="text-zinc-400 text-xs leading-relaxed">
                  Spinning <strong className="text-white">Kerr Black Holes</strong> drag spacetime around
                  their event horizon. Skimming prograde along the rotating ergosphere mist triggers a{" "}
                  <strong className="text-purple-200">Penrose Slingshot</strong> (+14% velocity surge &{" "}
                  <strong className="text-white">+20 Fuel</strong>). Touching an unlinked event horizon
                  consumes your comet.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-black border border-white/15">
                <div className="text-white font-semibold text-xs mb-1">
                  Black Hole ↔ White Hole Wormholes & Combinatorial Arenas
                </div>
                <p className="text-zinc-400 text-xs leading-relaxed">
                  Every arena combines 2–3 distinct celestial phenomena across a fresh spatial topology.
                  Entering a linked Black Hole warps your comet out of its paired White Hole with a speed
                  surge and <strong className="text-purple-200">+12 quantum fuel</strong>.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-black border border-purple-500/25">
                <div className="text-purple-200 font-semibold text-xs mb-1">
                  Pulsars, Cryo-Vortex Ice Giants & Solar-Wind Red Giants
                </div>
                <p className="text-zinc-400 text-xs leading-relaxed">
                  <strong className="text-white">Pulsars</strong> sweep twin relativistic plasma plumes
                  that push comets outward. <strong className="text-white">Ice Giants</strong> spin
                  swirling frost-mist slipstreams (CW/CCW). <strong className="text-white">Red Giants</strong>{" "}
                  radiate outward coronal wind pressure forming a surfable equilibrium shell.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-black border border-white/10">
                <div className="text-white font-semibold text-xs mb-1">
                  Fuel Nebula Pockets (+50 Fuel) & Sector Bounds (3.0s)
                </div>
                <p className="text-zinc-400 text-xs leading-relaxed">
                  Fly through luminous purple-white Fuel Pockets anytime to replenish{" "}
                  <strong className="text-purple-200">+50 fuel</strong>. Drifting past the perimeter lights
                  up a thin neon boundary warning with a 3.0s recovery timer — return inside before 0.0s!
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-white/[0.08] bg-black/50 flex items-center justify-between gap-3">
          <span className="text-[10px] font-mono text-zinc-400">
            [LB / RB] OR D-PAD ◀▶ SWITCH TABS
          </span>
          <button
            onClick={() => {
              audio.playUiClick();
              onClose();
            }}
            onMouseEnter={() => audio.playUiHover()}
            className="alive-btn px-5 py-2 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-xs tracking-wider transition cursor-pointer"
          >
            DISMISS MANUAL [B]
          </button>
        </div>
      </div>
    </div>
  );
};
