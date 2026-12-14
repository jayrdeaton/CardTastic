import { renderHook } from '@testing-library/react-native'

import { GUEST_PLAYER_ID } from '@/constants/player'
import { tableSeating, useTablePlayers } from '@/games/table/tablePlayers'

// Who sits at a table for up to four (Four Crowns, Crazy Eights): the shell's round, people first and then the CPUs (Jay,
// 2026-12-12), each person the profile their seat last picked (Guest in seat 1, Player N in any other), a lone CPU CPU and
// several numbered, every color the shell's party colors, and each person's results kept for whoever sat there.

const mockColors: Record<number, string> = { 1: '#e91e63', 2: '#2196f3', 3: '#4caf50', 4: '#ff9800' }
let mockLastSelected: Record<number, string | null> = { 1: null, 2: null, 3: null, 4: null }
const mockProfiles = [
  { id: 'dad', name: 'Dad', tag: 'D', color: '#000' },
  { id: 'kid', name: 'Kid', tag: '', color: '#000' }
]
const mockColorCalls: unknown[][] = []

jest.mock('@tastic/shell', () => ({
  usePartySeatColors: (seats: readonly number[], cpuSeats: readonly number[]) => {
    mockColorCalls.push([seats, cpuSeats])
    return { colors: Object.fromEntries(seats.map((seat) => [seat, mockColors[seat]])) }
  },
  useProfiles: () => ({ profiles: mockProfiles, lastSelected: mockLastSelected })
}))
jest.mock('@rific/auto-paper', () => ({ useAutoPaperTheme: () => ({ dark: true }) }))
jest.mock('@/components/theme', () => ({ previewCardBack: (color: string) => `muted ${color}` }))

beforeEach(() => {
  mockLastSelected = { 1: null, 2: null, 3: null, 4: null }
  mockColorCalls.length = 0
})

describe('tableSeating', () => {
  it("takes a party's seats and CPUs as committed", () => {
    expect(tableSeating({ mode: 'party', seats: [1, 2, 3, 4], cpuSeats: [3, 4] })).toEqual({ seats: [1, 2, 3, 4], cpuSeats: [3, 4] })
    expect(tableSeating({ mode: 'party', seats: [1, 2, 3] })).toEqual({ seats: [1, 2, 3], cpuSeats: [] })
  })

  it('seats two people, or one against the CPU, and a link plays the CPU', () => {
    expect(tableSeating({ mode: 'twoPlayer' })).toEqual({ seats: [1, 2], cpuSeats: [] })
    expect(tableSeating({ mode: 'vsCpu' })).toEqual({ seats: [1, 2], cpuSeats: [2] })
    expect(tableSeating({ mode: 'party' })).toEqual({ seats: [1, 2], cpuSeats: [2] })
  })
})

describe('useTablePlayers', () => {
  it('seats the people first, each as their profile or by number, then the CPUs numbered, in their party colors', async () => {
    mockLastSelected = { 1: 'dad', 2: null, 3: 'kid', 4: null }
    const round = { mode: 'party' as const, seats: [1, 2, 3, 4] as const, cpuSeats: [] as const }
    const { result } = await renderHook(() => useTablePlayers(round))
    expect(result.current).toEqual([
      { kind: 'person', seat: { name: 'Dad', tag: 'D', icon: 'account', color: 'muted #e91e63' }, statsId: 'dad' },
      { kind: 'person', seat: { name: 'Player 2', tag: null, icon: 'account', color: 'muted #2196f3' }, statsId: null },
      { kind: 'person', seat: { name: 'Kid', tag: null, icon: 'account', color: 'muted #4caf50' }, statsId: 'kid' },
      { kind: 'person', seat: { name: 'Player 4', tag: null, icon: 'account', color: 'muted #ff9800' }, statsId: null }
    ])
  })

  it("numbers several CPUs, never gives one a profile's name or results, and keeps Guest's results in seat 1", async () => {
    mockLastSelected = { 1: null, 2: 'kid', 3: 'dad', 4: null }
    const round = { mode: 'party' as const, seats: [1, 2, 3] as const, cpuSeats: [2, 3] as const }
    const { result } = await renderHook(() => useTablePlayers(round))
    expect(result.current.map((player) => [player.kind, player.seat.name, player.seat.icon, player.statsId])).toEqual([
      ['person', 'Guest', 'account', GUEST_PLAYER_ID],
      ['cpu', 'CPU 1', 'robot-outline', null],
      ['cpu', 'CPU 2', 'robot-outline', null]
    ])
    expect(mockColorCalls.at(-1)).toEqual([
      [1, 2, 3],
      [2, 3]
    ])
  })

  it('calls a lone CPU CPU', async () => {
    const { result } = await renderHook(() => useTablePlayers({ mode: 'vsCpu' }))
    expect(result.current.map((player) => player.seat.name)).toEqual(['Guest', 'CPU'])
  })
})
