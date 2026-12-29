import { useToast } from '@rific/toaster'
import { MutableRefObject, useRef, useState } from 'react'

import { HintRequest } from '@/components/autoHint'
import { DragGhostController } from '@/components/dragdrop/DragGhostLayer'
import { DropZoneRegistry } from '@/components/dragdrop/DropZoneRegistry'
import { GameController, PileRef } from '@/engine/gameTypes'
import { findHint, HintResult } from '@/engine/hint'
import { Card } from '@/engine/types'
import { VariantId } from '@/engine/variants'

import { showNoHintToast } from './gameToasts'
import { useHintGlide } from './useHintGlide'

export interface Hint {
  /** The hint on the board now, or null. */
  activeHint: HintResult | null
  /** GameChrome's onHint: highlights one legal move (or a stock draw). True when pressing Hint again shows a different move: a held
   * Hint button steps on while it is (hintHold.ts). */
  handleHint: (request?: HintRequest) => boolean
  /** Whether a hint has shown at any point during the CURRENT deal: read once, at the exact instant a win is recorded (the win checks'
   * hintsUsedRef param), to decide whether it counts toward the "wins without hint" stat and achievement. */
  hintsUsedRef: MutableRefObject<boolean>
  /** Takes the hint off and forgets that this deal used one: for a new deal or a restore, beside the undo stack's own reset. */
  resetHints: () => void
}

/**
 * A screen's Hint: finds one legal move (or a stock-draw suggestion) with engine/hint.ts's findHint, which reuses the legalMoves()
 * every game already implements. Only highlights; the player still taps or drags the suggested card through the normal flow.
 *
 * The hint is paired with the exact state it was computed against, rather than cleared by a [state]-effect: state is always replaced
 * wholesale on every real change (never mutated in place, see tryMove), so comparing references during render is enough to dismiss a
 * stale hint the instant the board actually changes.
 */
export function useHint<TState>({
  state,
  controller,
  resolvePile,
  variant,
  recordHintUsed,
  ghost,
  dropZones,
  cardWidth
}: {
  state: TState | null
  /** The deal's own controller, read at each press: some games replace it with every deal. */
  controller: () => GameController<TState>
  /** A pile's cards on the board given, bottom to top, or null for one this game doesn't have. */
  resolvePile: (ref: PileRef, state: TState) => readonly Card[] | null
  /** What the hint is counted under in the stats. */
  variant: VariantId
  recordHintUsed: (variant: VariantId) => void
  ghost: Pick<DragGhostController, 'cardRegistry'>
  dropZones: DropZoneRegistry
  cardWidth: number
}): Hint {
  const { info: infoToast } = useToast()
  const [hint, setHint] = useState<{ result: HintResult; forState: TState; skip: number } | null>(null)
  const activeHint = hint && hint.forState === state ? hint.result : null
  const hintsUsedRef = useRef(false)
  const playHintGlide = useHintGlide(state, ghost.cardRegistry, dropZones)

  function handleHint(request?: HintRequest): boolean {
    if (!state) return false
    const skip = hint && hint.forState === state ? hint.skip + 1 : 0
    const result = findHint(controller(), state, skip)
    if (result.kind === 'none') {
      if (!request?.auto) showNoHintToast(infoToast)
      return false
    }
    setHint({ result, forState: state, skip })
    hintsUsedRef.current = true
    recordHintUsed(variant)
    // The glide is the Hint button's alone: Auto Hint only rings the cards.
    if (result.kind === 'move' && !request?.auto) {
      const { from, to, count } = result.move
      const source = resolvePile(from, state) ?? []
      void playHintGlide({ moving: source.slice(source.length - count), dest: resolvePile(to, state) ?? [], destFanned: to.zone === 'tableau', slot: to, cardWidth })
    }
    return result.kind === 'move' && result.choices > 1
  }

  function resetHints() {
    setHint(null)
    hintsUsedRef.current = false
  }

  return { activeHint, handleHint, hintsUsedRef, resetHints }
}
