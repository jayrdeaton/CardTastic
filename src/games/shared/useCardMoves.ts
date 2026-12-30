import { runMove } from '@tastic/cardtastic-engine'
import type { ViewInstance } from '@tastic/hud/chrome'
import { RefObject } from 'react'

import { DragFlightHandle, DragGhostController } from '@/components/dragdrop/DragGhostLayer'
import { DropZoneRegistry } from '@/components/dragdrop/DropZoneRegistry'
import { GameSession } from '@/components/useGameSession'
import { AccessibleCard, GameController, PileRef } from '@/engine/gameTypes'
import { Card } from '@/engine/types'

import { peelInAir } from './inAirRun'
import { MoveInfo } from './undoTypes'
import { FlightConcurrency } from './useFlightConcurrency'
import { PendingFlights, usePendingFlights } from './usePendingFlights'

export interface MoveOptions {
  /** An auto-played card (the cascade's or the finish's, see firePlay): not a player decision, so it never arms the cascade or starts
   * the finish. It still counts as a move, so Auto-Move only saves taps, and is its own undo step. */
  silent?: boolean
  /** A tapped run's cards still flying in to `from` (inAirRun.ts): `flight` carries only the cards on the board, and each piece goes
   * on from mid-air in a flight of its own, landing on top of them. */
  inAir?: Card[][]
}

/** queueFlight and clearPendingFlights are usePendingFlights' own, for the screen's draw, its undo and its new deals. */
export interface CardMoves extends PendingFlights {
  /** The tail of every move, whichever triggered it (a tap, a drag's drop, an auto-play): commits it, then marks its destination as
   * landing and queues the ghost to fly there. False, with nothing changed, when the move is refused. The caller has claimed the
   * flight (startFlights) and settles it, and hides the ghost, on a refusal. */
  completeMove: (from: PileRef, to: PileRef, count: number, anchorCardId: string, flight: DragFlightHandle, opts?: MoveOptions) => boolean
  /** Plays one card to a foundation for the cascade or the finish. Resolves once the move is COMMITTED (true) or refused (false), not
   * when it lands, which is what lets them send the next card while this one is still flying. */
  firePlay: (entry: AccessibleCard, to: PileRef, stillWanted?: () => boolean) => Promise<boolean>
  /** A drag let go at a screen point (a waste, reserve, freecell or foundation card): hit-tests it, then completes the move. A
   * column's drag knows its target already (useColumnHandlers' onDrop). False sends the ghost back. */
  attemptDrop: (from: PileRef, count: number, absoluteX: number, absoluteY: number, anchorCardId: string, flight: DragFlightHandle) => Promise<boolean>
}

/**
 * How a move is made in the games that build foundations (Klondike, Canfield, Forty Thieves, Yukon, FreeCell): from a tap, a drop or
 * an auto-play to the committed board, its undo entry and its flight. Golf and TriPeaks play onto their waste instead (useWasteMoves).
 *
 * Every read of the board goes through stateRef.current and every write through commitState (see its own doc comment), never the
 * render closure's `state`: two actions can be triggered back to back before React re-renders (PATTERN_OVERLAP_GATE), and each must
 * build its own tryMove on top of whatever the OTHER's commitState just did, not the same stale board both closures captured.
 *
 * Every flight is claimed (startFlights) before the first await, so undo, the only thing that waits for activeFlightCountRef to hit 0,
 * sees the move as in flight for its whole duration. Undo holds full mutual exclusion, so a move is refused while one runs, and
 * given up if one started across its own await.
 */
