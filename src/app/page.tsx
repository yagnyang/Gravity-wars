"use client";

import React, { useState, useCallback, useEffect, useRef } from "react";
import { Gamepad2 } from "lucide-react";
import { PvPCanvas, PvPScore, RoundWinner, PlayerTelemetryData } from "@/components/PvPCanvas";
import { PvPHUD } from "@/components/PvPHUD";
import { ControlsSetupModal } from "@/components/ControlsSetupModal";
import { PreDuelBriefingModal } from "@/components/PreDuelBriefingModal";
import { PvPSessionResultModal } from "@/components/PvPSessionResultModal";
import { TutorialModal } from "@/components/TutorialModal";
import { generateRandomPvPArena, PvPArena } from "@/game/pvp/arenaGenerator";
import { PVP_ARENAS, TOTAL_ARENAS } from "@/game/pvp/pvpArenaCatalogue";
import { PvPInputManager } from "@/game/input/pvpInputManager";

const ROUND_TIMER_SECONDS = 60; // Strict 1 minute per stage
const MAX_STAGES_PER_SESSION = 6; // Worst-case cap: 6 stages (6 minutes max per session)
const TARGET_SCORE = 3; // First to 3 points wins the session early
const AUTO_ADVANCE_SECONDS = 3;

const INITIAL_TELEMETRY: PlayerTelemetryData = {
  fuel: 100,
  velocity: 0,
  status: "READY",
  checkpointsCompleted: 0,
  totalCheckpoints: 3,
  activeCheckpointName: "GATE ALPHA",
};

