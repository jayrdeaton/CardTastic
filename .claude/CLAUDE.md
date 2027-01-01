# CLAUDE.md

This file provides guidance to Claude Code when working in this repository.

# CardTastic (Solitaire until 2026-11-11)

Twenty card games in one ad-free app. Eleven are solitaire: Klondike, Spider, FreeCell, Pyramid, Yukon, Golf, TriPeaks, Canfield, Scorpion, Forty Thieves and Aces Up. Nine are for two or more players: RatSlap, Slapjack, Six-Card Golf, Trash, War, Speed, Gin Rummy, Four Crowns and Crazy Eights. It is a pack on `@tastic/shell`: the root, Home, setup, Stats and Profiles screens, the store and the player are the shell's; the play screens and everything about cards are this app's.

**Expo has changed.** Read the versioned docs at https://docs.expo.dev/versions/v58.0.0/ before writing any code. Don't rely on general Expo knowledge: this app is on SDK 58.

## How these notes work

This file holds the rules as they stand now. Why each rule exists, what was measured and what was tried is in `.claude/notes/`, one file per topic, and is **not** loaded by itself.

- **Before you change an area, read its notes file.** Each section below names it. Most rules here look arbitrary until you know which bug they fixed.
- **To add something new:** put the rule here in a line or two, and the story (what Jay said, the cause, the numbers, what was checked) in the notes file. If a rule changes, rewrite it here and leave the old story in the notes. Don't add dated sections to this file: that is how it reached 528 KB.
- **Citations:** code comments, `TODO.md` and other repos cite `CLAUDE.md, "Some title"`. The titles are in the index at the end; for one that isn't, `grep -rn "Some title" .claude/notes/`.

## Commands

```bash
npm run lint          # expo lint .
npm run fix           # expo lint . --fix
npm test              # Jest
npm run typecheck     # tsc
npm run verify        # lint + test + typecheck
npm run doctor        # expo install --fix && expo-doctor
npm start             # Expo dev server
npm run client        # Expo dev server (dev client build)
npm run build:web     # verify, then the web export for games.infinitetoken.com/cardtastic/
npm run par           # re-measure expert par (slow)
npm run winnable      # find winnable deals again (about 2 hours for every rule set; --only <prefix> for some)
```

- Always run `npm run lint` before finishing any task. `verify` has no build step (this is an app, never published).
- **Builds and OTA updates** are plain `eas build` and `eas update` with the profiles in `eas.json`. Nothing in them runs `verify`, so run it first. An OTA update also bumps `otaVersion` in `src/constants/release.ts`, committed before publishing.
- **An OTA update only reaches builds with the same fingerprint.** Adding a native dependency, changing `app.json`, a patch or an Expo package moves it, and then phones need a new build. Say so when a change does.

## Structure

