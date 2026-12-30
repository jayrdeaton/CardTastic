import { runMove } from '@tastic/cardtastic-engine'
import type { ViewInstance } from '@tastic/hud/chrome'
import { RefObject } from 'react'

import { measureView } from '@/components/dealing/measureView'
import { DragFlightHandle, DragGhostController } from '@/components/dragdrop/DragGhostLayer'
import type { UndoRequestOptions } from '@/components/undoHold'
import { useCardSoundEffects } from '@/components/useCardSounds'
import { GameSession } from '@/components/useGameSession'
import { GameController, PileRef } from '@/engine/gameTypes'
import { top } from '@/engine/pile'
import { Card } from '@/engine/types'

import { MoveInfo, UndoEntry } from './undoTypes'
import { FlightConcurrency, UndoGate } from './useFlightConcurrency'
import { PendingFlights, usePendingFlights } from './usePendingFlights'
import { SetUndoStack } from './useUndoStack'

const STOCK: PileRef = { zone: 'stock', index: 0 }
const WASTE: PileRef = { zone: 'waste', index: 0 }

export interface WasteMoves {
  /** The tail of every move, a tap's or a drop's: commits it, then marks the waste as landing and queues the ghost to fly there.
   * False, with nothing changed, when the move is refused: the caller settles the flight it claimed. */
  completeMove: (from: PileRef, to: PileRef, anchorCardId: string, flight: DragFlightHandle) => boolean
  handleDrawStock: () => Promise<void>
  /** One undo per call, see useFlightConcurrency's runUndo. */
  handleUndo: (opts?: UndoRequestOptions) => Promise<boolean>
  /** For a new deal or a restore (usePendingFlights). */
  clearPendingFlights: PendingFlights['clearPendingFlights']
}

/**
 * How a move, a draw and an undo are made in the two games that play every card onto the waste (Golf, TriPeaks): always one card,
 * always face up, from the board or the stock onto the one build pile, so an undo always takes the waste's top card back. No
 * auto-play, no recycle, and the win is derived from the board (useDerivedWinCheck), so there is nothing here to tell of a move. The
 * games that build foundations use useCardMoves.
 *
 * Every read of the board goes through stateRef.current and every write through commitState (see its own doc comment), never the
 * render closure's `state`: two actions can be triggered back to back before React re-renders (PATTERN_OVERLAP_GATE), and each must
 * build its own move on top of whatever the OTHER's commitState just did, not the same stale board both closures captured (rapid taps
 * on the stock would draw the same card each time).
 */
