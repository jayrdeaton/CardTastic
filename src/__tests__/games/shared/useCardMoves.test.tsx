import type { ViewInstance } from '@tastic/hud/chrome'
import { act, renderHook } from '@testing-library/react-native'
import { useRef } from 'react'

import { DragFlightHandle, DragGhostController } from '@/components/dragdrop/DragGhostLayer'
import { DropZoneRegistry } from '@/components/dragdrop/DropZoneRegistry'
import { AccessibleCard, Move, PileRef } from '@/engine/gameTypes'
import { Card } from '@/engine/types'
import { useCardMoves } from '@/games/shared/useCardMoves'
import { useFlightConcurrency } from '@/games/shared/useFlightConcurrency'

// The race guards every foundation game's moves lean on, against a stand-in game of plain columns where any card may go anywhere:
// what refuses a move here is only ever a guard. A ghost lands, and a measurement or a hit test answers, only when a test says so.

type Board = Card[][]
interface Point {
  x: number
  y: number
}

const card = (id: string) => ({ id }) as Card
const ids = (board: Board | null) => board?.map((column) => column.map((c) => c.id))
const column = (index: number): PileRef => ({ zone: 'tableau', index })
const FOUNDATION: PileRef = { zone: 'foundation', index: 2 }

function tryMove(board: Board, { from, to, count }: Move): Board | null {
  const source = board[from.index]
  if (source.length < count) return null
  return board.map((cards, i) => (i === from.index ? cards.slice(0, -count) : i === to.index ? [...cards, ...source.slice(-count)] : cards))
}

/** A promise a test settles itself. */
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

async function setup(board: Board) {
  const flight = { hide: jest.fn(), flyTo: jest.fn() }
  const handle = flight as unknown as DragFlightHandle
  const measure = jest.fn((_cardId: string): Promise<Point | null> => Promise.resolve({ x: 1, y: 2 }))
  const show = jest.fn(() => handle)
  const hitTest = jest.fn((_x: number, _y: number): Promise<PileRef | null> => Promise.resolve(column(1)))
  const undo: string[] = []
  const registerMove = jest.fn()
  const onPlayerMove = jest.fn()
  const armed = { current: true }
  const slot = { measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => cb(70, 80, 40, 60) } as unknown as ViewInstance

  const { result } = await renderHook(() => {
    const flights = useFlightConcurrency<Board>()
    const dealTokenRef = useRef(0)
    const moves = useCardMoves<Board>({
      flights,
      controller: () => ({ tryMove }),
      resolvePile: (ref, s) => s[ref.index] ?? null,
      pushUndo: (_prev, move) => undo.push(move.anchorCardId),
      session: { registerMove },
      checkWin: () => {},
      onPlayerMove,
      isCascadeArmed: () => armed.current,
      ghost: { show, cardRegistry: { measure } } as unknown as DragGhostController,
      dropZones: { hitTest } as unknown as DropZoneRegistry,
      cardWidth: 50,
      dealTokenRef,
      slotView: (pile) => (pile.zone === 'foundation' ? slot : null)
    })
    return { flights, moves, dealTokenRef }
  })
  const current = () => result.current
  await act(async () => current().flights.commitState(board))
  const claimed = () => current().flights.activeFlightCountRef.current
  return { current, claimed, handle, flight, measure, show, hitTest, undo, registerMove, onPlayerMove, armed }
}

const entry = (index: number, id: string): AccessibleCard => ({ ref: column(index), card: card(id) })

describe('useCardMoves - completeMove', () => {
  it('refuses a move whose card is no longer where it was grabbed, instead of moving whatever is there now', async () => {
    const t = await setup([[card('a'), card('b')], [], []])
    let first = false
    let second = true
    await act(async () => {
      const { completeMove } = t.current().moves
      first = completeMove(column(0), column(2), 1, 'b', t.handle)
      second = completeMove(column(0), column(1), 1, 'b', t.handle) // 'a' is on top now
    })
    expect([first, second]).toEqual([true, false])
    expect(ids(t.current().flights.state)).toEqual([['a'], [], ['b']])
    expect(t.undo).toEqual(['b'])
    expect(t.registerMove).toHaveBeenCalledTimes(1)
  })

  it('builds a second move in the same tick on the board the first one left, not on the one both closures saw', async () => {
    const t = await setup([[card('a')], [card('b')], []])
    await act(async () => {
      const { completeMove } = t.current().moves
      completeMove(column(0), column(2), 1, 'a', t.handle)
      completeMove(column(1), column(2), 1, 'b', t.handle)
    })
    expect(ids(t.current().flights.state)).toEqual([[], [], ['a', 'b']])
    expect(t.flight.flyTo).toHaveBeenCalledTimes(2) // neither pending flight clobbered the other
  })
})

