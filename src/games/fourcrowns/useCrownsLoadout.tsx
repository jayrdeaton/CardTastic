// Four Crowns' part of the shell's setup screen (GameDefinition.useLoadout). Who's playing is the shell's: player 1's
// Players button seats two to four, people first and then the CPUs, at the one level its LEVEL row sets (cpuDifficulty),
// and every person's seat button sits over Ready in the shell's footer. Here, the game's rules (games/table/MatchSetup.tsx;
// the same rows as in Settings: ruleSettings.ts). The rules are Settings, so they follow the player; the match plays on the
// snapshot taken when everyone readies up.

import type { GameLoadout, LoadoutOptionsProps } from '@tastic/shell'

import { MATCH_GAME_TITLES } from '@/games/matchGameTitles'
import { CPU_LEVELS, CPU_OPTIONS, type CpuLevel } from '@/games/table/cpuLevel'
import { MatchSetup } from '@/games/table/MatchSetup'
import { useSettings } from '@/hooks/useSettings'
import type { Settings } from '@/types'

import type { CrownsRules } from './engine/types'
import { crownsRuleSettings } from './ruleSettings'

/** The settings a Four Crowns match runs on. */
export type CrownsRoundSettings = Pick<Settings, 'crownsCpu' | 'crownsDeck' | 'crownsFaces' | 'crownsLastTurns'>

export function crownsRules(settings: CrownsRoundSettings): CrownsRules {
  return { deck: settings.crownsDeck, faces: settings.crownsFaces, lastTurns: settings.crownsLastTurns }
}

export function useCrownsLoadout(): GameLoadout {
  const { settings, setSettings } = useSettings()
  const roundSettings: CrownsRoundSettings = { crownsCpu: settings.crownsCpu, crownsDeck: settings.crownsDeck, crownsFaces: settings.crownsFaces, crownsLastTurns: settings.crownsLastTurns }
  return {
    roundSettings,
    options: (props: LoadoutOptionsProps) => <MatchSetup {...props} game='fourcrowns' title={MATCH_GAME_TITLES.fourcrowns} rules={crownsRuleSettings(settings, setSettings)} />,
    optionIds: [],
    // Who's playing is the Players button's, so the dice only roll the CPUs' level.
    randomize: () => setSettings({ crownsCpu: CPU_LEVELS[Math.floor(Math.random() * CPU_LEVELS.length)] }),
    reset: () => setSettings({ crownsCpu: 'medium', crownsDeck: 'plain', crownsFaces: 'ranked', crownsLastTurns: 'everyone' }),
    seatControl: () => undefined,
    cpuDifficulty: { value: settings.crownsCpu, options: CPU_OPTIONS, onChange: (value) => setSettings({ crownsCpu: value as CpuLevel }) }
  }
}