export function useWasteMoves<TState extends { waste: Card[] }>({
  flights,
  controller,
  resolvePile,
  undoStackRef,
  setUndoStack,
  session,
  won,
  stopWin,
  ghost,
  cardWidth,
  dealTokenRef,
  stockViewRef,
  wasteViewRef
}: {
  flights: FlightConcurrency<TState>
  controller: Pick<GameController<TState>, 'tryMove' | 'drawStock'>
  /** A pile's cards on the board given, bottom to top, or null for one this game doesn't have. */
  resolvePile: (ref: PileRef, state: TState) => Card[] | null
  undoStackRef: RefObject<UndoEntry<TState, MoveInfo>[]>
  setUndoStack: SetUndoStack<UndoEntry<TState, MoveInfo>>
  session: Pick<GameSession, 'registerMove' | 'registerUndo'>
  won: boolean
  /** Ends the win's own animations: an undo of the winning move is starting. */
  stopWin: () => void
  ghost: DragGhostController
  cardWidth: number
  dealTokenRef: RefObject<number>
  stockViewRef: RefObject<ViewInstance | null>
  wasteViewRef: RefObject<ViewInstance | null>
}): WasteMoves {
  const { stateRef, commitState, beginFlying, startFlights, settleFlight, undoBusyRef, runUndo } = flights
  const { playCardSound, hapticCard } = useCardSoundEffects()
  const { queueFlight, clearPendingFlights } = usePendingFlights({ flights, ghost, dealTokenRef, slotView: (pile) => (pile.zone === 'stock' ? stockViewRef.current : pile.zone === 'waste' ? wasteViewRef.current : null) })

  function pushUndo(prev: TState, move: MoveInfo) {
    setUndoStack((stack) => [...stack, { state: prev, move }])
  }

  function applyMove(from: PileRef, to: PileRef, anchorCardId: string): boolean {
    const current = stateRef.current
    if (!current) return false
    // The card flying is the card the player tapped or grabbed; tryMove only knows positions, so if that card has gone since (a second
    // tap on it before the board redrew) it would play the one under it, and record it under the first card's id, which its undo then
    // can't find to fly back. Refuse instead (useCardMoves' own check).
    if (top(resolvePile(from, current) ?? [])?.id !== anchorCardId) return false
    const result = controller.tryMove(current, { from, to, count: 1 })
    if (!result) return false
    pushUndo(current, { from, to, count: 1, anchorCardId })
    commitState(result)
    session.registerMove(runMove({ from, to, count: 1 }))
    return true
  }

  function completeMove(from: PileRef, to: PileRef, anchorCardId: string, flight: DragFlightHandle): boolean {
    if (!applyMove(from, to, anchorCardId)) return false
    const flyingId = beginFlying(to, 1)
    queueFlight({ cardId: anchorCardId, to, gen: dealTokenRef.current, flyingId, flight })
    return true
  }

  async function handleDrawStock() {
    const current = stateRef.current
    if (won || !current) return
    if (undoBusyRef.current) return // see PATTERN_OVERLAP_GATE - undo still holds full exclusion
    const result = controller.drawStock!(current)
    if (!result) return
    startFlights(1)
    session.registerMove('d')

    // drawStock never returns a result with an unchanged waste: neither game recycles (see their rules.ts), so a successful draw
    // always means a real drawn card.
    const drawnCard = top(result.waste)!
    const move: MoveInfo = { from: STOCK, to: WASTE, count: 1, anchorCardId: drawnCard.id }

    const origin = await measureView(stockViewRef.current)
    if (!origin) {
      pushUndo(current, move)
      commitState(result)
      settleFlight()
      return
    }

    playCardSound()
    const flight = ghost.show({ cards: [drawnCard], offsetStep: 0, cardWidth }, { x: origin.x, y: origin.y })
    const flyingId = beginFlying(WASTE, 1)

    pushUndo(current, move)
    commitState(result)
    queueFlight({ cardId: drawnCard.id, to: WASTE, gen: dealTokenRef.current, flyingId, flight })
  }

  function handleUndo(opts?: UndoRequestOptions) {
    return runUndo(undoGate, revertTopUndo, opts)
  }

  // Every undo takes the waste's top card back where it came from, and nothing an undo does lands on the waste, so undos never wait
  // for each other here.
  function undoGate(): UndoGate {
    if (undoStackRef.current.length === 0 || !stateRef.current) return null
    return { takesFrom: [WASTE] }
  }

  // The forward flight in reverse: the card being undone is still on top of the waste, so measure that real position before reverting
  // (usePendingFlights can only measure a DESTINATION, once it's committed and re-rendered), then revert and fly the ghost back to
  // `move.from`: the stock for an undone draw, else the board, where a TriPeaks card is always exposed again (its children were gone
  // before it was ever moved), so registered.
  async function revertTopUndo() {
    // Reads the stack and the board via their refs, not the closure: undos can run back to back before React re-renders.
    const current = stateRef.current
    const entry = undoStackRef.current[undoStackRef.current.length - 1]
    if (!current || !entry) return
    startFlights(1)
    // Undo only ever moves backward into an earlier, necessarily-not-won state (won is a terminal condition), so any undo reachable
    // while won must be undoing the winning move itself: stop the bouncing win cascade at once instead of leaving it over a board
    // that has already reverted underneath it, and the sweep of the leftover stock onto the waste (useWinStockSweep) if it is still
    // dealing: its cards go back to the stock with the board. `won`, derived from the state, clears itself on the next render.
    if (won) stopWin()
    const { move, state: prevState } = entry
    const movingCard = top(current.waste)
    // Once the win is revealed, the winning card's DraggableCard is unmounted (the screens' wasteTopCard), so it has no CardRegistry
    // entry: fall back to the waste slot's own view, rather than a lookup that would return null and skip the flight (the card would
    // just reappear in its place).
    const origin = movingCard && movingCard.id === move.anchorCardId ? ((await ghost.cardRegistry.measure(move.anchorCardId)) ?? (await measureView(wasteViewRef.current))) : null

    setUndoStack((stack) => stack.slice(0, -1))
    session.registerUndo()

    if (origin && movingCard) {
      playCardSound()
      hapticCard()
      const flight = ghost.show({ cards: [movingCard], offsetStep: 0, cardWidth }, { x: origin.x, y: origin.y })
      const flyingId = beginFlying(move.from, 1)
      commitState(prevState)
      queueFlight({ cardId: move.anchorCardId, to: move.from, gen: dealTokenRef.current, flyingId, flight })
    } else {
      commitState(prevState)
      settleFlight()
    }
  }

  return { completeMove, handleDrawStock, handleUndo, clearPendingFlights }
}