export function useCardMoves<TState>({
  flights,
  controller,
  resolvePile,
  pushUndo,
  session,
  checkWin,
  onPlayerMove,
  isCascadeArmed,
  ghost,
  dropZones,
  cardWidth,
  dealTokenRef,
  slotView
}: {
  flights: FlightConcurrency<TState>
  /** The deal's own controller, read as each move is made: some games replace it with every deal. */
  controller: () => Pick<GameController<TState>, 'tryMove'>
  /** A pile's cards on the board given, bottom to top, or null for one this game doesn't have. */
  resolvePile: (ref: PileRef, state: TState) => Card[] | null
  /** Pushes the move's undo entry: the board right before it. */
  pushUndo: (prev: TState, move: MoveInfo) => void
  session: Pick<GameSession, 'registerMove'>
  checkWin: (state: TState) => void
  /** Runs after each move of the PLAYER's, never a silent one: where the screen tells its cascade and its finish. */
  onPlayerMove: (from: PileRef, to: PileRef) => void
  /** Whether the cascade still wants the card it sent (useAutoFoundationCascade's isArmed). The finish passes firePlay its own check. */
  isCascadeArmed: () => boolean
  ghost: DragGhostController
  dropZones: DropZoneRegistry
  cardWidth: number
  dealTokenRef: RefObject<number>
  slotView: (pile: PileRef) => ViewInstance | null
}): CardMoves {
  const { stateRef, commitState, beginFlying, shrinkLanding, startFlights, settleFlight, undoBusyRef } = flights
  const { queueFlight, clearPendingFlights } = usePendingFlights({ flights, ghost, dealTokenRef, slotView })

  function applyMove(from: PileRef, to: PileRef, count: number, anchorCardId: string, opts?: MoveOptions): boolean {
    const current = stateRef.current
    if (!current) return false
    // The card flying is the card the player tapped or grabbed (or the auto-play chose); tryMove only knows positions, so if
    // the board moved on since (an auto-play took that very card between the tap and now) it would move whatever now sits
    // there, under a ghost of a different card. Refuse instead.
    const sourcePile = resolvePile(from, current)
    if (sourcePile?.[sourcePile.length - count]?.id !== anchorCardId) return false
    const result = controller().tryMove(current, { from, to, count })
    if (!result) return false
    // A silent auto-play is its own undo step too (the board right before it), so the player can take a cascade back one card at a
    // time and stop exactly where they want.
    pushUndo(current, { from, to, count, anchorCardId })
    commitState(result)
    // Every move counts, the player's or an auto-play's: Auto-Move only saves taps, never score.
    session.registerMove(runMove({ from, to, count }))
    checkWin(result)
    // Only the player's own play of a card to a foundation starts the cascade; any other move of theirs stops it, so a card it
    // uncovers is theirs to find and play. The finish follows any move of theirs that leaves the board solved, except one taking a
    // card back off a foundation (see useAutoFinish).
    if (!opts?.silent) onPlayerMove(from, to)
    return true
  }

  function completeMove(from: PileRef, to: PileRef, count: number, anchorCardId: string, flight: DragFlightHandle, opts?: MoveOptions): boolean {
    if (!applyMove(from, to, count, anchorCardId, opts)) return false
    const gen = dealTokenRef.current
    const inAirCount = (opts?.inAir ?? []).reduce((n, piece) => n + piece.length, 0)
    queueFlight({ cardId: anchorCardId, to, gen, flyingId: beginFlying(to, count - inAirCount), flight })
    if (inAirCount > 0) {
      // Out of `from`'s landing count, so the cards left there show at once.
      shrinkLanding(from, inAirCount)
      const pieces = peelInAir(ghost, opts?.inAir ?? [], cardWidth)
      startFlights(pieces.length)
      for (const p of pieces) queueFlight({ cardId: p.anchorCardId, to, gen, flyingId: beginFlying(to, p.count), flight: p.flight })
    }
    return true
  }

  // Mirrors a tap (useTapToMove), but there's no tap event to supply an origin: it has to measure the card's current position itself,
  // and that await is a gap before its move is applied. Guard against something else changing the board during it by snapshotting
  // stateRef before and bailing if it no longer matches after. `stillWanted` is re-checked there too: whichever automation sent this
  // card, the cascade (the default) or the finish (its isAllowed, which useAutoFinish passes), may have been ended meanwhile by the
  // player's move elsewhere, an undo or a new deal.
  async function firePlay(entry: AccessibleCard, to: PileRef, stillWanted: () => boolean = isCascadeArmed): Promise<boolean> {
    startFlights(1)
    const stateAtStart = stateRef.current
    const origin = await ghost.cardRegistry.measure(entry.card.id)
    if (!origin || stateRef.current !== stateAtStart || undoBusyRef.current || !stillWanted()) {
      settleFlight()
      return false
    }
    const flight = ghost.show({ cards: [entry.card], offsetStep: 0, cardWidth }, { x: origin.x, y: origin.y })
    if (!completeMove(entry.ref, to, 1, entry.card.id, flight, { silent: true })) {
      flight.hide()
      settleFlight()
      return false
    }
    return true
  }

  // Refused outright while an undo runs: the drag's own ghost, already on screen, just snaps back, as with no legal target.
  async function attemptDrop(from: PileRef, count: number, absoluteX: number, absoluteY: number, anchorCardId: string, flight: DragFlightHandle): Promise<boolean> {
    if (undoBusyRef.current) return false
    startFlights(1)
    const target = await dropZones.hitTest(absoluteX, absoluteY)
    if (!target || undoBusyRef.current) {
      settleFlight()
      return false
    }
    if (!completeMove(from, target, count, anchorCardId, flight)) {
      settleFlight()
      return false
    }
    return true
  }

  return { completeMove, firePlay, attemptDrop, queueFlight, clearPendingFlights }
}
