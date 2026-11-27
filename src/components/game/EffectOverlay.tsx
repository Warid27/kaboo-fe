import { motion, AnimatePresence } from 'framer-motion';
import { Eye, Search, Shuffle, ScanEye, Crown, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { KeyHint } from './KeyHint';
import { getEffectName, getEffectDescription } from '@/lib/cardUtils';
import type { Player, EffectType } from '@/types/game';

export interface EffectOverlayProps {
  showEffectOverlay: boolean;
  effectType: EffectType;
  effectStep: 'select' | 'preview' | 'resolve' | null;
  selectedCards: string[];
  effectPreviewCardIds: string[];
  effectTimeRemaining: number;
  players: Player[];
  onDecline: () => void;
  onConfirm: () => void;
}

export function EffectOverlay({
  showEffectOverlay,
  effectType,
  effectStep,
  selectedCards,
  effectPreviewCardIds,
  effectTimeRemaining,
  players,
  onDecline: declineEffect,
  onConfirm: confirmEffect,
}: EffectOverlayProps) {
  if (!showEffectOverlay || !effectType) return null;

  const name = getEffectName(effectType);
  const description = getEffectDescription(effectType);

  const icon =
    effectType === 'peek_own' ? <Eye className="h-8 w-8 text-primary" /> :
    effectType === 'peek_opponent' ? <Search className="h-8 w-8 text-primary" /> :
    effectType === 'blind_swap' ? <Shuffle className="h-8 w-8 text-primary" /> :
    effectType === 'semi_blind_swap' ? <ScanEye className="h-8 w-8 text-primary" /> :
    effectType === 'full_vision_swap' ? <Crown className="h-8 w-8 text-primary" /> : <Sparkles className="h-8 w-8 text-primary" />;

  // Step-specific instruction
  let instruction = '';
  let canConfirm = false;

  if (effectType === 'peek_own') {
    instruction = 'Tap one of your cards to look at it.';
  } else if (effectType === 'peek_opponent') {
    instruction = "Tap an opponent's card to look at it.";
  } else if (effectType === 'blind_swap') {
    instruction = `Select 2 cards to swap blindly. (${selectedCards.length}/2)`;
    canConfirm = selectedCards.length >= 2;
  } else if (effectType === 'semi_blind_swap') {
    // Queen (legacy ANY): preview any card, swap it with any other card.
    const allIds = new Set(players.flatMap((p) => p.cards.map((c) => c.id)));
    const previewId = effectPreviewCardIds[0];
    const selectedId = selectedCards[0];
    const pairValid = effectPreviewCardIds.length === 1 && selectedCards.length === 1
      && previewId !== selectedId && allIds.has(previewId) && allIds.has(selectedId);
    if (effectStep === 'select') {
      instruction = 'Select any card on the table to reveal.';
    } else if (effectStep === 'preview') {
      instruction = selectedCards.length > 0
        ? 'Ready to swap! Confirm or skip.'
        : 'Card revealed! Select any other card to swap with, or skip.';
      canConfirm = pairValid;
    }
  } else if (effectType === 'full_vision_swap') {
    // King (legacy ANY): look at any two distinct cards, then swap or skip.
    const allIds = new Set(players.flatMap((p) => p.cards.map((c) => c.id)));
    const pairIds = effectPreviewCardIds;
    const pairValid = effectStep === 'preview' && pairIds.length === 2 && pairIds[0] !== pairIds[1]
      && pairIds.every((id) => allIds.has(id));
    if (effectStep === 'select') {
      instruction = `Select 2 cards to reveal. (${selectedCards.length}/2)`;
    } else if (effectStep === 'preview') {
      instruction = pairValid ? 'Cards revealed! Swap them, or skip?' : 'Invalid selection — pick two cards on the table.';
      canConfirm = pairValid;
    }
  }

  const showDecline = effectType !== 'peek_own' && effectType !== 'peek_opponent';
  const isUrgent = effectTimeRemaining > 0 && effectTimeRemaining <= 3;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: '-50%', x: '-50%', scale: 0.95 }}
        animate={{ opacity: 1, y: '-75%', x: '-50%', scale: 1 }}
        exit={{ opacity: 0, y: '-60%', x: '-50%', scale: 0.95 }}
        transition={{ type: 'spring', stiffness: 400, damping: 25 }}
        className="fixed left-1/2 top-1/2 z-40 w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-border bg-card/95 p-4 shadow-card backdrop-blur-md sm:p-4"
      >
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
            {icon}
          </span>
          <div className="flex-1">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-gradient-accent">
                {name}
              </h2>
              {effectTimeRemaining > 0 && (
                <span
                  className={`font-display text-sm font-bold ${
                    isUrgent ? 'text-destructive animate-pulse' : 'text-muted-foreground'
                  }`}
                >
                  {effectTimeRemaining}s
                </span>
              )}
            </div>
            <p className="mt-0.5 font-body text-xs text-muted-foreground">
              {description}
            </p>
            <p className="mt-1 font-body text-xs font-semibold text-primary">
              {instruction}
            </p>
          </div>
        </div>

        {/* Preview indicator for semi/full vision */}
        {effectPreviewCardIds.length > 0 && (effectStep === 'preview') && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="mt-2 rounded-lg bg-muted/50 px-3 py-1.5 text-center"
          >
            <span className="font-body text-xs text-foreground/80">
              {effectPreviewCardIds.length === 1 ? '1 card revealed' : `${effectPreviewCardIds.length} cards revealed`}
              {' — look at the board!'}
            </span>
          </motion.div>
        )}

        <div className="mt-3 flex gap-2">
          {canConfirm && (
            <Button
              onClick={confirmEffect}
              size="sm"
              className="flex-1 rounded-xl font-display font-bold gradient-primary text-primary-foreground glow-primary min-h-[2.75rem]"
            >
              ✓ Confirm Swap <KeyHint action="confirm" />
            </Button>
          )}
          {showDecline && (
            <Button
              onClick={declineEffect}
              variant="outline"
              size="sm"
              className="flex-1 rounded-xl font-display font-bold min-h-[2.75rem]"
            >
              Skip <KeyHint action="skip" />
            </Button>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
