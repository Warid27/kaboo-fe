'use client';

import { useEffect, useMemo, useState } from 'react';
import { GameBoardLayout } from './GameBoardLayout';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useOfflineGame } from '@/hooks/useOfflineGame';
import { getInstruction } from './useGameInstruction';

export function OfflineGameBoard() {
  const store = useOfflineGame();
  const {
    players,
    currentPlayerIndex,
    gamePhase,
    turnPhase,
    drawPile,
    discardPile,
    heldCard,
    peekedCards,
    selectedCards,
    settings,
    kabooCalled,
    kabooCallerIndex,
    showKabooAnnouncement,
    finalRoundTurnsLeft,
    tapState,
    roundNumber,
    turnLog,
    effectType,
    effectStep,
    effectPreviewCardIds,
    isPaused,
    setIsPaused,
    drawCard,
    drawFromDiscard,
    swapCard,
    discardHeldCard,
    discardPair,
    expireTurn,
    callKaboo,
    endTurn,
    resetStore,
    peekCard,
    readyToPlay,
    activateTap,
    tapSelectCard,
    tapSwapCard,
    selectCard,
    confirmTapDiscard,
    skipTapSwap,
    finalizeTap,
    declineEffect,
    confirmEffect,
  } = store;

  const instruction = useMemo(() => getInstruction(store), [store]);

  useKeyboardShortcuts('offline');

  // Turn timer countdown
  const duration = parseInt(settings.turnTimer) || 30;
  const timerKey = `${roundNumber}:${store.turnNumber}:${currentPlayerIndex}:${gamePhase}:${turnPhase}:${duration}`;
  const [timer, setTimer] = useState({ key: timerKey, remaining: duration });
  const turnTimeRemaining = timer.key === timerKey ? timer.remaining : duration;
  const timerActive = currentPlayerIndex === 0 && (gamePhase === 'playing' || gamePhase === 'kaboo_final') && ['draw', 'action', 'end_turn'].includes(turnPhase) && !tapState && !isPaused && !showKabooAnnouncement;

  useEffect(() => {
    if (timer.key !== timerKey) { setTimer({ key: timerKey, remaining: duration }); return; }
    if (!timerActive) return;
    if (timer.remaining === 0) { expireTurn(); return; }
    const id = setTimeout(() => setTimer(prev => ({ ...prev, remaining: Math.max(0, prev.remaining - 1) })), 1000);
    return () => clearTimeout(id);
  }, [timer, timerKey, duration, timerActive, expireTurn]);

  const handlePlayerCardClick = (cardId: string) => {
    if (tapState?.phase === 'selecting') {
      tapSelectCard(cardId);
      return;
    }
    if (tapState?.phase === 'swapping') {
      tapSwapCard(cardId);
      return;
    }
    if (gamePhase === 'initial_look') {
      peekCard(cardId);
    } else if (turnPhase === 'action' && currentPlayerIndex === 0) {
      if (settings.mattsPairsRule) selectCard(cardId);
      else swapCard(cardId);
    } else if (turnPhase === 'effect' && currentPlayerIndex === 0 && effectType && effectType !== 'peek_opponent') {
      selectCard(cardId);
    }
  };

  const handleOpponentCardClick = (cardId: string) => {
    if (tapState?.phase === 'selecting') {
      tapSelectCard(cardId);
      return;
    }
    if (turnPhase === 'effect' && currentPlayerIndex === 0 && 
       (effectType === 'peek_opponent' || effectType === 'blind_swap' || effectType === 'semi_blind_swap' || effectType === 'full_vision_swap')) {
      selectCard(cardId);
    }
  };

  const handleDrawClick = () => {
    if (currentPlayerIndex === 0 && turnPhase === 'draw' && !showKabooAnnouncement && (gamePhase === 'playing' || gamePhase === 'kaboo_final')) {
      drawCard();
    }
  };

  const handleDrawFromDiscard = () => {
    if (currentPlayerIndex === 0 && turnPhase === 'draw' && !showKabooAnnouncement && (gamePhase === 'playing' || gamePhase === 'kaboo_final')) {
      drawFromDiscard();
    }
  };

  const handleLeaveGame = () => {
    if (confirm('Are you sure you want to leave?')) {
      resetStore();
    }
  };

  const handleEndTurn = () => {
    if (gamePhase === 'initial_look') {
      readyToPlay();
    } else {
      endTurn();
    }
  };

  return (
    <GameBoardLayout
      players={players}
      currentPlayerIndex={currentPlayerIndex}
      gamePhase={gamePhase}
      turnPhase={turnPhase}
      drawPile={drawPile}
      discardPile={discardPile}
      heldCard={heldCard}
      peekedCards={peekedCards}
      memorizedCards={[]}
      selectedCards={selectedCards}
      effectType={effectType}
      effectStep={effectStep}
      effectPreviewCardIds={effectPreviewCardIds}
      effectTimeRemaining={0}
      settings={settings}
      turnTimeRemaining={turnTimeRemaining}
      kabooCalled={kabooCalled}
      kabooCallerIndex={kabooCallerIndex}
      showKabooAnnouncement={showKabooAnnouncement}
      finalRoundTurnsLeft={finalRoundTurnsLeft}
      tapState={tapState}
      showEffectOverlay={!!effectType}
      instruction={instruction}
      roundNumber={roundNumber}
      turnLog={turnLog}
      isPaused={isPaused}
      setIsPaused={setIsPaused}
      isHost={true}
      isOffline={true}
      canUndo={false} // TODO: Add undo support for offline
      onPlayerCardClick={handlePlayerCardClick}
      onOpponentCardClick={handleOpponentCardClick}
      onDrawClick={handleDrawClick}
      onDrawFromDiscard={handleDrawFromDiscard}
      onCallKaboo={callKaboo}
      onSwapCard={swapCard}
      onDiscardHeldCard={discardHeldCard}
      onDiscardPair={discardPair}
      onEndTurn={handleEndTurn}
      onReady={readyToPlay}
      onLeaveGame={handleLeaveGame}
      onEndGame={() => {}}
      onActivateTap={activateTap}
      onConfirmTapDiscard={confirmTapDiscard}
      onSkipTapSwap={skipTapSwap}
      onFinalizeTap={finalizeTap}
      onDeclineEffect={declineEffect}
      onConfirmEffect={confirmEffect}
    />
  );
}