- `src/app/`: routes, each a thin wrapper on a shell screen: Home, `play/[game]`, `loadout/[game]` (setup), `daily/[game]` (board), `stats`, `profiles`, `profile/[id]`.
- `src/pack.ts`: the `PackDefinition` (games in Home's order, tabs, names, root pieces). `src/components/packRoot.tsx` has the root pieces' hooks and providers.
- `src/games/<id>/`: one game each, with `definition.ts`, its screen and its rules. `games/shared/` is the solitaire games' shared hooks and screens, `games/table/` the two-player games'.
- `src/engine/`: scoring, par, variants, hints, runs, winnable deals. Most of it, and every solitaire `rules.ts`, re-exports `@tastic/cardtastic-engine`.
- `src/components/`: card and pile rendering, `GameChrome`, `dragdrop/`, `dealing/`, `hinting/`, `winning/`, `daily/`.
- `src/redux/`: slices and `store.ts`. `src/stores/`: the hooks and calls in front of them.
- `src/__tests__/` mirrors the source; `src/__mocks__/` holds one file per mocked module.
- `scripts/`: the bitmap generators, par and winnable deals. `patches/`: applied by `patch-package` on install.

Rules that cross all of it (`notes/project-structure.md`):

- **The store is built in `src/redux/store.ts`, not in `pack.ts`:** the pack holds every screen and the screens reach the store, so building it there is an import cycle.
- **Import hud only from `@tastic/hud/chrome`, `/guide` or `/lobby`, never the bare `@tastic/hud`.** The main entry pulls in Skia, which this app doesn't have. ESLint and `hudImports.test.ts` enforce it.
- **A solitaire move is made in one place:** `useCardMoves` (Klondike, Canfield, Forty Thieves, Yukon, FreeCell) or `useWasteMoves` (Golf, TriPeaks), with `useTapToMove`, `useHint` and `usePendingFlights`, all in `games/shared/`. A new game uses them, and a race guard is fixed there, never in a screen.
- **A fix that any pack would want goes upstream** in the shell, hud, profile or `@rific` package, not in a copy here.
- `ProfileThemeSync` stays at the root on purpose: the shell's Home applies the seat theme only while Home is mounted.
- The code's `Solitaire*` names mean the kind of game, not the app, and stay. So do the iOS bundle ID `com.infinitetoken.solitaire`, the EAS slug `Solitaire` and the `solitaire:` storage prefix, which can't change without losing builds or saved data.

## Tooling and tests (`notes/tooling-and-tests.md`)

- ESLint, Jest and TypeScript configs come from `@infinitetoken/*`. In `tsconfig.json`, `"@/pack"` must stay the FIRST path: after `@/*` it never matches in Jest.
- `metro.config.js` only sets `cacheVersion` from this app's public config. It isn't boilerplate: without it another app's config can come out of the shared Metro cache.
- Mocks are picked up from `src/__mocks__/` with no `jest.mock()` call. They cover only the APIs this app uses, on purpose.
- **A passing test run prints no console output. Keep it that way.** Check with `npx jest --reporters=default`: run from Claude's shell, plain `npx jest` hides passing suites' output. A test that logs on purpose spies on the console and asserts it.
- Timeouts on a busy Mac (a native build running beside the tests) aren't failures of the code. Run the suite again when it's quiet.
- Unmount and `act` are async in this Testing Library: await them.
- CI is the shared workflow running `npm run verify`.
- Keep `@rific/updater` at 0.9.1 or later: before it, the web dev server leaked memory on every page load until it died.

## Deals and flights (`notes/deals-and-flights.md`)

- **Never measure a card in the same tick as the `setState` that places it.** `CardRegistry.measure` only works once that card's own effect has registered it; measuring early silently dropped 90% of a deal.
- **Card ids repeat across deals.** Anything keyed by card id across deals folds in the deal's generation counter, or React reuses the last deal's instance.
- **A card whose flight hasn't landed is a `FlyingCardSlot`:** not nothing, and not the real card. Leaving it out of the tree broke eight games' deals.
- **Every flight container has an explicit, non-zero size.** A zero-frame view keeps its previous position when iOS recycles it.
- **Every ghost overlay uses measured window points as they are,** and sits at the game screen's top level. A new overlay does the same, or subtracts its own origin.
- **Every flight takes one fixed time** (`dragdrop/dragSpring.ts`: `FLIGHT_SPRING`, scaled by `FLIGHT_TIME_SCALE`, the one pace knob). The exceptions are a drag's drop (`dropSpringFor`) and the deal layer (`DEAL_SPRING`). A ghost is retired only at its spring's real end.
- **A landed card is never handed to a face that hasn't painted** (`cardFacePaint.ts`), on iOS and Android alike. Single-card piles use `useTakeOffHold`.
- **A flight's `beginFlying` pile is where it LANDS,** never where it left.
- A shake plays once per card, on a card already on screen, never on mount.
- Deal ghosts are a small pool of reused slots (`DealLayer.tsx`). Deals of any size fit about 1.2s (`dealStaggerMs`); face-up deals are slower on purpose (`paceFaceUpDeal`).
- Buried cards dim once for the whole board after the deal (`useDimAfterDeal`), never card by card.

## Rendering and speed (`notes/rendering-performance.md`, `notes/android-performance.md`)

- **Every face-up card is ONE pre-rasterized `Image`.** Rerun `node scripts/generate-card-face-bitmaps.mjs` when `@tastic/cards`' face art or the inks in `palettes.ts` change; nothing checks for drift. Card backs are bitmaps on Android: `scripts/generate-card-back-bitmaps.mjs`.
- **Never hand `runOnJS` or `scheduleOnRN` a callback the same component also reaches its worklet from.** It leaks every card ever dealt. Use `callWorkletCallback` and `useWorkletCallback` from `@rific/core`.
- **Cards don't re-render when the screen does.** Don't pass an inline object or lambda into a card, and don't give `PileView` a callback that changes identity. Anything `drag.getRunCount` reads besides the pile's own `cards` goes in as `runCountKey`.
- **Nothing ticks state at `GameChrome` level.** The clock lives in `ElapsedClock`.
- Per-card animation state is lazy or shared, and a forever-running animation stops when its screen is covered or the app is in the background. On Android anything that animates forever redraws the whole window.
- **Every `Image` passes `fadeDuration={NO_IMAGE_FADE}`** (`imageFade.test.ts` pins it).
- Reanimated's static flags in `package.json` write animated styles past the shadow tree. The cost: `measure` can lag a slide by a second or more, so don't measure something mid-slide. They are compiled in, so changing them takes a native build.
- The auto-play loops always `await sleep(Math.max(gap, 0))`, even when late. Without the yield a slow phone freezes for seconds.
- `patches/react-native-svg` stops a layout event per SVG element on Android. If `npm install` fails on it after an update, check whether upstream took the fix (react-native-svg issue 3116) before redoing the patch.
- A two-player game's Home preview uses `PreviewCards`, never real `PlayingCard`s.
- The React Compiler and corner-only rendering of covered cards were tried or weighed and turned down: see the notes before trying again.

## Auto-play and undo (`notes/auto-play-and-undo.md`)

- **Auto-play only ever follows the player's own play of a card to a foundation,** by tap or drag, in every game. Jay: anything else "is robbing the player of their discovery". Every player move calls `cascade.afterPlayerMove(to)`; a draw, recycle, undo, New Game or restore calls `disarm()`.
- **The one exception is a solved board:** any player move that leaves it solved starts the finish (`finish.afterPlayerMove(from)`), at a pace that ramps up. A move taking a card back off a foundation never starts it, nor does an undo, a resume or a new deal (`finish.suppress()`).
- A stock draw never sets off auto-play.
- **Every auto-played step is its own undo entry.** A stock card played straight to a foundation pushes two.
- **Undo is a queue** (`useFlightConcurrency`'s `runUndo`): every press is one undo, and undos overlap each other's flights. A request that can't start waits; it isn't dropped.
- **Reverts read the stack and board through refs, never the render closure.** Every write to the undo stack goes through `useUndoStack`.
- A held Undo is `useUndoHold`, not `useHoldToRepeat`.

## The stock (`notes/stock.md`)

- Every tap on the stock is one draw, however fast. A tap that has to wait waits (`stockWait.ts`) instead of being dropped, and waiting taps are paced. Holding the stock deals by itself (`useStockHold`).

## Wins and endings (`notes/wins-and-endings.md`)

- **`won` is game state only:** the clock, the recorded stat and the cleared save happen the instant it flips. Everything visual waits for `winRevealed` (`useWinReveal`), after the winning card has landed. Never move a save, stat or clock onto `winRevealed`.
- **A card must never teleport.** Pyramid, Golf and TriPeaks sweep their leftover cards onto the pile before the cascade.
- **Nothing is ever written on the felt:** every notice is a toast. An exhausted pile keeps an `EmptySlot` in its place, so no row collapses.
- **The loss dialog is off in every game** (`DEAD_BOARD_LOSS` in `constants/deadBoardLoss.ts`): Jay found it came too soon, and will come back to it. A dead board plays on, and New Game records the loss.
- The fireworks are suit pips (`PipFireworks`), drawn the way the player's card style draws them.

## Layout and rotation (`notes/layout-and-rotation.md`)

- **The OS turns the screen.** There is no drawn rotation, no Lock Orientation and no `requireFullScreen`. Layouts read the real window (`useWindowDimensions`). Older notes about rotated frames are history.
- **Two-player games hold a phone upright** (`usePortraitOnPhones`, on the setup and play routes).
- **A window wider than tall AND short on height (`isWide`, `gameLayout.ts`) moves the controls into side gutters:** buttons on the right, the readout on the left. From `UPRIGHT_MIN_HEIGHT` (about 751pt inside the safe area, where the tallest deal fits) every window takes the portrait layout, however wide. Column games size cards by the WIDTH in both layouts.
- **The board's `ScrollView` stays inside `PlainScrollEdges`,** which turns off the effect iOS draws over a scroll view's edges: it showed as a strip on the felt on a Mac. Any other see-through scroll view that reaches the top of the window needs the same.
- **Every board fits the screen.** It scrolls only when a column too long to squeeze any further runs past the bottom (`columnTops.ts`). A column that squeezes or spreads glides.
- The board's column is `GameContentGutter`. hud's `ContentGutter` is not a replacement: it can't reserve a different width per side.
- The portrait footer is New Game, Undo, Hint, each captioned. Tapping the moves, score and time readout shows or hides it.
- Foundations run spades, diamonds, clubs, hearts (`FOUNDATION_SUITS`).
- On an iPad, the shell's safe area already makes room for the window controls.

## Home and navigation (`notes/home-and-navigation.md`)

- **Every back is a pop.** Home is `router.dismissTo('/')`, never `router.replace('/')`, which leaks a live Home each time.
- Home has two tabs, Solitaire and Two Player (`homeTabs`). Every game opens on its setup screen first.
- `lastActiveGame` is not React state: only Home's cold-launch resume reads it.
- Home's tiles are pre-rendered layers (`GamePreview.tsx`), not real cards.
- **Paper's `IconButton` drops `zIndex` on iOS.** Put it on a plain parent `View`.
- **`zIndex` only orders siblings:** a press-away overlay is a sibling of the popover's owner, not of the scroller.

## State, saves and settings (`notes/state-and-saves.md`)

- **Settings, stats, saves and theme all live in Redux.** Each game's save is its own persisted key (`solitaire:gameInProgress.<id>`). **Never combine them:** Android can't read back an entry past about 2MB.
- Saves are per profile, and coalesced (`stores/gameInProgress.ts`: 500ms of quiet, 3s at most, plus a flush on leaving).
- A save holds the elapsed time from when it was made, so it is saved again on unmount and on leaving the foreground.
- **Every setting follows the player** (`playerSettingsSlice.ts`), with no exceptions: Jay wants no invisible line between the player's and the phone's. A player with nothing filed starts with the settings on screen.
- Anything kept per player answers the profile's removal in its reducer (`onProfileRemoved` in `redux/packReducers.ts`), so a deleted profile takes its stats, unlocks and saves with it.
- Any new storage key is namespaced by the game: all the Tastic games share one web origin.

## Look and theme (`notes/look-and-theme.md`)

- **The felt is ONE `TableBackground`, at the root behind the whole stack** (the pack's `Backdrop`). No screen paints its own background, `GameLoading` included.
- **The player's color is two colors.** As text it is `colors.primary` (`paletteTone: readableTone` in `pack.ts` darkens a pale one). As a fill it is exactly the color picked: `usePickedColors()`, or `useDialogAccent()`'s `fill` and `onFill` in a dialog. Never fill with `colors.primary`: yellow turns mustard. On a frosted well, colored text is `useCalendarLook().accent`.
- The status bar is set by the stack's screen options (`useScreenOptions`), never by a `StatusBar` component.
- Every `SegmentedButtons` comes from `@rific/feedback-press`, never Paper, with no `theme` or `density`: its own rounding keeps iOS from smearing the end segments' borders. A test scans for it.
- The Monogram card back is the selected player's tag. Geometric is the default back.
- Icons and splash are four files in `assets/images/`; the splash art and the Android adaptive icon differ from the fleet's on purpose.
- Safari leaves a shadow behind when a card is removed: see the notes before changing card shadows or wrappers.

## Hints (`notes/hints.md`)

- Hint marks only what to move, never where to. The mark is a breathing green glow round the card or run (`HintGlow`), drawn under neighbouring cards and never over a face.
- `findHint` never suggests a move that gains nothing, or one its reverse would undo. A new game needs a `scoreHintMove` that measures a run the same way before and after.
- Hint looks ahead through each controller's `progress` spec (`engine/progressSearch.ts`), in the background after every change (`useBoardLookahead`). Golf and TriPeaks have none: every legal move there is progress.
- Holding Hint steps through the hints. Auto Hint is a setting, off by default.

## Scoring and stats (`notes/scoring-and-stats.md`)

- **Score is moves plus seconds, lower is better.** `engine/score.ts`'s `computeScore` is the one formula.
- **A move is one `session.registerMove()`,** auto-plays included. Undo, hints, Spider's run removal and Pyramid's win sweep don't count, and an undo never takes a move back.
- Stats are kept per variant (`engine/variants.ts`), named from the rule the deal was DEALT with, never the live setting. A game's default variant keeps the bare game id.
- Read `session.getMoves()` and `getElapsed()` when recording a win, never a render's values.
- The clock starts with the first move, and after a pause or a resume waits for the next one.
- Expert par is `parFor(variant)`. A win's medal is against the player's OWN recent wins (`playerParFor`). Holding the score shows par.
- A record's place is only claimed when it is known for certain (`rankWin`).
- Stats has three tabs: Stats, Records, Achievements. It opens on whoever is playing.
- Winnable deals count like any other: stats aren't split.

## Dialogs, toasts, rules and How to Play (`notes/dialogs-toasts-settings.md`)

- **Every dialog is one family,** from `@rific/dialogs`, never hud: `OverlayCard`, its compact `DialogHeader`, one shared button row. A one-button dialog ends in a single filled primary button.
- Game dialogs render in the game screen's own `Portal.Host` (`withGameProviders`), above every ghost overlay.
- Toasts sit below the header, one at a time (`ThemedToaster`). Two short lines, a title and a caption, never one long sentence.
- **A game's rules are settings,** following the player, shown in the Settings sheet and on the setup screen by the same `RuleRows`: one row that slides open. They apply to the next game. Keep a choice's label under about 140px, and make it say the rule by itself.
- The How to Play code word is `guide`, never "onboarding". Three cards, Title Case titles, one-word buttons, and a body that fits two lines (62 characters at most). Every sentence is true in every solitaire game on the default settings.

## Haptics and Keep Awake (`notes/haptics-and-keep-awake.md`)

- **A card buzzes when it is played, never when it lands.** A tap's only buzz is the `Pressable`'s at touch-down. Deals and auto-play click and buzz on a steady beat. `useCardSounds.ts` has the full list.
- The shell's `PlayRoute` keeps the screen on over every game, unless the setting is off. A game's screen never calls `useKeepAwake` itself.

## Players and profiles (`notes/players-and-profiles.md`)

- One button, one dropdown for who's playing. A color picked there is for CardTastic only, and is kept across launches; the color in effect is worked out, never stored.
- Seat menus, Profiles and Edit Profile all come from `@tastic/profile` and the shell. Fix them there.

## Setup screens (`notes/setup-screens.md`)

- **Solitaire** (`SolitaireSetup.tsx`): the player, then today's Daily, then the random deal: Continue above the rules, New Deal under them. No READY?.
- **Two-player** (`MatchSetup.tsx`): the game's preview, its rules card, the Players button, and every person's seat button over READY? in the shell's footer.
- Player 1 picks who sits in seat 2: a CPU level or a person. A person in seat 2 gets their own button.
- **Face to face only on a phone or tablet.** At a computer two people sit side by side, and RatSlap, Slapjack and Speed are CPU only (`peopleNeedTouch`).
- Crazy Eights and Four Crowns seat up to four, people first and then CPUs. A Rematch must carry the seating along (`useNextRound`).

## Daily Deals, online and winnable deals (`notes/daily-and-winnable.md`)

- **The solitaire rules are `@tastic/cardtastic-engine`** (`~/Developer/CardTastic-Engine`). A rules change goes in the package, released, then the server, then this app: the server refuses a Daily from any other `RULES_VERSION`.
- **Every deal keeps its run** (`engine/run.ts`). Each counted move passes its action to `registerMove(action)`, and each undo calls `registerUndo()`, because the server replays the win.
- A Daily uses the default rules, whatever the settings say, and its save is apart from the regular game's (`stores/dailyScope.ts`). It changes at midnight, and a finished one can't be played again.
- A Daily is always a profile's, never Guest's. **No player's name goes to the server,** and a tag and color only after a yes.
- Each profile has its own server player (`stores/online.ts`), deleted with the profile.
- A regular deal's seed comes from `dealSeed(variant, winnable)`. When a game's deal or rules change, run `npm run winnable` again.

## The table games (`notes/table-games.md`)

- **Every card off the decks is ONE view for its whole time on the table** (`TableCards.tsx`). Never hand a flying ghost over to a separately mounted card.
- **Touch zones fire at touch-down (`onBegin`), never `onStart`,** which on iOS waits for the finger to move.
- Rules and CPUs are pure functions in each game's own files, tested with whole CPU-against-CPU matches.
- What a player can tap glows (`PileGlow`), with no outline.
- When the phone changes hands, `PassCover` hides every hand and says what the last player did. Nothing else on the table can be reached while it's up.
- A match isn't saved. Leaving one under way asks Quit Match? (`QuitMatch.tsx`), however the player leaves.
- Everything on the table holds while Settings or a dialog is open, or the app is in the background.
- Four Crowns is never called by the boxed game's name.
- A hand fanned sideways needs suit marks (`HandRow.tsx`), since the cards' own corner suits are covered.
- Results go in `matchStatsSlice.ts`, one entry per game. A match left early isn't recorded.

## Web (`notes/web.md`)

- Served at games.infinitetoken.com/cardtastic/, through the hub's proxy. The base URL comes from `WEB_BASE_URL` in `app.config.ts` and **never goes in `app.json`**, where it would reach native builds.
- Every page's title, description and link preview come from `seo` in `src/pack.ts`, through `@tastic/shell`. A new game needs adding to the description there.
- Export games one at a time with `--clear`.
- Scrollers run to the window's edge, so a desktop scrollbar sits there.
- **Every web page carries Safari's App Store banner** through its metadata (`itunes: { appId }`). The ID is this app's own.

## Native and releases (`notes/native-and-releases.md`)

- iOS and Android have different ids: `com.infinitetoken.solitaire` and `com.infinitetoken.cardtastic`.
- `android.blockedPermissions` drops three permissions Expo's template adds. Don't let one back in.
- `android.backgroundColor` and the reload splash (`setReloadSplash` in `_layout.tsx`) keep a white window from flashing.
- What each package update brought, and which moved the fingerprints, is in the notes by date.

## Asking for a rating

`@rific/review-prompt` asks for a store rating after three good moments, three days after the first launch, once a version and 120 days apart. Not released yet, and not seen in a build of this app.

- **What counts here:** a win, a solitaire deal or a match a person won. `PipFireworks` reports it, since every game mounts it once a person's win has settled and only then. A new game that shows it is counted with nothing more to do.
- **`useGoodMoment` (`src/utils/reviewPrompt.ts`) waits a beat first,** and leaving or playing again before then drops it, so the prompt can't come up over the next game.
- **Never from a button, and never a question first** ("Do you like this game?"): Google Play doesn't allow the question, and the system may show nothing.
- **The root layout imports `src/utils/reviewPrompt.ts`,** since creating the prompt is what notes the day the app was first opened. On the web it does nothing.
- **`expo-store-review` is native,** so this needs a new build: an over-the-air update made after it doesn't reach the builds before it.

## Index of the notes

Every section title this file had before 2026-12-29, by the file in `.claude/notes/` that has it now.

- **`android-performance.md`:** Android: a flight leaves in the commit that mounts its ghost; Android performance on the LG Stylo 6; Bitmap card backs on Android; Home on the LG Stylo 6: launch and the tab switch; The Stats screen on the LG Stylo 6
- **`auto-play-and-undo.md`:** Auto-play; Undo
- **`daily-and-winnable.md`:** Daily Deals; A player per profile online; Winnable Deals
- **`deals-and-flights.md`:** Deal animation bugs; Flights and hand-offs
- **`dialogs-toasts-settings.md`:** How-to-play guide; Dialogs; Toasts; Rules in Settings
- **`haptics-and-keep-awake.md`:** Haptics; Keep Awake
- **`hints.md`:** Hints; Look-ahead hints, a loss dialog everywhere, stats, touch and crowding; The hint glow
- **`home-and-navigation.md`:** Home; Home chrome and popovers; Navigation speed; Screen transitions
- **`layout-and-rotation.md`:** Layout; Rotated frame; Testing rotation; Foundation order; Top rows; OS portrait lock; The OS turns; iPad: every orientation, and room for the window controls; Big windows take the portrait layout, and the strip on a Mac
- **`look-and-theme.md`:** Status bar, felt and loading; Card back tag: the Monogram back; A player's color as text and as a fill; Icons and splash; Safari shadow lines; Segmented switches on iOS
- **`native-and-releases.md`:** The rename finished; The first Android build; The Android window and the update cover; The 2026-11-17 @tastic releases; Shell 0.26 and the rest; Shell 0.29 and hud 0.44; Shell 0.30 and the rest; Shell 0.31; Release review since 1.4.0; Shell 0.45.1; Shell 0.46.0; The 2026-12-31 package round, 1.7.0
- **`players-and-profiles.md`:** @tastic/profile 0.12 and the font-load fix; The player button; Favorite profiles, and Profiles sideways
- **`project-structure.md`:** Overview and commands as they stood; Architecture; Solitaire on @tastic/shell
- **`rendering-performance.md`:** Performance, second pass; Animated props skip the shadow tree; Every dealt card leaked through its drag gesture
- **`scoring-and-stats.md`:** Scoring; Records, and the loss dialog off; The calendar's hours; Played on the win card, par on a hold; The stats screen's pickers: captions, and Solitaire / Two Player; A Daily Deals calendar on Records; Stats sideways has no header band
- **`setup-screens.md`:** Seat 2 and seating at a computer; Ready on the felt; Setup screens and the Daily, reworked; Players 3 and 4 are the shell's, and the seat buttons sit over Ready; Seat buttons like every other game's
- **`state-and-saves.md`:** State; Settings follow the player
- **`stock.md`:** Speeding through the stock
- **`table-games.md`:** RatSlap; Slapjack, Six-Card Golf and Trash; War and Speed; Gin Rummy; Four Crowns; Rule choices and suit marks; Crazy Eights; The table games' glow; Quit Match? on the tables
- **`tooling-and-tests.md`:** Tooling; Testing; CI; Expo SDK 58; Web dev server memory; Metro cache key
- **`web.md`:** Web on games.infinitetoken.com; Web scrollbars; Search and link previews
- **`wins-and-endings.md`:** Win sweeps and cascades; Win reveal and edge of game; Pip fireworks
