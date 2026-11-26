"use client";

import React, { useState, useCallback } from "react";
import { PvPCanvas, PvPScore, RoundWinner, PlayerTelemetryData } from "@/components/PvPCanvas";
import { PvPHUD } from "@/components/PvPHUD";
import { ControlsSetupModal } from "@/components/ControlsSetupModal";
import { PreDuelBriefingModal } from "@/components/PreDuelBriefingModal";
import { PvPSessionResultModal } from "@/components/PvPSessionResultModal";
import { TutorialModal } from "@/components/TutorialModal";
import { generateRandomPvPArena, PvPArena } from "@/game/pvp/arenaGenerator";
import { PVP_ARENAS, TOTAL_ARENAS } from "@/game/pvp/pvpArenaCatalogue";

// Update this single URL to point the post-match QR code to your Linktree page
const LINKTREE_URL = "https://linktr.ee/YOUR_HANDLE";
const ROUND_TIMER_SECONDS = 60;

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
  const targetScore = 3;

  // Pure Controller Assignment State
  const [p1GamepadIndex, setP1GamepadIndex] = useState<number>(0);
  const [p2GamepadIndex, setP2GamepadIndex] = useState<number | null>(null);
  const [singleControllerMode, setSingleControllerMode] = useState<boolean>(true);

  const [inSetup, setInSetup] = useState<boolean>(true);
  const [inPreDuelBriefing, setInPreDuelBriefing] = useState<boolean>(true);
  const [isTutorialOpen, setIsTutorialOpen] = useState<boolean>(false);

  const [p1Telemetry, setP1Telemetry] = useState<PlayerTelemetryData>({
    fuel: 100,
    velocity: 0,
    status: "AIMING",
    checkpointsCompleted: 0,
    totalCheckpoints: 3,
    activeCheckpointName: "GATE ALPHA",
  });

  const [p2Telemetry, setP2Telemetry] = useState<PlayerTelemetryData>({
    fuel: 100,
    velocity: 0,
    status: "AIMING",
    checkpointsCompleted: 0,
    totalCheckpoints: 3,
    activeCheckpointName: "GATE ALPHA",
  });

  const [roundWinner, setRoundWinner] = useState<RoundWinner>(null);
  const [roundMessage, setRoundMessage] = useState<string>("");

  const arena: PvPArena =
    usingRandomArena && randomArena
      ? randomArena
      : PVP_ARENAS[arenaIndex % TOTAL_ARENAS];

  const isMatchOver = score.p1 >= targetScore || score.p2 >= targetScore;

  const handleRoundEnd = useCallback(
    (winner: RoundWinner, details: string) => {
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
    setSecondsLeft(ROUND_TIMER_SECONDS);
    setArenaKey((k) => k + 1);
  }, []);

  const handleNextRound = useCallback(() => {
    setRoundWinner(null);
    setRoundMessage("");
    setUsingRandomArena(false);
    setSecondsLeft(ROUND_TIMER_SECONDS);
    setArenaIndex((i) => (i + 1) % TOTAL_ARENAS);
    setRoundNumber((r) => r + 1);
    setArenaKey((k) => k + 1);
  }, []);

  const handleRerollSeed = useCallback(() => {
    setRoundWinner(null);
    setRoundMessage("");
    setSecondsLeft(ROUND_TIMER_SECONDS);
    const nextSeed = Math.floor(Math.random() * 1_000_000);
    const generated = generateRandomPvPArena(nextSeed, recentSignatures);
    setRecentSignatures((prev) => [...prev.slice(-13), generated.comboSignature]);
    setRandomArena(generated);
    setUsingRandomArena(true);
    setArenaKey((k) => k + 1);
  }, [recentSignatures]);

  const handlePlayAgain = useCallback(() => {
    setScore({ p1: 0, p2: 0 });
    setRoundHistory([]);
    setRoundNumber(1);
    setRoundWinner(null);
    setRoundMessage("");
    setUsingRandomArena(false);
    setSecondsLeft(ROUND_TIMER_SECONDS);
    setArenaIndex(sessionStartArenaIndex % TOTAL_ARENAS);
    setArenaKey((k) => k + 1);
    setInPreDuelBriefing(true);
  }, [sessionStartArenaIndex]);

  const handleNextSession = useCallback(() => {
    const nextStart = (arenaIndex + 1) % TOTAL_ARENAS;
    setScore({ p1: 0, p2: 0 });
    setRoundHistory([]);
    setRoundNumber(1);
    setRoundWinner(null);
    setRoundMessage("");
    setUsingRandomArena(false);
    setSecondsLeft(ROUND_TIMER_SECONDS);
    setSessionStartArenaIndex(nextStart);
    setArenaIndex(nextStart);
    setArenaKey((k) => k + 1);
    setInPreDuelBriefing(true);
  }, [arenaIndex]);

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
        onRestartRequest={isMatchOver ? handleNextSession : roundWinner ? handleNextRound : handleRetrySameArena}
        onTimerUpdate={setSecondsLeft}
        roundTimerSeconds={ROUND_TIMER_SECONDS}
        isPaused={inSetup || isTutorialOpen || inPreDuelBriefing || isMatchOver}
      />

      {/* Minimalist Edge-to-Edge HUD */}
      <PvPHUD
        score={score}
        roundNumber={roundNumber}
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

      {/* Controller Assignment Modals (Modal 1: Left Sector, Modal 2: Right Sector) */}
      <ControlsSetupModal
        isOpen={inSetup}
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
        isOpen={inPreDuelBriefing && !inSetup && !isMatchOver}
        arena={arena}
        roundNumber={roundNumber}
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

      {/* Post-Match Session Result Modal with Linktree QR Code */}
      <PvPSessionResultModal
        isOpen={isMatchOver && !inSetup}
        score={score}
        targetScore={targetScore}
        roundHistory={roundHistory}
        singleControllerMode={singleControllerMode}
        linktreeUrl={LINKTREE_URL}
        onPlayAgain={handlePlayAgain}
        onNextSession={handleNextSession}
        onBackToSetup={() => {
          setScore({ p1: 0, p2: 0 });
          setRoundHistory([]);
          setRoundNumber(1);
          setRoundWinner(null);
          setRoundMessage("");
          setSecondsLeft(ROUND_TIMER_SECONDS);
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
