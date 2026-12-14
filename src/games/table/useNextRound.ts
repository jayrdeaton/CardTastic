// A Rematch's rules (Jay, 2026-11-08: a rule changed in the Settings sheet "Applies to next game", and a Rematch starts
// the next game). A match plays on the round its setup screen committed at Ready (@tastic/shell's activeRound), which
// a rule changed mid-match never touches; a Rematch takes the rules from Settings as they are when it's pressed, keeps
// the rest (who's playing, the CPU's level, a party's seats), and commits that as the round, so the screen goes on reading
// the rules the new match plays.

import { type CpuSeat, liveplayActions, type PartySeat, type RoundMode } from '@tastic/shell'
import { useCallback } from 'react'
import { useDispatch } from 'react-redux'

import { useSettings } from '@/hooks/useSettings'
import type { Settings } from '@/types'

/** A party's seats and the CPUs' (the shell's useActiveRound with its party), kept for the next match. */
export interface NextRoundSeating {
  seats?: readonly PartySeat[]
  cpuSeats?: readonly CpuSeat[]
}

/** Returns a function that commits the next match's round and hands it back. `ruleKeys` are the game's rule settings
 * (its ruleSettings.ts' *_RULE_KEYS); `seating` is a party's, in a game for more than two. */
export function useNextRound<S extends Partial<Settings>>(game: string, mode: RoundMode, round: S, ruleKeys: readonly (keyof S & keyof Settings)[], seating?: NextRoundSeating): () => S {
  const { settings } = useSettings()
  const dispatch = useDispatch()
  const seats = seating?.seats
  const cpuSeats = seating?.cpuSeats
  return useCallback(() => {
    const picked = Object.fromEntries(ruleKeys.map((key) => [key, settings[key]]))
    const next = { ...round, ...picked } as S
    dispatch(liveplayActions.setActiveRound({ game, mode, settings: next, ...(seats && { seats }), ...(cpuSeats && cpuSeats.length > 0 && { cpuSeats }) }))
    return next
  }, [dispatch, game, mode, round, ruleKeys, settings, seats, cpuSeats])
}
