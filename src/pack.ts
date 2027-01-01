import { readableTone } from '@rific/auto-paper'
import type { PackDefinition, PackGameDefinition } from '@tastic/shell'

import { CARD_FONT_FAMILY, CARD_FONTS } from '@/components/cardFont'
import { ProfileOnline } from '@/components/daily/ProfileOnline'
import { HeroTitle } from '@/components/HeroTitle'
import { packGuide, SolitaireProvider, useFeedbackSounds, useScreenOptions } from '@/components/packRoot'
import { SettingsSections, useSettingsRules } from '@/components/SettingsSections'
import { RecordsTab, SolitaireAchievementList, SolitaireStatsSections, statsReset } from '@/components/SolitaireStats'
import { TableBackground } from '@/components/TableBackground'
import { CHROME_FG, previewCardBack } from '@/components/theme'
import { ThemedToaster } from '@/components/ThemedToaster'
import { release } from '@/constants/release'
import { DEFAULT_SEED_COLOR } from '@/constants/theme'
import { acesup } from '@/games/acesup/definition'
import { canfield } from '@/games/canfield/definition'
import { crazyeights } from '@/games/crazyeights/definition'
import { fortythieves } from '@/games/fortythieves/definition'
import { fourcrowns } from '@/games/fourcrowns/definition'
import { freecell } from '@/games/freecell/definition'
import { ginrummy } from '@/games/ginrummy/definition'
import { golf } from '@/games/golf/definition'
import { klondike } from '@/games/klondike/definition'
import { pyramid } from '@/games/pyramid/definition'
import { ratslap } from '@/games/ratslap/definition'
import { scorpion } from '@/games/scorpion/definition'
import { sixcardgolf } from '@/games/sixcardgolf/definition'
import { slapjack } from '@/games/slapjack/definition'
import { speed } from '@/games/speed/definition'
import { spider } from '@/games/spider/definition'
import { trash } from '@/games/trash/definition'
import { tripeaks } from '@/games/tripeaks/definition'
import { war } from '@/games/war/definition'
import { yukon } from '@/games/yukon/definition'
import { storeSource } from '@/redux/store'
import { dailyResumeHref } from '@/stores/daily'

// Solitaire as a @tastic/shell pack: its root (app/_layout.tsx), Home (app/index.tsx) and every game's play screen
// (app/play/[game].tsx). The store is built from the part of this the shell needs (redux/store.ts).

// Home's order, grouped by mechanic: the build-down-to-foundations games first (Klondike, FreeCell, Yukon, Canfield and
// Forty Thieves all end with ascending same-suit foundations), then Spider and Scorpion (tableau runs, no foundations),
// then the clear-the-tableau games (Pyramid, Golf, TriPeaks discard cards outright), then Aces Up, the odd one out. The
// games for two players come last: the ones played at once (RatSlap, the first, Slapjack and Speed), then War, then the
// turn-by-turn ones with nothing hidden, then Gin Rummy, whose hands are kept hidden (the phone is passed).
export const games: readonly PackGameDefinition[] = [klondike, freecell, yukon, canfield, fortythieves, spider, scorpion, pyramid, golf, tripeaks, acesup, ratslap, slapjack, speed, war, sixcardgolf, trash, ginrummy, fourcrowns, crazyeights]

const solitaire = {
  // Seat 1's color, the theme it makes, seats 3's and 4's colors (Four Crowns, Crazy Eights), and Solitaire's own store
  // keys.
  ...storeSource,
  name: 'CardTastic',
  // Home's title and the line under it (HeroTitle).
  wordmark: ['CardTastic', 'No ads. No accounts. Plays offline. Just cards.'],
  // Under the Color row of seat 1's menu, while a profile plays: a pick here changes this app's color only.
  colorCaption: 'CardTastic only',
  games,
  // Home's tabs (Jay, 2026-11-04): the solitaire games, then the games for two players (the ones with a seat 2), each in
  // Home's order. Home opens on Solitaire.
  homeTabs: [
    { label: 'Solitaire', includes: (game) => !game.seatTwo },
    { label: 'Two Player', includes: (game) => !!game.seatTwo }
  ],
  // Every game opens a setup screen with the player picker first (Jay, 2026-11-18), so Home doesn't carry one too.
  homePlayerPicker: false,
  // A relaunch into a game goes back to its Daily Deal if that's what was left open.
  resumeHref: dailyResumeHref,
  HeroTitle,
  // The game's rules, first in its Settings sheet (above the shell's own rows); Gameplay and Cards under them.
  useSettingsRules,
  SettingsSections,
  // The stats screen (app/stats.tsx, components/SolitaireStats.tsx): guest's stats are their own (a Guest entry once a
  // profile exists, and the screen opens on whoever is playing); the calendar, totals and Activity across every game first
  // on Stats; a Records tab; one achievement list across the games; Reset following the player picker. Each rule set's
  // well already names its game, so no game name over each game's part.
  guestStats: true,
  StatsSections: SolitaireStatsSections,
  statsTabs: [{ value: 'records', label: 'Records', Content: RecordsTab }],
  AchievementList: SolitaireAchievementList,
  resetStats: statsReset,
  statsGameTitles: false,
  // A new profile on Profiles starts on the seat color, as a fresh install does.
  newProfileColor: DEFAULT_SEED_COLOR,
  // A profile's Daily Deal player on its Edit Profile screen: Show on Public Boards and Delete Online Data (components/daily/ProfileOnline.tsx)
  ProfileSections: ProfileOnline,
  // The felt, drawn once behind every screen (see TableBackground), and what Home, Stats and Profiles draw on it in.
  Backdrop: TableBackground,
  foreground: CHROME_FG,
  Provider: SolitaireProvider,
  useScreenOptions,
  useFeedbackSounds,
  // Stacked from the top between the corner buttons (see ThemedToaster).
  Toaster: ThemedToaster,
  // No edge controls and no Edge Guard plugin.
  edgeGuard: false,
  // Every profile color drawn muted, as the card backs are.
  previewColor: previewCardBack,
  // The theme's colors are its words and line icons too, so a pale one (a yellow player's) comes darker in light mode, and a deep
  // one lighter in dark mode. What's filled with the color is drawn as it was made: components/playerColors.ts.
  paletteTone: readableTone,
  fonts: CARD_FONTS,
  fontFamily: CARD_FONT_FAMILY,
  // Its web pages in search results and link previews.
  seo: {
    description: 'Twenty card games in one: Klondike, FreeCell, Spider, Pyramid and more solitaire, plus Gin Rummy, Crazy Eights, Speed and War for two players. Free, no ads.',
    gameDescription: 'One of twenty card games in CardTastic, free in your browser with no ads.',
    homeName: 'CardTastic: Solitaire & More',
    // A solitaire game (no seat 2) is searched for with the word after its name: Klondike Solitaire, Spider Solitaire.
    gameName: (game) => (game.seatTwo ? game.title : `${game.title} Solitaire`),
    appStoreId: '6824391634'
  },
  otaVersion: release.otaVersion,
  guide: packGuide
} satisfies PackDefinition

export const pack: PackDefinition = solitaire
