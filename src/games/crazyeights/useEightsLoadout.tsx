// Crazy Eights' part of the shell's setup screen (GameDefinition.useLoadout). Who's playing is the shell's: player 1's
// Players button seats two to four, people first and then the CPUs, at the one level its LEVEL row sets (cpuDifficulty),
// and every person's seat button sits over Ready in the shell's footer. Here, the game's rules (games/table/MatchSetup.tsx;
// the same rows as in Settings: ruleSettings.ts). The rules are Settings, so they follow the player; the game plays on the
// snapshot taken when everyone readies up.

import type { GameLoadout, LoadoutOptionsProps } from '@tastic/shell'

import { MATCH_GAME_TITLES } from '@/games/matchGameTitles'
import { CPU_LEVELS, CPU_OPTIONS, type CpuLevel } from '@/games/table/cpuLevel'
import { MatchSetup } from '@/games/table/MatchSetup'
import { useSettings } from '@/hooks/useSettings'
import type { Settings } from '@/types'

import type { EightsRules } from './engine/types'
import { eightsRuleSettings } from './ruleSettings'

/** The settings a Crazy Eights game runs on. */
export type EightsRoundSettings = Pick<Settings, 'eightsCpu' | 'eightsDraw' | 'eightsSpecials' | 'eightsHand'>

export function eightsRules(settings: EightsRoundSettings): EightsRules {
  return { draw: settings.eightsDraw, specials: settings.eightsSpecials, hand: settings.eightsHand }
}

export function useEightsLoadout(): GameLoadout {
  const { settings, setSettings } = useSettings()
  const roundSettings: EightsRoundSettings = { eightsCpu: settings.eightsCpu, eightsDraw: settings.eightsDraw, eightsSpecials: settings.eightsSpecials, eightsHand: settings.eightsHand }
  return {
    roundSettings,
    options: (props: LoadoutOptionsProps) => <MatchSetup {...props} game='crazyeights' title={MATCH_GAME_TITLES.crazyeights} rules={eightsRuleSettings(settings, setSettings)} />,
    optionIds: [],
    // Who's playing is the Players button's, so the dice only roll the CPUs' level.
    randomize: () => setSettings({ eightsCpu: CPU_LEVELS[Math.floor(Math.random() * CPU_LEVELS.length)] }),
    reset: () => setSettings({ eightsCpu: 'medium', eightsDraw: 'untilPlayable', eightsSpecials: 'eights', eightsHand: 'byPlayers' }),
    seatControl: () => undefined,
    cpuDifficulty: { value: settings.eightsCpu, options: CPU_OPTIONS, onChange: (value) => setSettings({ eightsCpu: value as CpuLevel }) }
  }
}