describe('useCardMoves - firePlay', () => {
  it('commits and counts, but never as a move of the player', async () => {
    const t = await setup([[card('a')], [], []])
    let played = false
    await act(async () => {
      t.current().flights.startFlights(1)
      t.current().moves.completeMove(column(0), column(1), 1, 'a', t.handle)
    })
    expect(t.onPlayerMove).toHaveBeenCalledWith(column(0), column(1))
    t.onPlayerMove.mockClear()
    await act(async () => {
      played = await t.current().moves.firePlay(entry(1, 'a'), FOUNDATION)
    })
    expect(played).toBe(true)
    expect(ids(t.current().flights.state)).toEqual([[], [], ['a']])
    expect(t.registerMove).toHaveBeenCalledTimes(2)
    expect(t.onPlayerMove).not.toHaveBeenCalled()
  })

  // What can change while the card is being measured, each of which must stop it.
  type Rig = Awaited<ReturnType<typeof setup>>
  const interruptions: [string, (t: Rig) => void][] = [
    ['the board changes', (t) => t.current().flights.commitState([[card('a')], [card('new')], []])],
    ['the cascade that sent it is disarmed', (t) => (t.armed.current = false)],
    ['an undo starts', (t) => (t.current().flights.undoBusyRef.current = true)]
  ]
  it.each(interruptions)('gives the card up when %s while it is being measured', async (_name, interrupt) => {
    const t = await setup([[card('a')], [], []])
    const origin = deferred<Point | null>()
    t.measure.mockReturnValueOnce(origin.promise)
    let played: boolean | null = null
    await act(async () => {
      void t
        .current()
        .moves.firePlay(entry(0, 'a'), FOUNDATION)
        .then((result) => (played = result))
    })
    expect(t.claimed()).toBe(1) // claimed before the await, so an undo waits for it
    await act(async () => interrupt(t))
    await act(async () => origin.resolve({ x: 1, y: 2 }))
    expect(played).toBe(false)
    expect(t.show).not.toHaveBeenCalled()
    expect(t.undo).toEqual([])
    expect(t.claimed()).toBe(0)
  })

  it("asks the finish's own check, not the cascade's, when it is given one", async () => {
    const t = await setup([[card('a')], [], []])
    t.armed.current = false
    let played = false
    await act(async () => {
      played = await t.current().moves.firePlay(entry(0, 'a'), FOUNDATION, () => true)
    })
    expect(played).toBe(true)
  })
})

describe('useCardMoves - attemptDrop', () => {
  it('is refused outright while an undo runs, claiming nothing', async () => {
    const t = await setup([[card('a')], [], []])
    t.current().flights.undoBusyRef.current = true
    let dropped = true
    await act(async () => {
      dropped = await t.current().moves.attemptDrop(column(0), 1, 5, 5, 'a', t.handle)
    })
    expect(dropped).toBe(false)
    expect(t.hitTest).not.toHaveBeenCalled()
    expect(t.claimed()).toBe(0)
  })

  it('is given up when an undo starts during its hit test', async () => {
    const t = await setup([[card('a')], [], []])
    const target = deferred<PileRef | null>()
    t.hitTest.mockReturnValueOnce(target.promise)
    let dropped: boolean | null = null
    await act(async () => {
      void t
        .current()
        .moves.attemptDrop(column(0), 1, 5, 5, 'a', t.handle)
        .then((result) => (dropped = result))
    })
    expect(t.claimed()).toBe(1)
    t.current().flights.undoBusyRef.current = true
    await act(async () => target.resolve(column(1)))
    expect(dropped).toBe(false)
    expect(ids(t.current().flights.state)).toEqual([['a'], [], []])
    expect(t.claimed()).toBe(0)
  })
})

describe('useCardMoves - landing', () => {
  const move = (t: Awaited<ReturnType<typeof setup>>, to: PileRef) =>
    act(async () => {
      t.current().flights.startFlights(1)
      t.current().moves.completeMove(column(0), to, 1, 'a', t.handle)
    })

  it('drops a flight whose deal was replaced while its landing spot was being measured', async () => {
    const t = await setup([[card('a')], [], []])
    const spot = deferred<Point | null>()
    t.measure.mockReturnValueOnce(spot.promise)
    await move(t, column(1))
    t.current().dealTokenRef.current++
    await act(async () => spot.resolve({ x: 9, y: 9 }))
    expect(t.flight.flyTo).not.toHaveBeenCalled()
    expect(t.flight.hide).toHaveBeenCalledTimes(1)
    expect(t.current().flights.flying).toEqual([])
    expect(t.claimed()).toBe(0)
  })

  it("flies to the pile's own slot when the card itself can't be found, and stays claimed until it lands", async () => {
    const t = await setup([[card('a')], [], []])
    t.measure.mockResolvedValue(null)
    await move(t, FOUNDATION)
    expect(t.flight.flyTo).toHaveBeenCalledWith(70, 80, expect.any(Function))
    expect(t.current().flights.isLanding(FOUNDATION)).toBe(true)
    expect(t.claimed()).toBe(1)
    await act(async () => t.flight.flyTo.mock.calls[0][2]())
    expect(t.current().flights.isLanding(FOUNDATION)).toBe(false)
    expect(t.claimed()).toBe(0)
  })
})
