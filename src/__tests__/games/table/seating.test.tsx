import { renderHook } from '@testing-library/react-native'

import { useFaceToFace } from '@/games/table/TableChrome'
import { games } from '@/pack'

// Where 2 Player's two people sit (Jay, 2026-11-07: face to face only on a phone or tablet, natively or in its browser): at a computer
// (the shell's useAtComputer, a stand-in here) side by side, in the setup screen (every two-player game's sideBySideAtComputer) and at
// the table, where player 2's side is drawn upright and the result cards sit side by side (useFaceToFace).
let mockAtComputer = false
jest.mock('@tastic/shell', () => ({ ...jest.requireActual('@tastic/shell'), useAtComputer: () => mockAtComputer }))

afterEach(() => {
  mockAtComputer = false
})

describe('useFaceToFace', () => {
  it('turns player 2 to face them in 2 Player on a phone or tablet', async () => {
    expect((await renderHook(() => useFaceToFace(true))).result.current).toBe(true)
  })

  it('keeps player 2 upright at a computer', async () => {
    mockAtComputer = true
    expect((await renderHook(() => useFaceToFace(true))).result.current).toBe(false)
  })

  it('never turns anything against the CPU', async () => {
    expect((await renderHook(() => useFaceToFace(false))).result.current).toBe(false)
    mockAtComputer = true
    expect((await renderHook(() => useFaceToFace(false))).result.current).toBe(false)
  })
})

const REAL_TIME = ['ratslap', 'slapjack', 'speed']
const PASSED_AROUND = ['fourcrowns', 'crazyeights']

describe("the setup screen's seating", () => {
  it('offers Player in every two-player game', () => {
    const twoPlayer = games.filter((game) => game.seatTwo?.includes('person'))
    expect(twoPlayer.map((game) => game.id)).toEqual([...REAL_TIME, 'war', 'sixcardgolf', 'trash', 'ginrummy', 'fourcrowns', 'crazyeights'])
  })

  // RatSlap, Slapjack and Speed are played in real time, and a computer has one mouse, so two people can't both slap or
  // play at once there: the shell offers only the CPU at a computer (peopleNeedTouch; its loadoutSeats test covers it).
  it('marks the real-time games as needing a touch screen for two people, and only them', () => {
    expect(games.filter((game) => game.peopleNeedTouch).map((game) => game.id)).toEqual(REAL_TIME)
  })

  // Four Crowns and Crazy Eights hand the phone round: one setup page for up to four, people and CPUs together.
  it('keeps the passed-around games on one page for up to four, CPUs beside the people', () => {
    for (const id of PASSED_AROUND) {
      const game = games.find((g) => g.id === id)
      expect(game).toMatchObject({ passedAround: true, maxPlayers: 4, partyCpus: true })
      expect(game?.sideBySideAtComputer).toBeUndefined()
      expect(game?.sideBySideWhenWide).toBeUndefined()
    }
  })

  it('sits side by side at a computer in every other game that offers Player there', () => {
    for (const game of games.filter((g) => g.seatTwo?.includes('person') && !REAL_TIME.includes(g.id) && !PASSED_AROUND.includes(g.id))) expect(game.sideBySideAtComputer).toBe(true)
  })
})
