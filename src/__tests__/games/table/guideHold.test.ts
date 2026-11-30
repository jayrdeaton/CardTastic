import { readFileSync } from 'fs'
import { join } from 'path'

import { games } from '@/pack'

// Every two-player table's How to Play cards open over it the first time a match starts (GameGuide.atStart), so every table holds
// while they're up (the shell's useGuideCovering): its CPU, its timers and its taps, through the same `dialogOpen` that holds it
// under Settings and Quit Match?. And a hand-off card waits for them. Scanned, since each table is a whole screen of its own.

const SRC = join(__dirname, '..', '..', '..')
const SCREENS: Record<string, string> = {
  ratslap: 'ratslap/SlapTable',
  slapjack: 'ratslap/SlapTable',
  speed: 'speed/SpeedScreen',
  war: 'war/WarScreen',
  sixcardgolf: 'sixcardgolf/SixCardGolfScreen',
  trash: 'trash/TrashScreen',
  ginrummy: 'ginrummy/GinRummyScreen',
  fourcrowns: 'fourcrowns/FourCrownsScreen',
  crazyeights: 'crazyeights/CrazyEightsScreen'
}

it('covers every game whose cards open over its table', () => {
  expect(
    games
      .filter((game) => game.guide?.atStart)
      .map((game) => game.id)
      .sort()
  ).toEqual(Object.keys(SCREENS).sort())
})

it.each(Object.entries(SCREENS))('%s holds its table under its How to Play cards', (_id, screen) => {
  const source = readFileSync(join(SRC, 'games', `${screen}.tsx`), 'utf8')
  expect(source).toContain('const guideCovering = useGuideCovering()')
  expect(source).toContain('const dialogOpen = settingsOpen || quit.asking || guideCovering')
  expect(source).toMatch(/paused: dialogOpen \|\| !appActive/)
  if (source.includes('<PassCover')) expect(source).toContain('{covered && !guideCovering ? <PassCover')
})
