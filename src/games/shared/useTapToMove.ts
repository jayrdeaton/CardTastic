import { useVibration } from '@rific/feedback-press'
import { useRef, useState } from 'react'

import { DragGhostController } from '@/components/dragdrop/DragGhostLayer'
import { useCardSoundEffects } from '@/components/useCardSounds'
import { GameController, PileRef } from '@/engine/gameTypes'
import { Card } from '@/engine/types'

import { liftTappedRun } from './inAirRun'
import { CardMoves } from './useCardMoves'
import { FlightConcurrency } from './useFlightConcurrency'

/** The card (and how many of the run above it) playing its "nowhere to go" shake (shakeAnimation.ts). `token` only ever counts up, so
 * tapping the same stuck card again re-triggers the shake instead of being a no-op state update. */
export interface Shake {
  cardId: string
  count: number
  token: number
}

export interface TapToMove {
  shake: Shake | null
  /** A tap on a card. `measure` is lazy: it only runs once there is a move to fly. `indexFromTop` for a column's card. */
  handleCardTap: (ref: PileRef, cardId: string, measure: () => Promise<{ x: number; y: number }>, indexFromTop?: number) => Promise<void>
}

/**
 * Tapping any movable card sends it to its best legal destination, as the game's own autoMoveHint ranks them: a foundation if one
 * exists, otherwise the column that buries the fewest cards (engine/autoMove.ts). Tapping the same card again re-evaluates from its
 * new position, so a card cycles through its alternatives one tap at a time rather than needing a separate destination tap.
 *
 * The move applies immediately (so game logic and undo never wait on an animation), but the card stays hidden at its destination
 * until a ghost copy, shown at the tapped origin, flies there and lands (usePendingFlights measures the real, already re-rendered
 * card rather than recomputing the fan here, so the ghost lands exactly on top of it with no seam).
 */
export function useTapToMove<TState>({
  flights,
  controller,
  resolvePile,
  runCount,
  completeMove,
  ghost,
  cardWidth
}: {
  flights: FlightConcurrency<TState>
  /** The deal's own controller, read at each tap: some games replace it with every deal. */
  controller: () => Pick<GameController<TState>, 'autoMoveHint'>
  /** A pile's cards on the board given, bottom to top, or null for one this game doesn't have. */
  resolvePile: (ref: PileRef, state: TState | null) => Card[] | null
  /** How many cards move together from a column's card, 0 for one that can't be picked up. */
  runCount: (column: number, indexFromTop: number) => number
  completeMove: CardMoves['completeMove']
  ghost: DragGhostController
  cardWidth: number
}): TapToMove {
  const { state, stateRef, startFlights, settleFlight, landingCount, undoBusyRef } = flights
  const vibration = useVibration()
  const { playCardSound, playInvalidSound } = useCardSoundEffects()
  const [shake, setShake] = useState<Shake | null>(null)
  const shakeTokenRef = useRef(0)

  async function handleCardTap(ref: PileRef, cardId: string, measure: () => Promise<{ x: number; y: number }>, indexFromTop?: number) {
    const game = controller()
    if (!state || !game.autoMoveHint) return
    if (undoBusyRef.current) return // see PATTERN_OVERLAP_GATE - undo still holds full exclusion
    const move = game.autoMoveHint(state, ref, cardId)
    if (!move) {
      // Nowhere legal to go: shake the card so the tap reads as "received, just stuck" rather than a dead press, with a short haptic
      // tap alongside. Tapping mid-stack (indexFromTop > 0) with a valid run below shakes that whole run, not just the one card under
      // the finger: it's the same "stuck" outcome for all of them. Deliberately never calls measure(), which this branch has no use
      // for (see PileView.tsx's onPress doc comment).
      const count = ref.zone === 'tableau' && indexFromTop !== undefined ? Math.max(1, runCount(ref.index, indexFromTop)) : 1
      setShake({ cardId, count, token: ++shakeTokenRef.current })
      vibration.short()
      playInvalidSound()
      return
    }

    // Claimed synchronously before the await below (see PATTERN_OVERLAP_GATE), so undo (the only thing that still waits on
    // activeFlightCountRef) sees this tap as in flight for its whole duration, not just once completeMove lands one.
    startFlights(1)
    // Part of the run may still be flying in to this column (a quick tap right after a move put it there): it goes on from mid-air
    // (inAirRun.ts).
    const takeOff = await liftTappedRun({ ghost, from: move.from, count: move.count, measure, pile: () => resolvePile(move.from, stateRef.current), landingCount, cancelled: () => undoBusyRef.current, cardWidth })
    if (!takeOff) {
      settleFlight()
      return
    }

    // No buzz here: a tap's is its press's own, at touch-down (every card is a feedback-press Pressable).
    playCardSound()
    if (!completeMove(move.from, move.to, move.count, cardId, takeOff.flight, { inAir: takeOff.inAir })) {
      takeOff.flight.hide()
      settleFlight()
    }
  }

  return { shake, handleCardTap }
}
