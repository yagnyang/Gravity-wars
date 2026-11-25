"use client";

import React, { useState, useCallback, useMemo } from "react";
import { PvPCanvas, PvPScore, RoundWinner, PlayerTelemetryData } from "@/components/PvPCanvas";
import { PvPHUD } from "@/components/PvPHUD";
import { ControlsSetupModal } from "@/components/ControlsSetupModal";
import { PreDuelBriefingModal } from "@/components/PreDuelBriefingModal";
import { TutorialModal } from "@/components/TutorialModal";
import { generateRandomPvPArena } from "@/game/pvp/arenaGenerator";

export default function Home() {
  const [seed, setSeed] = useState<number>(() => Math.floor(Math.random() * 1000000));
  const [recentSignatures, setRecentSignatures] = useState<string[]>([]);
  const [arenaKey, setArenaKey] = useState<number>(0);
  const [roundNumber, setRoundNumber] = useState<number>(1);
  const [score, setScore] = useState<PvPScore>({ p1: 0, p2: 0 });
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

  // Procedural physics-verified combinatorial arena (excluding recent combo signatures & topologies)
  const arena = useMemo(
    () => generateRandomPvPArena(seed, recentSignatures),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [seed]
  );

  const advanceToFreshSeed = useCallback(() => {
    setRecentSignatures((prev) => [...prev.slice(-13), arena.comboSignature]);
    setSeed((prevSeed) => {
      let next = Math.floor(Math.random() * 1000000);
      if (next === prevSeed) next = (next + 7919) % 1000000;
      return next;
    });
    setArenaKey((k) => k + 1);
  }, [arena.comboSignature]);

  const handleRoundEnd = useCallback(
    (winner: RoundWinner, details: string) => {
      setRoundWinner(winner);
      setRoundMessage(details);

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
    setArenaKey((k) => k + 1);
  }, []);

  const handleNextRound = useCallback(() => {
    setRoundWinner(null);
    setRoundMessage("");
    advanceToFreshSeed();
    setRoundNumber((r) => r + 1);
  }, [advanceToFreshSeed]);

  const handleRerollSeed = useCallback(() => {
    setRoundWinner(null);
    setRoundMessage("");
    advanceToFreshSeed();
  }, [advanceToFreshSeed]);

  const handleResetMatch = useCallback(() => {
    setScore({ p1: 0, p2: 0 });
    setRoundNumber(1);
    setRoundWinner(null);
    setRoundMessage("");
    advanceToFreshSeed();
  }, [advanceToFreshSeed]);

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
        onRestartRequest={roundWinner ? handleNextRound : handleRerollSeed}
        isPaused={inSetup || isTutorialOpen || inPreDuelBriefing}
      />

      {/* Minimalist Edge-to-Edge HUD */}
      <PvPHUD
        score={score}
        roundNumber={roundNumber}
        targetScore={targetScore}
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
        isOpen={inPreDuelBriefing && !inSetup}
        arena={arena}
        roundNumber={roundNumber}
        targetScore={targetScore}
        singleControllerMode={singleControllerMode}
        p1GamepadIndex={p1GamepadIndex}
        p2GamepadIndex={p2GamepadIndex}
        onLaunchMatch={() => setInPreDuelBriefing(false)}
        onBackToSetup={() => {
          setInPreDuelBriefing(false);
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