export default function Home() {
  const [arenaIndex, setArenaIndex] = useState<number>(0);
  const [sessionStartArenaIndex, setSessionStartArenaIndex] = useState<number>(0);
  const [usingRandomArena, setUsingRandomArena] = useState<boolean>(false);
  const [randomArena, setRandomArena] = useState<PvPArena | null>(null);
  const [recentSignatures, setRecentSignatures] = useState<string[]>([]);

  const [arenaKey, setArenaKey] = useState<number>(0);
  const [roundNumber, setRoundNumber] = useState<number>(1);
  const [score, setScore] = useState<PvPScore>({ p1: 0, p2: 0 });
  const [roundHistory, setRoundHistory] = useState<RoundWinner[]>([]);
  const [secondsLeft, setSecondsLeft] = useState<number>(ROUND_TIMER_SECONDS);
  const targetScore = TARGET_SCORE;

  // Pure Controller Assignment & Hardware Connection Lock State
  const [p1GamepadIndex, setP1GamepadIndex] = useState<number>(0);
  const [p2GamepadIndex, setP2GamepadIndex] = useState<number | null>(null);
  const [singleControllerMode, setSingleControllerMode] = useState<boolean>(true);
  const [connectedControllerCount, setConnectedControllerCount] = useState<number>(0);

  const [inSetup, setInSetup] = useState<boolean>(true);
  const [inPreDuelBriefing, setInPreDuelBriefing] = useState<boolean>(true);
  const [isTutorialOpen, setIsTutorialOpen] = useState<boolean>(false);

  const [p1Telemetry, setP1Telemetry] = useState<PlayerTelemetryData>({ ...INITIAL_TELEMETRY });
  const [p2Telemetry, setP2Telemetry] = useState<PlayerTelemetryData>({ ...INITIAL_TELEMETRY });

  const [roundWinner, setRoundWinner] = useState<RoundWinner>(null);
  const [roundMessage, setRoundMessage] = useState<string>("");
  const [autoAdvanceSeconds, setAutoAdvanceSeconds] = useState<number | null>(null);
  const [showMatchResultModal, setShowMatchResultModal] = useState<boolean>(false);

  // Prevents double-scoring for the same arena instance
  const resolvedArenaKeyRef = useRef<number>(-1);
  const arenaKeyRef = useRef<number>(arenaKey);
  arenaKeyRef.current = arenaKey;

  const arena: PvPArena =
    usingRandomArena && randomArena
      ? randomArena
      : PVP_ARENAS[arenaIndex % TOTAL_ARENAS];

  // Session ends as soon as someone gets 3 points OR after 6 stages (worst case: 6 x 1 min)
  const isMatchOver =
    score.p1 >= targetScore ||
    score.p2 >= targetScore ||
    roundHistory.length >= MAX_STAGES_PER_SESSION;

  // Monitor physical controller connection for strict controller-only lock
  useEffect(() => {
    const syncPads = () => {
      setConnectedControllerCount(PvPInputManager.getConnectedGamepadsCount());
    };
    syncPads();
    window.addEventListener("gamepadconnected", syncPads);
    window.addEventListener("gamepaddisconnected", syncPads);
    const interval = setInterval(syncPads, 450);
    return () => {
      window.removeEventListener("gamepadconnected", syncPads);
      window.removeEventListener("gamepaddisconnected", syncPads);
      clearInterval(interval);
    };
  }, []);

  const resetTelemetry = useCallback(() => {
    setP1Telemetry({ ...INITIAL_TELEMETRY });
    setP2Telemetry({ ...INITIAL_TELEMETRY });
  }, []);

  const handleRoundEnd = useCallback(
    (winner: RoundWinner, details: string) => {
      if (resolvedArenaKeyRef.current === arenaKeyRef.current) return;
      resolvedArenaKeyRef.current = arenaKeyRef.current;

      setRoundWinner(winner);
      setRoundMessage(details);
      setRoundHistory((prev) => [...prev, winner]);

      if (winner === "p1") {
        setScore((s) => ({ ...s, p1: s.p1 + 1 }));
      } else if (winner === "p2") {
        setScore((s) => ({ ...s, p2: s.p2 + 1 }));
      }
    },
    []
  );

  const handleRetrySameArena = useCallback(() => {
    setRoundWinner(null);
    setRoundMessage("");
    setAutoAdvanceSeconds(null);
    setSecondsLeft(ROUND_TIMER_SECONDS);
    resetTelemetry();
    setArenaKey((k) => k + 1);
  }, [resetTelemetry]);

  const handleNextRound = useCallback(() => {
    setRoundWinner(null);
    setRoundMessage("");
    setAutoAdvanceSeconds(null);
    setUsingRandomArena(false);
    setSecondsLeft(ROUND_TIMER_SECONDS);
    resetTelemetry();
    setArenaIndex((i) => (i + 1) % TOTAL_ARENAS);
    setRoundNumber((r) => Math.min(MAX_STAGES_PER_SESSION, r + 1));
    setArenaKey((k) => k + 1);
  }, [resetTelemetry]);

  const handleRerollSeed = useCallback(() => {
    setRoundWinner(null);
    setRoundMessage("");
    setAutoAdvanceSeconds(null);
    setSecondsLeft(ROUND_TIMER_SECONDS);
    resetTelemetry();
    const nextSeed = Math.floor(Math.random() * 1_000_000);
    const generated = generateRandomPvPArena(nextSeed, recentSignatures);
    setRecentSignatures((prev) => [...prev.slice(-13), generated.comboSignature]);
    setRandomArena(generated);
    setUsingRandomArena(true);
    setArenaKey((k) => k + 1);
  }, [recentSignatures, resetTelemetry]);

  const handlePlayAgain = useCallback(() => {
    setScore({ p1: 0, p2: 0 });
    setRoundHistory([]);
    setRoundNumber(1);
    setRoundWinner(null);
    setRoundMessage("");
    setAutoAdvanceSeconds(null);
    setShowMatchResultModal(false);
    setUsingRandomArena(false);
    setSecondsLeft(ROUND_TIMER_SECONDS);
    resetTelemetry();
    setArenaIndex(sessionStartArenaIndex % TOTAL_ARENAS);
    setArenaKey((k) => k + 1);
    setInPreDuelBriefing(true);
  }, [sessionStartArenaIndex, resetTelemetry]);

  const handleNextSession = useCallback(() => {
    const nextStart = (arenaIndex + 1) % TOTAL_ARENAS;
    setScore({ p1: 0, p2: 0 });
    setRoundHistory([]);
    setRoundNumber(1);
    setRoundWinner(null);
    setRoundMessage("");
    setAutoAdvanceSeconds(null);
    setShowMatchResultModal(false);
    setUsingRandomArena(false);
    setSecondsLeft(ROUND_TIMER_SECONDS);
    resetTelemetry();
    setSessionStartArenaIndex(nextStart);
    setArenaIndex(nextStart);
    setArenaKey((k) => k + 1);
    setInPreDuelBriefing(true);
  }, [arenaIndex, resetTelemetry]);

  const handleResetMatch = useCallback(() => {
    handleNextSession();
  }, [handleNextSession]);

  const handleAssignControllers = useCallback(
    (p1Idx: number, p2Idx: number | null, singleMode: boolean) => {
      setP1GamepadIndex(p1Idx);
      setP2GamepadIndex(p2Idx);
      setSingleControllerMode(singleMode);
    },
    []
  );

  // Brief celebration beat when session ends (3 points reached OR all 6 stages completed)
  useEffect(() => {
    if (!isMatchOver) {
      setShowMatchResultModal(false);
      return;
    }
    setAutoAdvanceSeconds(null);
    const timer = setTimeout(() => {
      setShowMatchResultModal(true);
    }, 1200);
    return () => clearTimeout(timer);
  }, [isMatchOver]);

  // Automatically advance to next stage after every stage completion or 1-minute timeout until 3 points or 6 stages
  useEffect(() => {
    if (
      !roundWinner ||
      isMatchOver ||
      inSetup ||
      inPreDuelBriefing ||
      isTutorialOpen ||
      connectedControllerCount === 0
    ) {
      setAutoAdvanceSeconds(null);
      return;
    }

    setAutoAdvanceSeconds(AUTO_ADVANCE_SECONDS);
    let remaining = AUTO_ADVANCE_SECONDS;

    const interval = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(interval);
        setAutoAdvanceSeconds(0);
        handleNextRound();
      } else {
        setAutoAdvanceSeconds(remaining);
      }
    }, 850);

    return () => clearInterval(interval);
  }, [
    roundWinner,
    isMatchOver,
    inSetup,
    inPreDuelBriefing,
    isTutorialOpen,
    connectedControllerCount,
    handleNextRound,
  ]);

  const isControllerDisconnectedOverlay = !inSetup && connectedControllerCount === 0;

  return (
    <main className="fixed inset-0 w-screen h-screen overflow-hidden bg-black select-none font-sans">
      {/* Edge-to-Edge PVP Split Screen Canvas */}
      <PvPCanvas
        key={arenaKey}
        arena={arena}
        p1GamepadIndex={p1GamepadIndex}
        p2GamepadIndex={p2GamepadIndex}
        singleControllerMode={singleControllerMode}
        onP1StateChange={setP1Telemetry}
        onP2StateChange={setP2Telemetry}
        onRoundEnd={handleRoundEnd}
        onRestartRequest={
          isMatchOver
            ? handleNextSession
            : handleNextRound
        }
        onRetryRequest={handleRetrySameArena}
        onMenuRequest={() => setInSetup(true)}
        onBriefingRequest={() => setInPreDuelBriefing(true)}
        onTimerUpdate={setSecondsLeft}
        roundTimerSeconds={ROUND_TIMER_SECONDS}
        isRoundOver={roundWinner !== null || isMatchOver}
        roundWinner={roundWinner}
        isPaused={
          inSetup ||
          isTutorialOpen ||
          inPreDuelBriefing ||
          showMatchResultModal ||
          isControllerDisconnectedOverlay
        }
      />

      {/* Minimalist Edge-to-Edge HUD */}
      <PvPHUD
        score={score}
        roundNumber={roundNumber}
        maxStages={MAX_STAGES_PER_SESSION}
        roundHistory={roundHistory}
        targetScore={targetScore}
        secondsLeft={secondsLeft}
        arenaNumber={(arenaIndex % TOTAL_ARENAS) + 1}
        totalArenas={TOTAL_ARENAS}
        isRandomArena={usingRandomArena}
        p1={p1Telemetry}
        p2={p2Telemetry}
        singleControllerMode={singleControllerMode}
        roundWinner={roundWinner}
        roundMessage={roundMessage}
        autoAdvanceSeconds={autoAdvanceSeconds}
        arenaName={arena.name}
        arenaCategory={arena.category}
        arenaModules={arena.modules}
        arenaTopology={arena.topology}
        arenaDifficulty={arena.difficulty}
        arenaSeed={arena.seed}
        onNextRound={handleNextRound}
        onRetryArena={handleRetrySameArena}
        onRerollSeed={handleRerollSeed}
        onResetMatch={handleResetMatch}
        onOpenControlsSetup={() => setInSetup(true)}
        onOpenTutorial={() => setIsTutorialOpen(true)}
        onOpenBriefing={() => setInPreDuelBriefing(true)}
      />

      {/* Controller-Only Hardware Disconnect Lock Overlay */}
      {isControllerDisconnectedOverlay && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/92 backdrop-blur-2xl select-none font-sans text-zinc-100">
          <div className="w-full max-w-md bg-[#06030b] border border-purple-500/35 rounded-3xl p-7 text-center shadow-[0_0_80px_rgba(0,0,0,0.95),0_0_40px_rgba(168,85,247,0.18)] space-y-4">
            <div className="inline-flex p-3.5 rounded-2xl bg-purple-500/15 border border-purple-400/35 text-purple-200 animate-pulse">
              <Gamepad2 className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-base font-bold tracking-[0.16em] text-white uppercase">
                CONTROLLER-ONLY ENVIRONMENT
              </h2>
              <p className="text-xs text-zinc-300 leading-relaxed">
                No physical gamepad detected. Connect a controller via USB or Bluetooth and press any button to resume the match.
              </p>
            </div>
            <div className="px-3.5 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-[10px] font-mono text-purple-200 tracking-wider uppercase">
              KEYBOARD &amp; MOUSE INPUTS DISABLED · WAITING FOR GAMEPAD...
            </div>
          </div>
        </div>
      )}

      {/* Controller Assignment Modals (Modal 1: Left Sector, Modal 2: Right Sector) */}
      <ControlsSetupModal
        isOpen={inSetup}
        isSuspended={isTutorialOpen}
        p1GamepadIndex={p1GamepadIndex}
        p2GamepadIndex={p2GamepadIndex}
        singleControllerMode={singleControllerMode}
        onAssignControllers={handleAssignControllers}
        onStartDuel={() => {
          setInSetup(false);
          setInPreDuelBriefing(true);
        }}
        onOpenTutorial={() => setIsTutorialOpen(true)}
      />

      {/* Pre-Duel Recon & Fair Matchup Briefing Modal */}
      <PreDuelBriefingModal
        isOpen={inPreDuelBriefing && !inSetup && !showMatchResultModal && !isControllerDisconnectedOverlay}
        arena={arena}
        roundNumber={roundNumber}
        maxStages={MAX_STAGES_PER_SESSION}
        targetScore={targetScore}
        arenaNumber={(arenaIndex % TOTAL_ARENAS) + 1}
        totalArenas={TOTAL_ARENAS}
        isRandomArena={usingRandomArena}
        singleControllerMode={singleControllerMode}
        p1GamepadIndex={p1GamepadIndex}
        p2GamepadIndex={p2GamepadIndex}
        onLaunchMatch={() => setInPreDuelBriefing(false)}
        onBackToSetup={() => {
          setInPreDuelBriefing(false);
          setInSetup(true);
        }}
      />

      {/* Post-Match Session Result Modal with STARC QR Code */}
      <PvPSessionResultModal
        isOpen={showMatchResultModal && !inSetup && !isControllerDisconnectedOverlay}
        score={score}
        targetScore={targetScore}
        maxStages={MAX_STAGES_PER_SESSION}
        roundHistory={roundHistory}
        singleControllerMode={singleControllerMode}
        p1GamepadIndex={p1GamepadIndex}
        p2GamepadIndex={p2GamepadIndex}
        onPlayAgain={handlePlayAgain}
        onNextSession={handleNextSession}
        onBackToSetup={() => {
          setScore({ p1: 0, p2: 0 });
          setRoundHistory([]);
          setRoundNumber(1);
          setRoundWinner(null);
          setRoundMessage("");
          setAutoAdvanceSeconds(null);
          setShowMatchResultModal(false);
          setSecondsLeft(ROUND_TIMER_SECONDS);
          resetTelemetry();
          setArenaKey((k) => k + 1);
          setInSetup(true);
        }}
      />

      {/* Gameplay & Mechanics Interactive Tutorial Modal */}
      <TutorialModal
        isOpen={isTutorialOpen}
        onClose={() => setIsTutorialOpen(false)}
      />
    </main>
  );
}
