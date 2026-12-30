import type { ViewInstance } from '@tastic/hud/chrome'
import { act, renderHook } from '@testing-library/react-native'
import { useRef } from 'react'

import { DragFlightHandle, DragGhostController } from '@/components/dragdrop/DragGhostLayer'
import { Card } from '@/engine/types'
import { MoveInfo, UndoEntry } from '@/games/shared/undoTypes'
import { useFlightConcurrency } from '@/games/shared/useFlightConcurrency'
import { useUndoStack } from '@/games/shared/useUndoStack'
import { useWasteMoves } from '@/games/shared/useWasteMoves'

// Golf's and TriPeaks' moves, against a stand-in game with a stock, a waste and one column, where any card may be played. Both screens' own tests play them for
// real; here is only what must hold while cards are still in the air.

interface Board {
  column: Card[]
  stock: Card[]
  waste: Card[]
}

const card = (id: string) => ({ id }) as Card
const ids = (cards: Card[] | undefined) => cards?.map((c) => c.id)
const slot = { measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => cb(10, 20, 40, 60) } as unknown as ViewInstance

function drawStock({ column, stock, waste }: Board): Board | null {
  if (stock.length === 0) return null
  return { column, stock: stock.slice(0, -1), waste: [...waste, stock[stock.length - 1]] }
}

function tryMove({ column, stock, waste }: Board): Board | null {
  if (column.length === 0) return null
  return { column: column.slice(0, -1), stock, waste: [...waste, column[column.length - 1]] }
}

async function setup(won = false) {
  const flight = { hide: jest.fn(), flyTo: jest.fn() }
  const session = { registerMove: jest.fn(), registerUndo: jest.fn() }
  const stopWin = jest.fn()
  const { result } = await renderHook(() => {
    const flights = useFlightConcurrency<Board>()
    const [undoStack, setUndoStack, undoStackRef] = useUndoStack<UndoEntry<Board, MoveInfo>>()
    const moves = useWasteMoves<Board>({
      flights,
      controller: { tryMove, drawStock },
      resolvePile: (ref, s) => (ref.zone === 'tableau' ? s.column : s.waste),
      undoStackRef,
      setUndoStack,
      session,
      won,
      stopWin,
      ghost: { show: () => flight as unknown as DragFlightHandle, cardRegistry: { measure: () => Promise.resolve({ x: 1, y: 2 }) } } as unknown as DragGhostController,
      cardWidth: 50,
      dealTokenRef: useRef(0),
      stockViewRef: useRef(slot),
      wasteViewRef: useRef(slot)
    })
    return { flights, moves, undoStack }
  })
  const current = () => result.current
  const landAll = () => act(async () => flight.flyTo.mock.calls.splice(0).forEach(([, , onArrived]) => onArrived()))
  await act(async () => current().flights.commitState({ column: [card('under'), card('tapped')], stock: [card('a'), card('b'), card('c')], waste: [card('start')] }))
  return { current, landAll, flight, session, stopWin }
}

describe('useWasteMoves', () => {
  it("refuses a second tap's move once the card it was on is gone, instead of playing the one under it", async () => {
    const t = await setup()
    const flight = t.flight as unknown as DragFlightHandle
    const outcomes: boolean[] = []
    await act(async () => {
      const { completeMove } = t.current().moves
      for (let tap = 0; tap < 2; tap++) outcomes.push(completeMove({ zone: 'tableau', index: 0 }, { zone: 'waste', index: 0 }, 'tapped', flight))
    })
    expect(outcomes).toEqual([true, false])
    expect(ids(t.current().flights.state?.column)).toEqual(['under'])
    expect(t.current().undoStack.map((entry) => entry.move.anchorCardId)).toEqual(['tapped'])
    expect(t.session.registerMove).toHaveBeenCalledTimes(1)
  })

  it('draws the next card while the last one is still in the air, and an undo takes back only the newest', async () => {
    const t = await setup()
    await act(async () => t.current().moves.handleDrawStock())
    await act(async () => t.current().moves.handleDrawStock())
    expect(ids(t.current().flights.state?.waste)).toEqual(['start', 'c', 'b'])
    expect(t.session.registerMove.mock.calls).toEqual([['d'], ['d']])
    await t.landAll()

    await act(async () => {
      await t.current().moves.handleUndo()
    })
    expect(ids(t.current().flights.state?.waste)).toEqual(['start', 'c'])
    expect(t.current().undoStack).toHaveLength(1)
    // The card flies back to the stock's own slot: a card in the stock is never registered.
    expect(t.flight.flyTo).toHaveBeenLastCalledWith(10, 20, expect.any(Function))
    expect(t.session.registerUndo).toHaveBeenCalledTimes(1)
    expect(t.stopWin).not.toHaveBeenCalled()
  })

  it('refuses a draw while an undo is still flying back', async () => {
    const t = await setup()
    await act(async () => t.current().moves.handleDrawStock())
    await t.landAll()
    await act(async () => {
      await t.current().moves.handleUndo()
    })
    await act(async () => t.current().moves.handleDrawStock())
    expect(ids(t.current().flights.state?.waste)).toEqual(['start'])
    await t.landAll()
    await act(async () => t.current().moves.handleDrawStock())
    expect(ids(t.current().flights.state?.waste)).toEqual(['start', 'c'])
  })

  it('draws nothing on a won board', async () => {
    const t = await setup(true)
    await act(async () => t.current().moves.handleDrawStock())
    expect(ids(t.current().flights.state?.waste)).toEqual(['start'])
  })
})
