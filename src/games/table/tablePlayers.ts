// Who sits at a table for up to four (Four Crowns, Crazy Eights), in turn order. Every seat is the shell's: its Players
// button seats two to four, people first and then the CPUs (GameDefinition.maxPlayers and partyCpus; Jay, 2026-12-12),
// and the round the setup screen commits says which seats the CPUs have. Each person is the profile their seat last
// picked, or Guest in seat 1 and Player N in any other; a lone CPU is CPU, several are numbered. Every seat's color is
// the shell's (usePartySeatColors): each person's own, moved off the ones before it, and the CPUs' worked out from the
// people's, as the setup screen's seat buttons draw them. Until 2026-12-12 seats 3 and 4 were each game's own Settings,
// pills under the rules, and never a profile.

import { useAutoPaperTheme } from '@rific/auto-paper'
import { type CpuSeat, type PartySeat, type RoundMode, usePartySeatColors, useProfiles } from '@tastic/shell'
import { useMemo } from 'react'

import { previewCardBack } from '@/components/theme'
import { GUEST_PLAYER_ID } from '@/constants/player'

import type { Seat } from './TableChrome'

/** Someone at the table: a person or a CPU, how they're shown, and who their results are kept for. */
export interface TablePlayer {
  kind: 'person' | 'cpu'
  seat: Seat
  /** Seat 1's profile or guest, another person's profile; null for a second guest or a CPU, whose results aren't kept. */
  statsId: string | null
}

/** The round a table plays (the shell's useActiveRound with its party): two seats, or a party's seats and the CPUs'. */
export interface TableRound {
  mode: RoundMode
  seats?: readonly PartySeat[]
  cpuSeats?: readonly CpuSeat[]
}

const TWO_SEATS: readonly PartySeat[] = [1, 2]
const CPU_IN_SEAT_TWO: readonly CpuSeat[] = [2]
const NO_CPUS: readonly CpuSeat[] = []

/** The round's seats and the CPUs' among them: a party's as committed, two people, or one person against the CPU (also
 * what a play screen reached by a link plays). */
export function tableSeating({ mode, seats, cpuSeats }: TableRound): { seats: readonly PartySeat[]; cpuSeats: readonly CpuSeat[] } {
  if (mode === 'party' && seats) return { seats, cpuSeats: cpuSeats ?? NO_CPUS }
  return { seats: TWO_SEATS, cpuSeats: mode === 'twoPlayer' ? NO_CPUS : CPU_IN_SEAT_TWO }
}

/** Everyone at the table, in turn order. */
export function useTablePlayers(round: TableRound): TablePlayer[] {
  const { dark } = useAutoPaperTheme()
  const { profiles, lastSelected } = useProfiles()
  const { mode, seats: partySeats, cpuSeats: partyCpus } = round
  const { seats, cpuSeats } = useMemo(() => tableSeating({ mode, seats: partySeats, cpuSeats: partyCpus }), [mode, partySeats, partyCpus])
  const { colors } = usePartySeatColors(seats, cpuSeats)
  return useMemo(() => {
    const cpuCount = cpuSeats.length
    return seats.map((seat): TablePlayer => {
      const color = previewCardBack(colors[seat] ?? '#9e9e9e', dark)
      const cpuNumber = cpuSeats.indexOf(seat as CpuSeat)
      if (cpuNumber >= 0) return { kind: 'cpu', seat: { name: cpuCount > 1 ? `CPU ${cpuNumber + 1}` : 'CPU', tag: null, icon: 'robot-outline', color }, statsId: null }
      const profile = profiles.find((p) => p.id === lastSelected[seat]) ?? null
      const name = profile?.name ?? (seat === 1 ? 'Guest' : `Player ${seat}`)
      return { kind: 'person', seat: { name, tag: profile?.tag || null, icon: 'account', color }, statsId: profile?.id ?? (seat === 1 ? GUEST_PLAYER_ID : null) }
    })
  }, [seats, cpuSeats, colors, profiles, lastSelected, dark])
}
