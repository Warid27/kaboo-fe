'use client';

import { useRouter } from 'next/navigation';
import { useOfflineStore } from '@/store/offlineStore';
import { ScoringView } from './ScoringView';

export function OfflineScoringScreen() {
  const router = useRouter();
  const { 
    players, 
    kabooCallerIndex, 
    nextRound,
    resetStore,
    roundNumber,
    settings
  } = useOfflineStore();

  const matchOver = players.some(player => player.totalScore >= Number(settings.targetScore));

  const handlePlayAgain = () => {
    if (matchOver) {
      resetStore();
    } else {
      nextRound();
    }
  };

  return (
    <ScoringView
      players={players}
      kabooCallerIndex={kabooCallerIndex}
      onPlayAgain={handlePlayAgain}
      onBackToLobby={() => { resetStore(); router.push('/'); }}
      matchOver={matchOver}
      roundNumber={roundNumber}
      settings={settings}
    />
  );
}
