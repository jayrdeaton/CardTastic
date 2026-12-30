import type { ViewInstance } from '@tastic/hud/chrome'
import { RefObject, useEffect, useRef } from 'react'

import { measureView } from '@/components/dealing/measureView'
import { DragFlightHandle, DragGhostController } from '@/components/dragdrop/DragGhostLayer'
import { PileRef } from '@/engine/gameTypes'

import { FlightConcurrency } from './useFlightConcurrency'

/** One flight whose move has committed, waiting for the render that puts its card at its destination. */
export interface PendingFlight {
  /** The card whose registered view it lands on: a run's head card. */
  cardId: string
  /** The pile the card is headed for. */
  to: PileRef
  /** dealTokenRef's value when it was queued: a New Game tapped mid-flight must not land it on the new deal (card ids are
   * shuffle-independent and reused across deals, see engine/deck.ts). */
  gen: number
  /** Its own `flying` entry, to remove exactly that one once it lands. */
  flyingId: number
  /** The ghost already on screen, from whichever call site queued it. */
  flight: DragFlightHandle
}

export interface PendingFlights {
  /** Queues a flight to land once the board just committed has rendered. Call it in the same synchronous stretch as the commit. */
  queueFlight: (flight: PendingFlight) => void
  /** Drops every waiting flight: for a new deal or a restore, beside useFlightConcurrency's reset(). */
  clearPendingFlights: () => void
}

/**
 * The flights waiting for their commit, and the effect that lands them: a move's (useCardMoves' completeMove, useWasteMoves) and each
 * screen's own draw and undo.
 *
 * A list, not a single slot, since flights overlap (PATTERN_OVERLAP_GATE): two queued in the same commit would otherwise clobber
 * each other, permanently stranding whichever one lost.
 *
 * Landing is deferred to a [state]-keyed effect because measuring CardRegistry right after the commit would find the still-mounted
 * SOURCE card (the destination card's own registration effect hasn't run yet), so the ghost would fly a near-zero distance back to
 * roughly where it started, indistinguishable from a snap.
 */
export function usePendingFlights<TState>({
  flights,
  ghost,
  dealTokenRef,
  slotView
}: {
  flights: Pick<FlightConcurrency<TState>, 'state' | 'endFlying' | 'settleFlight'>
  ghost: Pick<DragGhostController, 'cardRegistry'>
  dealTokenRef: RefObject<number>
  /** The pile's own card-sized container (always there, whatever card it shows), or null for a pile that has none: a column's card
   * position depends on its fan. */
  slotView: (pile: PileRef) => ViewInstance | null
}): PendingFlights {
  const { state, endFlying, settleFlight } = flights
  const pendingFlightRef = useRef<PendingFlight[]>([])

  useEffect(() => {
    if (pendingFlightRef.current.length === 0 || !state) return
    const pending = pendingFlightRef.current
    pendingFlightRef.current = []
    pending.forEach((p) => {
      ;(async () => {
        // The stock's cards are never registered, so a card going back to it (an undone draw) flies to its container. Anywhere else
        // the card's registered view is the usual landing spot, but if it can't be found (a foundation card buried under a later
        // arrival, a waste card already covered by the next draw) the pile's container is always there: fly to that rather than
        // hiding the ghost and letting the card simply appear. A column has none, so that one still falls through to the hide.
        const landed = p.to.zone === 'stock' ? await measureView(slotView(p.to)) : ((await ghost.cardRegistry.measure(p.cardId)) ?? (await measureView(slotView(p.to))))
        // A new game can start while the measurement above is in flight (tapping New Game mid auto-play). `landed`, if it resolved at
        // all, would then be an unrelated card in the NEW deal, so drop this flight instead of landing on a nonsensical position.
        if (dealTokenRef.current !== p.gen || !landed) {
          p.flight.hide()
          endFlying(p.flyingId)
          settleFlight()
          return
        }
        p.flight.flyTo(landed.x, landed.y, () => {
          endFlying(p.flyingId)
          settleFlight()
        })
      })()
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])

  return {
    queueFlight(flight) {
      pendingFlightRef.current.push(flight)
    },
    clearPendingFlights() {
      pendingFlightRef.current = []
    }
  }
}
