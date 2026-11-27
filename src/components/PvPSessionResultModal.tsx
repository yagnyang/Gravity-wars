"use client";

import React, { useEffect } from "react";
import { Trophy, RotateCcw, ArrowRight, Sliders, QrCode } from "lucide-react";
import { PvPScore, RoundWinner } from "./PvPCanvas";
import { audio } from "../game/core/audio";

interface PvPSessionResultModalProps {
  isOpen: boolean;
  score: PvPScore;
  targetScore: number;
  maxStages?: number;
  roundHistory: RoundWinner[];
  singleControllerMode?: boolean;
  p1GamepadIndex?: number;
  p2GamepadIndex?: number | null;
  onPlayAgain: () => void;
  onNextSession: () => void;
  onBackToSetup: () => void;
}

function StarcQRCard() {
  return (
    <div className="flex flex-col items-center justify-center gap-3 p-5 rounded-2xl bg-white/[0.03] border border-white/[0.08] flex-1">
      <div className="flex items-center gap-2 text-white">
        <QrCode className="w-4 h-4 text-purple-300" />
        <p className="text-xs font-semibold tracking-wide">Enjoyed the match?</p>
      </div>
      <div className="p-2 rounded-2xl bg-white shadow-lg">
        <img
          src="/assets/starc-qr.png"
          alt="STARC QR Code"
          className="w-40 h-40 object-contain block"
        />
      </div>
      <p className="text-[10px] text-zinc-400 text-center leading-relaxed">
        Scan to follow us for new levels<br />& upcoming events
      </p>
    </div>
  );
}

export const PvPSessionResultModal: React.FC<PvPSessionResultModalProps> = ({
  isOpen,
  score,
  targetScore,
  maxStages = 6,
  roundHistory,
  p1GamepadIndex = 0,
  p2GamepadIndex = null,
  onPlayAgain,
  onNextSession,
  onBackToSetup,
}) => {
  // Pure controller navigation on Match Result screen: [A] Play Again, [Y] Next Session, [B] Setup
  useEffect(() => {
    if (!isOpen) return;

    let animId: number;
    let prevA = true;
    let prevY = true;
    let prevB = true;

    const poll = () => {
      if (typeof navigator !== "undefined" && navigator.getGamepads) {
        const gps = navigator.getGamepads();
        const pads: Gamepad[] = [];
        if (p1GamepadIndex >= 0 && gps[p1GamepadIndex]?.connected) pads.push(gps[p1GamepadIndex]!);
        if (p2GamepadIndex !== null && p2GamepadIndex >= 0 && gps[p2GamepadIndex]?.connected) {
          pads.push(gps[p2GamepadIndex]!);
        }
        if (pads.length === 0) {
          for (let i = 0; i < gps.length; i++) {
            if (gps[i]?.connected) pads.push(gps[i]!);
          }
        }

        const aPressed = pads.some((g) => !!g.buttons[0]?.pressed);
        const yPressed = pads.some((g) => !!g.buttons[3]?.pressed);
        const bPressed = pads.some((g) => !!g.buttons[1]?.pressed);

        if (aPressed && !prevA) {
          audio.playUiClick();
          onPlayAgain();
          return;
        }
        if (yPressed && !prevY) {
          audio.playUiClick();
          onNextSession();
          return;
        }
        if (bPressed && !prevB) {
          audio.playUiClick();
          onBackToSetup();
          return;
        }

        prevA = aPressed;
        prevY = yPressed;
        prevB = bPressed;
      }
      animId = requestAnimationFrame(poll);
    };

    animId = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(animId);
  }, [isOpen, p1GamepadIndex, p2GamepadIndex, onPlayAgain, onNextSession, onBackToSetup]);

  if (!isOpen) return null;

  const matchWinner =
    score.p1 > score.p2
      ? "PLAYER 1"
      : score.p2 > score.p1
      ? "PLAYER 2"
      : null;

  const isDraw = !matchWinner;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/95 backdrop-blur-2xl animate-in fade-in duration-300 select-none font-sans text-zinc-100">
      <div className="relative w-full max-w-2xl bg-zinc-950 border border-white/10 rounded-3xl shadow-[0_0_80px_rgba(0,0,0,0.95)] overflow-hidden">
        {/* Ambient glow */}
        <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-64 h-64 bg-purple-500/[0.06] rounded-full blur-3xl pointer-events-none" />

        {/* Header */}
        <div className="px-8 pt-8 pb-5 text-center border-b border-white/[0.06]">
          <div className="inline-flex p-3 rounded-2xl bg-white/[0.04] border border-white/10 mb-3">
            <Trophy className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-2xl font-bold tracking-[0.15em] text-white uppercase">
            {isDraw ? "MATCH DRAWN" : `${matchWinner} WINS`}
          </h1>
          <p className="text-xs text-zinc-400 mt-1 font-mono">
            {score.p1} – {score.p2} · {roundHistory.length}/{maxStages} stages played
          </p>
        </div>

        {/* Body: two columns */}
        <div className="p-8 grid grid-cols-1 sm:grid-cols-2 gap-6">
          {/* Left: round history + actions */}
          <div className="flex flex-col gap-5">
            {/* Round pills */}
            <div>
              <p className="text-[9px] text-zinc-500 uppercase tracking-widest mb-2 font-mono">Round History</p>
              <div className="flex gap-2 flex-wrap">
                {roundHistory.map((r, i) => (
                  <div
                    key={i}
                    className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                      r === "p1"
                        ? "bg-white text-zinc-900 shadow-[0_0_12px_rgba(255,255,255,0.4)]"
                        : r === "p2"
                        ? "bg-purple-500 text-white shadow-[0_0_12px_rgba(168,85,247,0.5)]"
                        : r === "draw"
                        ? "bg-zinc-700 text-zinc-300 border border-zinc-600"
                        : "bg-zinc-900 text-zinc-600 border border-zinc-800"
                    }`}
                    title={
                      r === "p1"
                        ? `Round ${i + 1}: P1 wins`
                        : r === "p2"
                        ? `Round ${i + 1}: P2 wins`
                        : r === "draw"
                        ? `Round ${i + 1}: Draw`
                        : `Round ${i + 1}: No winner`
                    }
                  >
                    {i + 1}
                  </div>
                ))}
              </div>
            </div>

            {/* Score breakdown */}
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.06] text-center">
                <div className="text-[9px] text-zinc-500 uppercase tracking-widest font-mono mb-1">P1</div>
                <div
                  className={`text-2xl font-bold font-mono ${
                    score.p1 >= targetScore ? "text-white" : "text-zinc-400"
                  }`}
                >
                  {score.p1}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-purple-500/[0.06] border border-purple-400/[0.12] text-center">
                <div className="text-[9px] text-purple-400 uppercase tracking-widest font-mono mb-1">P2</div>
                <div
                  className={`text-2xl font-bold font-mono ${
                    score.p2 >= targetScore ? "text-purple-200" : "text-zinc-500"
                  }`}
                >
                  {score.p2}
                </div>
              </div>
            </div>

            {/* Action buttons (Controller-Driven) */}
            <div className="flex flex-col gap-2.5">
              <button
                onClick={() => {
                  audio.playUiClick();
                  onPlayAgain();
                }}
                onMouseEnter={() => audio.playUiHover()}
                className="alive-btn w-full py-3 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-semibold tracking-wider transition flex items-center justify-center gap-2 cursor-pointer shadow-lg"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                PLAY AGAIN [A]
              </button>
              <button
                onClick={() => {
                  audio.playUiClick();
                  onNextSession();
                }}
                onMouseEnter={() => audio.playUiHover()}
                className="alive-btn w-full py-3 rounded-xl border border-white/10 hover:bg-white/[0.06] text-zinc-200 text-xs font-semibold tracking-wider transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                NEXT SESSION [Y]
              </button>
              <button
                onClick={() => {
                  audio.playUiClick();
                  onBackToSetup();
                }}
                onMouseEnter={() => audio.playUiHover()}
                className="alive-btn w-full py-2.5 rounded-xl text-zinc-500 hover:text-zinc-300 text-xs tracking-wider transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sliders className="w-3 h-3" />
                BACK TO SETUP [B]
              </button>
            </div>
          </div>

          {/* Right: STARC QR */}
          <StarcQRCard />
        </div>
      </div>
    </div>
  );
};
