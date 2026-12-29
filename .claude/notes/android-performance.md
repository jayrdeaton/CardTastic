# Everything measured on the LG Stylo 6, bitmap card backs

Detail and history behind `.claude/CLAUDE.md`, moved here word for word on 2026-12-29. When two entries disagree, the later date wins.

## Android: a flight leaves in the commit that mounts its ghost (2026-11-17, dropped 2026-11-25)

**Dropped on 2026-11-25 (Jay: "Drop it"):** on an LG Stylo 6 the premise failed, and dealt and flying cards showed as blank white cards; see "Android performance on the LG Stylo 6 (2026-11-25)", finding 3. Android now waits for each face's onLoad like iOS. What follows is how it worked.

Jay: on Android "the cards fly together well, but there is latency between the press (with feedback) and the cards flying". Every flight's ghost stays invisible until its faces report painted (`useGhostPaintGate`, see the take-off paragraph), and that report was each face Image's `onLoad`. On Android the wait bought nothing: React Native's Android Image is Fresco's, which gives a view a bitmap already in its memory cache the moment the view attaches, in the frame it is mounted (`AbstractDraweeController.submitRequest` looks in the cache before it fetches), while the `onLoad` reaches JS on a later frame and what JS changes for it is mounted on the one after. So every tap, draw, drop, undo and auto-play stood still two or three frames, more while JS was busy, over a card already drawn.
- **The fix** (`cardFacePaint.ts`' `noteFaceDecoded`/`isFaceDecoded`, `PlayingCard`'s `CardFaceImage`): on Android, a face bitmap that has loaded once on this run counts as painted in the commit that mounts it: `CardFaceImage` calls `onPainted` from its mount layout effect (through a ref, since a ghost hands in a new callback every render) and reports nothing as loading. So a ghost shows, and its spring starts, in the commit that mounts it; a landed ghost goes in the landing's commit; a card turned face-up shows its face at once; a take-off hold reveals at once; the deal and the win cascade take off without waiting. iOS and the web are unchanged (iOS fills even a cached image in off the main thread).
- **Keyed by source and drawn size:** an OTA update's images are file:// paths, which React Native decodes at the view's size, so their cache entries are per size. The set starts over when the face set changes (card style, or Invert Dark Mode Colors): a bitmap on screen is never dropped from the cache, but one that isn't can be (Fresco's cache is a quarter of the heap; one style's 52 faces are about 25MB). A face counted that was dropped after all would be blank for a frame or two.
- **Still waits:** a bitmap's first load on a run (the first pass through a stock, a card turned up for the first time). Every face seen once is quick from then on, across deals.
- **What is left between press and flight:** the press itself (`onPress` fires on lift-off, as on iOS; the buzz is at touch-down), the move's JS render of the board, and a frame for Android to mount it. expo-audio's Android `play()` blocks the JS thread until the main thread is free (`runBlocking`; feedback-press defers it a tick); not changed.
- **Not checked on Android:** no build of this was run (the emulator has none, and the disk is too full for a local one). JS only, so it ships in an OTA update. Pinned by `playingCardFacePaint.test.tsx`'s Android block (three cases fail with `isFaceDecoded` switched off).

## Android performance on the LG Stylo 6 (2026-11-25)

The first time CardTastic ran on a real Android phone, measured before the first Play submission (1.3.0). How it was done
is Jay's `android-perf-usb` skill (`~/.claude/skills/android-perf-usb/`): a local Gradle release build as
`com.infinitetoken.cardtastic.perf` ("CardTastic Perf", arm64, profileable, expo-updates off), its JS swapped for a harness
bundle that writes the screenshot seed (`store/seed/`) into AsyncStorage on every cold start and logs JS stalls, then
`dumpsys gfxinfo` framestats, `screenrecord` and `simpleperf`. The phone: LM-Q730, Android 10, Helio P35 (eight A53 cores),
PowerVR GE8320, 3 GB, 1080x2460 at 60 Hz, in portrait, light mode, sound off. The measuring changed nothing in the app; findings 1 and 2 were fixed after. The perf app
is still installed on the phone for a later A/B (`adb uninstall com.infinitetoken.cardtastic.perf` removes it).

**Results** (fps while something moves; frame time is IntendedVsync to FrameCompleted, which overlaps between frames;
"JS" is the longest JS-thread stall; recordings at half size):

| Scenario | fps | Frame median / worst | Worst UI frame | JS | Recording |
| --- | --- | --- | --- | --- | --- |
| Cold start | | | | 0.3 to 1.4 s stalls | first frame 2.4 to 4.4 s, splash to ~4 s, then ~1 s light grey (#F0F0F0) screen, Home complete ~5.8 s |
| Home at rest (hero wave) | 49, 43 after 90 s | 34 / 82 ms | 37 ms | | RenderThread 16 ms a frame |
| Home scroll | 53 | 40 / 84 ms | 51 ms | | |
| Klondike, open a saved game | 44 | 24 / 485 ms | 397 ms | 0.75 s | |
| Klondike deal (28, 3 runs) | 13 to 21 | 58 to 153 / 565 to 677 ms | 450 to 580 ms | 0.4 to 0.5 s | 19 fps; face-up cards land blank white for ~0.3 s |
| FreeCell deal (52 face up) | 26 to 31 | 44 to 61 / 216 to 300 ms | 158 to 262 ms | 0.6 to 0.7 s | 35 fps; blank white cards flash |
| Tap to move + Undo | 28 | 52 / 142 ms | 63 ms | 0.38 to 0.54 s a move | |
| Drag a card | 34 | 39 / 140 ms | 56 ms | 0.4 s on each drop | |
| Held stock (24 cards) | 36 | 60 / 106 ms | 71 ms | 0.3 s | 40 fps, continuous |
| Held Undo | 36 | 62 / 168 ms | 75 ms | 0.4 s | 47 fps, continuous |
| FreeCell finish + win | 30 (47 after the fix) | 35 / 1,194 ms | 1,064 ms | 3.9 to 4.3 s (1.1 s after) | finish froze 3.9 s at move 56, jumped to 79 with blank cards; after the fix, card by card over ~7 s |
| Stats, open | 39 | 49 / 1,890 ms | 1,868 ms | 2.6 s | |
| Stats at rest | 27 | 86 / 107 ms | 46 ms | | redraws forever, RenderThread 97% busy |
| Stats scroll | 29 | 78 / 179 ms | 126 ms | | |
| Stats Days/Hours, tabs | 25 to 27 | 88 to 96 / 1,026 to 1,483 ms | 896 to 1,462 ms | 1.9 s | |
| RatSlap vs CPU | 56 | 29 / 118 ms | 77 ms | 0.3 s | 55 fps, smooth |
| Gin Rummy deal | 34 | 64 / 812 ms | 773 ms | 0.75 s | |
| Gin Rummy turns | 24 | 80 / 337 ms | 246 ms | 0.33 s | 33 fps |
| Gin Rummy at rest | 32, 23 after 2 min | 79 / 94, then 115 / 148 ms | 37, then 54 ms | | redraws forever |

**What's slow and why** (Jay, the same day: fixes 1 to 3 and 5 for the Android 1.3.0 build; 4, 6 and 7 stay open):

1. **The auto-play finish and cascade freeze on a slow phone.** `useAutoFinish` and `useAutoFoundationCascade` sleep only when
   ahead of their clock (`if (gap > 0) await sleep(gap)`, `if (wait > 0) await sleep(wait)`), and under Fabric
   `CardRegistry.measure`'s `measureInWindow` calls back synchronously, so `firePlay`'s `await` resumes as a microtask. On
   the Stylo every card takes longer than the 96 to 48 ms gap, so the FreeCell finish ran as ONE 3.9 s JS task holding 72
   React commits (the React commit counter, below), and React Native's event loop mounts commits only when a task ends: no
   frame was drawn for 3.9 s (framestats and the recording agree), then 23 moves appeared at once. **Fixed the same day**
   (Jay's go-ahead): both hooks now always `await sleep(Math.max(gap, 0))`, so a late card still leaves the task first (a
   zero-delay timer; React Native runs it at once). On the Stylo the finish then drew frames throughout (47 fps over the
   finish and win, the longest gap between frames 166 ms) and the recording shows it card by card, moves 56 to 86 over about
   7 s: the time each card's JS takes here (finding 5), no longer hidden in a freeze. Pinned by the `leaves the JS task first`
   case in `useAutoFinish.test.tsx` and `useAutoFoundationCascade.test.tsx` (each fails without the yield); the existing
   "followed at once" case now allows the 1 ms Jest's fake timers give a zero-delay timer. JavaScript only, so it can ship in
   an OTA update.
2. **react-native-svg's layout events, handled one by one by Reanimated.** Every SVG element's first draw calls
   `VirtualView.setClientRect`, which dispatches an `SvgOnLayoutEvent`; Reanimated's `NodesManager.onEventDispatch` handles
   every UI-thread event synchronously (payload, JNI, `performOperations`). Card backs and firework pips are SVG, so: a
   Klondike deal spent 33% of its main thread in `SvgView.onDraw`, 20% (about 0.5 s) of it in `onEventDispatch`; the FreeCell
   win spent about 2 s there (the pips; the main thread 85 to 96% busy, UI frames up to 1.2 s). **Patched the same day.**
   react-native-svg 15.16.1 (the latest; SDK 58 pins 15.16.0) still dispatches it unconditionally, and upstream has the
   issue open (software-mansion/react-native-svg#3116, 2026-11-08, with a fix branch, el-lsan/react-native-svg
   `fix/onlayout-only-with-handler`). Android never sends event-handler props to native (React Native's
   `ConditionallyIgnoredEventHandlers`), so Java can't see `onLayout`: the fix adds a `hasOnLayout` prop that `extractProps`
   sets when an element has one, in every codegen spec (`src/fabric/*NativeComponent.ts`), and `VirtualView.setClientRect`
   returns before the event without it. `patches/react-native-svg+15.16.0.patch` is that branch's JS and Android parts (24
   files; its iOS half left out), applied by `patch-package` on `postinstall` (a dev dependency since the same day, Jay's OK;
   SlingScan and TrimBox keep their patches the same way), so every install, EAS builds included, re-applies it; checked by
   reversing it and running `npm run postinstall`. Being native, it needs a new build. With `patch-package` in, both
   fingerprints moved (iOS `b2c4f542...` to `d94f0b4a...`, Android `d4b862dc...` to `c27c5ee7...`): the iOS one too, because
   iOS codegen reads the same specs and `package.json`'s scripts are hashed, so an OTA from this tree won't reach an iOS build
   made before it. When react-native-svg updates and the patch no longer applies, `npm install` fails: check whether #3116 landed (then drop the
   patch and `patch-package` if nothing else is patched), else redo it with `npx patch-package react-native-svg --exclude
   '^package\.json$|android/build/'`.
   Measured on the Stylo (fix 1 in both, the same seeded runs): a Klondike deal's main thread 2.54 s to 2.03 s, `setClientRect` 586 to 24 ms, `onEventDispatch` 514 to 8 ms;
   over the finish and win `setClientRect` 0.80 s to 0.014 s and `onEventDispatch` 0.91 to 0.12 s, the main thread during the
   fireworks from saturated to about 70%, the worst frame 1,072 to 604 ms and the worst UI frame 948 to 559 ms; the worst UI
   frame of a Klondike deal 423 to 571 ms down to 264 to 330. Frame rates barely moved (Klondike deals 14 to 19 fps before,
   14 to 21 after; FreeCell deals 23 to 26 both; finish and win 43 and 39): what's left there is the JS thread (finding 5),
   mounting views (0.73 s of a Klondike deal) and the backs' software drawing (0.26 s). The backs are bitmaps on Android since
   the same day (see "Bitmap card backs on Android"); the pips stay SVG (no measurable gain).
3. **Blank white faces at hand-off** (deals, the finish, a resumed board): a face-up card drawn as a plain white card for
   ~0.1 to 0.3 s (once, the bottom J of a resumed FreeCell board for over a second). Counted with a detector over half-size
   recordings (frames with a card-sized patch of pure white on the board, dialogs skipped), the same three recordings per
   build: the seeded FreeCell resumed and finished, two Klondike deals, two FreeCell deals. **The cause is the Android
   shortcut** ("Android: a flight leaves in the commit that mounts its ghost"): with `isFaceDecoded` forced false, FreeCell
   deals went from 58 frames with a blank card to 0 and the finish from 45 to 2 (the 2 are the screen opening, in every
   build). Klondike's deals kept a few (6 to 9 frames) either way, a separate, smaller cause (face-down ghosts landing as
   face-up cards; likely `DEAL_LANDED_MAX_MS`' 150 ms running out before the face decodes). But without the shortcut a tapped
   card took off later in the first timing: median 392 ms after the tap against 35 to 61 ms (eight taps each). Two middle
   versions were tried and dropped: counting only faces drawn on screen at that moment (blanks stayed: 43 / 49 / 2 frames),
   and keeping the shortcut only for flights that take off from the board (deal blanks 0, the finish still 47). **Those take-off
   timings turned out unreliable:** they run from Android's `input` tool, whose own start-up drifted by hundreds of ms between
   sessions (the same build measured 35 to 61 ms one hour and 365 to 401 ms the next), so only builds timed back to back
   compare. Back to back after finding 5's fix, the shortcut on and off were within noise (214 and 345 ms on, 236 and 282 off).
   **Dropped (Jay, the same day):** `cardFacePaint.ts`' `noteFaceDecoded`/`isFaceDecoded` and `CardFaceImage`'s use of them are
   gone, so Android waits for each face's onLoad like iOS: the build that measured no blank cards. Pinned by
   `playingCardFacePaint.test.tsx`'s Android block. JavaScript only. A precise take-off timing would need Android's "Show
   taps" (a developer setting) in the recording; not done.
4. **(Open.) Anything that animates forever redraws the whole window, and on Android 10 it gets slower.** Android has no partial
   redraw here, so each frame of a breathing glow (`PileGlow` on the tables), the calendar's pulsing today (@rific/heatmap's
   native-driver loop) or Home's hero wave costs the RenderThread a full redraw: 16 ms on Home, 34 ms on Stats (97% busy at
   rest, 27 fps), 29 ms on Gin Rummy. Cards carry `elevation: 4` (`PlayingCard`), and Android 10's Skia adds a listener to
   each shadow path on every draw (`SkShadowUtils::DrawShadow` to `SkPathRef::addGenIDChangeListener`), which grows: on the
   idle Gin table it went from 12% to 40% of the RenderThread in two minutes, and 32 fps to 23. Fixes: on Android, let
   glows, the today pulse and the hero wave run a few cycles and stop (or not loop); draw card shadows without `elevation`
   (a baked shadow); fewer views in the calendar (it is a view per day).
5. **Each move re-rendered most of the board. Fixed the same day** (Jay: "Then fix the re-rendering first"). Timed with React's
   profiling renderer in a perf build (the skill's commit counter, with `selfBaseDuration`): eight Klondike moves on the
   Stylo spent 4.55 s rendering, about 14 commits a move each re-rendering all seven columns (408 `PileView` renders) and
   592 cards, because every column game built its `drag` config and `onPressCard` inline each render, so `PileView`'s memo
   never held, and the foundations', stock's and waste's cards re-rendered with every screen render. Now: `PileView` hands
   its cards to `getRunCount` (`PileDragConfig.getRunCount(indexFromTop, cards)`), `games/shared/useColumnHandlers.ts` builds
   each column's config and tap handler once (Klondike, Yukon, Canfield, Forty Thieves, Scorpion, Spider and Golf; FreeCell
   had its own; Aces Up's run count reads the other piles and is left as it was), `PlayingCard` and `DraggableCard` are
   memoized, and `FoundationCell` and `StockWaste` hand their `DraggableCard` stable callbacks (`components/useLatestCallback.ts`)
   and a fixed empty slot. Same eight moves after: 2.14 s of rendering (-53%), 64 column and 144 card renders, JS stalls
   per move median 240 to 136 ms, worst 1,010 to 424 ms; take-off about 90 ms sooner back to back. JavaScript only. Left:
   `GameChrome` (title, scoreboard, buttons) still re-renders with the screen, and each move still makes about 14 commits.
6. **(Open.) Cold start shows a light grey screen for about a second** between the splash fading and Home drawing (the center pixel
   goes from the felt to #F0F0F0 at 4.1 s and Home's content arrives ~5 s). Likely React Navigation's or the root view's
   default background while Home mounts (JS stalls of 0.6 to 1.4 s then); hold the splash until Home's first commit, or paint
   those layers the felt. Not traced further.
7. **(Stats fixed 2026-11-30, see "The Stats screen on the LG Stylo 6"; the rest open.) Opening heavy screens:** Stats takes a 1.9 s UI frame and 2.6 s of JS; switching its tabs or Days/Hours 1 to 1.5 s; a
   saved Klondike game 0.5 s; Gin Rummy's deal 0.8 s.

**What's fine:** RatSlap (56 fps), Home scrolling (53), the held stock and held Undo (continuous, 36 to 47 fps), and
nothing was throttled (thermal status 0, the big cores at 2.3 GHz throughout).

**All of it together** (the same day, on the perf app with fixes 1, 2, 3 and 5 and the bitmap backs, whose deal numbers
are in "Bitmap card backs on Android"):
- **The FreeCell finish and win:** 40 fps, longest gap 148 ms, no blank card.
- **Klondike deals:** 4 blank frames in a deal, as before (the smaller cause in finding 3), and 1 more after a skip.
- **FreeCell deals:** 0 blank frames in 8 deals, at both 150 and 600 ms for `DEAL_LANDED_MAX_MS` (so it stays 150).
- **Skipped deals flash:** a deal skipped by a tap flashes for one frame (66 to 218 ms). The cards that hadn't taken off
  appear at once, blank white, and paint in the next frame. This happened in every FreeCell deal the measuring script
  skipped by mistake. The script's "confirm" tap landed on the board whenever New Game asked nothing (a fresh deal has no
  moves). Not fixed: it needs a deliberate skip, and lasts a frame.

The recordings and the gfxinfo summary are outside the repo, in
`~/Library/Application Support/Claude/side-session-notes/local_b35a5df5-a6df-4c25-a41e-ae7ec49dfb51/stylo6-recordings/`. The React commit counter is the skill's `react-commit-prelude.js` (prepended to the bundle; installing the hook from
the entry is too late, Expo's setup modules load the renderer first).

## Bitmap card backs on Android (2026-11-25)

The Stylo's finding 2, followed up (Jay asked why @tastic/cards couldn't be fixed itself, and picked baked stencils over
drawing each player's backs once at runtime or a picture per palette color). On Android every card back is drawn from
pre-rasterized layers instead of react-native-svg, which draws each SVG in software on the main thread the first time it
shows, and makes every element a native view to mount (a Geometric back ~10, an Ornate back over 1,200). iOS and the web keep
the SVG: `components/cardBackPlatform.ts`' `BITMAP_CARD_BACKS`. iOS is the same one line, but a new Image there fills in a
frame late (cardFacePaint.ts), so it needs its own check first (Jay, the same day: later, on the same code). Not released.

- **The layers** (`components/BitmapCardBack.tsx`): a back takes the player's colors, so it can't be one picture. It is
  stacked the way the SVG draws it:
  - the frame (the white edge and outline) in full color, keyed by the colors CardBack/DecoratedCardBack would draw it in
    (normal, and Invert Dark Mode Colors in light and in dark mode);
  - the body, a white mask tinted `colors.cardBack`;
  - the pattern, a white mask tinted the pattern color;
  - on the Ornate back only, its border scrollwork, which the art draws in its own black (paths with no fill), as a black
    layer on top.

  Each style is baked at 32, 38, 46, 55, 66, 80 and 96pt at 3x and drawn from the nearest (`bitmapBackSources`). That keeps
  the Geometric back's 1pt lines (absolute in its SVG) within ~10% of 1pt, and no bitmap is shrunk far enough to shimmer. A
  card wider than 110pt (`MAX_BITMAP_BACK_WIDTH`), or a frame color the bake lacks, keeps the SVG. The result is 105 PNGs,
  324 KB, in `assets/cardBacks/`. Every layer is `resizeMethod='scale'`: an OTA update hands its images over as file:// paths,
  which React Native's Android Image otherwise decodes per view size, and only after layout.
- **The Monogram** is the Plain back's layers with the tag as a native `Text` in the card font, on the SVG text's baseline
  (its top is the baseline less the font's hhea ascent, 1923/2048; `allowFontScaling={false}`, no font padding). On the
  Stylo the S came out the same size as the SVG's and 2 px (under 1pt) to the right, each within a pixel of center. An emoji
  tag wasn't checked on a device.
- **The generator** (`scripts/generate-card-back-bitmaps.mjs`) renders the real CardBack/DecoratedCardBack with colors picked
  to separate each layer:
  - the frame: both back colors transparent;
  - the body: both colors white, the frame transparent;
  - the pattern: a pass with the body black and the pattern white. Each body pixel is a mix of the two colors, and the white
    share is the pattern's, read under whatever black is drawn over it.

  It then stacks the layers in two players' colors, compares them with a direct render, and fails past a mean of 0.5/255 or
  0.1% of pixels off by more than 16. Today the worst is 0.27/255 (Ornate at 32pt). Rerun it whenever @tastic/cards' back art
  or a palette's frame colors change; `bitmapCardBacks.test.tsx` fails if a palette's frame colors aren't baked. The
  rendering (esbuild, react-native-web, headless Chrome) is `scripts/cardRaster.mjs`, now shared with the face generator,
  whose output it reproduces byte for byte. A face rerun today did change 71 faces by a few antialiased pixels (Chrome
  updated since they were baked; the committed ones were kept).
- **Warm from launch** (`components/CardBackWarmup.tsx`, in the pack's Provider): the player's back style at every baked
  width, mounted 1pt and invisible. A probe build that painted each bitmap back's wrapper magenta showed why. In deals, stock
  draws and the turn-over every back drew in the frame it mounted: once a bitmap is decoded and in use, a new view shows it
  at once. But opening Klondike or Spider showed the stock without its frame and pattern for one or two frames, the first use
  of that width's bitmaps. With the warmup there were 0 magenta frames in a Klondike deal, a Spider deal and 28 stock taps
  through the turn-over. It costs ~4 to 6 MB of decoded bitmaps. This file's "a back is SVG, drawn in the frame it mounts"
  (the stock's overlay, face-down ghosts) holds on Android through it.
- **Measured on the Stylo**, from the same tree and base APK with two bundles differing only in `BITMAP_CARD_BACKS`: run.sh
  for three Klondike deals, two Spider deals and two FreeCell wins, then one simpleperf profile of each.

  | Scenario | fps, SVG / bitmap | p90 frame | worst UI frame | Main thread | react-native-svg on it |
  | --- | --- | --- | --- | --- | --- |
  | Klondike deal | 20 / 27 | 116-200 / 96-111 ms | 258-356 / 259-307 ms | 2,870 / 2,388 ms | 650 / 70 ms |
  | Spider deal | 17.5 / 20 | 293-299 / 193-199 ms | 417-423 / 268-305 ms | 4,010 / 3,186 ms | 1,008 / 4 ms |
  | FreeCell win | 42 / 40 | 77-79 / 77-85 ms | 402-469 / 396-495 ms | 5,164 / 5,370 ms | 100 / 70 ms |

  The Klondike deal's motion also ended in 2.8 s against 3.4 to 4.0 s. The JS thread went 3,490 to 3,264 ms (Klondike) and
  5,620 to 4,702 ms (Spider); the worst JS stalls 345-498 to 291-323 ms and 659-774 to 473-507 ms. RenderThread rose 4 to 8%
  (it draws the bitmaps).
- **The firework pips stay SVG.** They were baked and measured the same way and made no difference: react-native-svg is
  ~30 ms of main thread over the whole win, and fps was within noise. So they were taken back out. The win's cost is
  mounting (~1.9 s of the main thread either way) and the JS thread.
- **Still SVG on Android:** Home's game previews (GamePreview, one Svg of paths per tile), the empty foundations' muted
  vector CardFace, the hand rows' suit marks (HandRow's SuitPip) and JokerFace.
- **Tests:** `bitmapCardBacks.test.tsx` covers the bake (every width, every frame the palettes draw, the black only on
  Ornate), the nearest width, the SVG fallbacks, the stacked tints, CardBackArt and the Monogram on bitmaps, and the warmup.
  Not seen on any other Android phone, or in dark mode or with Invert on the Stylo.

## Home on the LG Stylo 6: launch and the tab switch (2026-11-29)

Jay: Home is "super slow to load" and "super slow to switch between solitaire and multiplayer". The 2026-11-25 run timed
Home's cold start, rest and scroll, never the tab switch. Measured and fixed the same day on the same perf app and phone
(portrait, light, the screenshot seed, `cmd package compile -m speed-profile` first), with bundles that time every module and
every React commit (the profiling renderer), simpleperf and atrace.

| | Before | After |
| --- | --- | --- |
| Tap to Home complete, previews and all (recording) | about 6.1 s (3.7 s splash, 1.4 s blank light grey, 1.1 s half drawn) | 3.5 s, splash straight to Home |
| Process start to the end of the last stall over 110 ms, Sound off | 6.7 to 7.7 s | 3.2 to 3.8 s (one run of four 4.9: a tile building) |
| The same, Sound on | not measured (the players were made either way) | 3.8 to 5.3 s |
| Switch to Two Player | 0.77 to 0.85 s of JS stall, worst frame 505 ms | no stall over 80 ms, worst frame 195 ms |
| Switch back | 0.36 to 0.42 s | no stall over 80 ms |

1. **The card sounds made 12 ExoPlayers at every launch, Sound on or off** (pools of 8 and 4, about 95 ms each: the JS thread
   waits for the busy main thread). Making none moved the last stall from 6.7 to 4.9 s by itself. `@rific/feedback-press`
   0.15.0 starts each pool with one player and makes the rest one at a time as they're needed, and none while `enabled` is
   false; `useCardSoundPlayers` passes the store's `sound.enabled` (it runs in the shell's FeedbackBridge, above the provider
   `useGatedAudioPool` reads).
2. **Home built both tabs, and every switch rebuilt them.** The shell's half (its CLAUDE.md, "Home's launch and tab switch on a
   slow phone", released in 0.21.0 the same day): memoized panes, the hidden one kept mounted at opacity 0 instead of `display: 'none'`
   (which Fabric unmounts natively), the other tab built a game at a time once Home has been up a moment. So "the other tab's
   games hidden rather than unmounted" under "Home's tabs" above is true on a phone only from 0.21.0.
3. **The two-player previews are still views** (`components/PreviewCards.tsx`): their 65 cards were PlayingCards, each a
   Pressable wired for sound and haptics with a dozen hooks and five to eight native views. Now each is a shadowed view over
   the face bitmap, or the player's back, with the theme, settings and player read once a preview. They lost the cards' gloss
   and 1pt border, which don't show at that size. A new two-player preview uses it; `previewCards.test.tsx` fails if
   PlayingCards come back.
4. **The splash lifted before Home was mounted** (finding 6 of 2026-11-25): the grey was auto-paper's own background. The
   shell's new `screen` gate holds it until the stack's first screen has laid out.
5. **`ProfileThemeSync` set the theme on mount even when it already was the player's,** a render of the whole tree. It checks
   first now (`packRoot.test.tsx`).

6. **A launch that reopens a saved game showed Home first in shell 0.21.0,** for about half a second before Klondike's board,
   found by checking it after the release and fixed in 0.21.1: the splash holds until the play screen is mounted, and Home
   draws its menu only once that screen has come in. On the Stylo, three of three launches went from the splash straight to
   the painted board at 4.6 to 4.9 s; 0.18 showed the felt for about 2 s and then the board with blank cards (one run).
   Back goes to the setup screen, then Home.

**What's left of a launch,** not looked into: about 1.3 s of process start and bundle load before React runs; the modules
(React Native's UIManager and BridgelessUIManager about 0.5 s, the rest about 0.5 s); Home's first mount and draw (about 0.1 s
of it the previews' SVGs); and about 0.3 s of Hermes on the main thread as Home mounts, likely worklets compiling. Home's hero
wave still redraws the window forever (finding 4 of 2026-11-25).

**A JS stall may be the main thread's:** React Native's Android timers fire from the main thread's frame callback, so the
harness's stall timer also counts time JS was idle while the main thread was busy. Tell them apart with atrace's sched events
(`adb shell atrace -t 9 -b 48000 -a <id> sched dalvik view gfx`): a JS thread asleep and woken by the main thread is idle.

The same change brought every dependency current (Expo 58.1.0, `@tastic/shell` 0.21.1, `@tastic/hud` 0.40, `@tastic/profile`
0.29, `@rific/toaster` 0.14): the Play build on the Stylo is fingerprint `d4b862dc`, so a new native build was due anyway.
Fingerprints after: iOS `560df10d`, Android `95977208` (`f86c23a2` and `5ef98d84` until 2026-11-30, when the ignore rules kept out of the root `.gitignore`, which the fingerprint reads, moved into it ahead of the build: `store/.gitignore`'s, and `scripts/.card-backs-*/`). The shell's changes were measured yalc-linked before 0.21.0 was released, and the phone's numbers
are from the 2026-11-25 APK's native side (Expo 58.0). Seen on the phone: both tabs, taps on rows and rules buttons landing on
the right game with the hidden pane stacked over them, the two-player heroes. Seen on the web at 1280x720: the wide grid and
its tabs. Not checked: an iPhone, a phone held sideways, VoiceOver or TalkBack, a native build of the new
dependencies. Recordings and scripts:
`~/Library/Application Support/Claude/side-session-notes/cardtastic-home-2026-11-29/`.

## The Stats screen on the LG Stylo 6 (2026-11-30)

Jay asked for the slow Stats screen (finding 7 of 2026-11-25) to be looked into, then fixed once measured, in `@rific/heatmap`
0.12.0 and `@tastic/shell` 0.22.0 (both released the same day). Same perf app and phone as Home's, the screenshot seed, `speed-profile` compiled, the two builds back to back.

| | Before | After |
| --- | --- | --- |
| Trophy lit to Stats on screen (three recordings each) | 5.1, 5.5, 5.6 s | 1.6, 1.6, 1.7 s |
| Opening: worst UI frame | 2.0 to 2.1 s | 0.42 to 0.49 s |
| Switch to Records: worst UI frame, worst JS stall | 1.0 to 1.4 s, 1.8 to 1.9 s | 0.39 to 0.40 s, 0.6 s |
| Switch to Achievements | 0.5 to 0.7 s, 0.9 to 1.0 s | 0.24 to 0.30 s, 0.35 to 0.41 s |
| Back to Stats | 1.3 to 1.8 s, 2.0 to 2.2 s | 0.18 to 0.23 s, 0.25 to 0.27 s |
| Left alone | 28 fps without end, main and RenderThread both full | 0 frames in 5 s |
| Scrolling | 31 fps | 44 fps |

1. **The player saw nothing until everything was built.** Android draws a pushed screen once the main thread has built every
   view handed to it, and Stats handed over about 590 texts (an `AppCompatTextView` each, about 2 ms) and 2,250 views of
   calendar. The shell's `Staged` draws the games' wells a game at a time once what's drawn is on screen (none with the screen,
   since the calendar and Overall fill it), and `RecordsList`'s wells and the achievements (8 rows, then 3 at a time) the same
   way. Two traps on the way: steps taken at idle moments alone pile up on the main thread ahead of the first frame (3.2 s), so
   each waits two animation frames, which on Android come from that thread; and a timeout on an idle callback jumps it ahead of
   the calendar's. The shell's CLAUDE.md, "The stats screen on a slow phone", has the detail.
2. **The calendar was an SVG or two a day,** 1.4 to 1.7 s of React render for a year. `@rific/heatmap` draws a flat day as a
   plain View, the weeks in view first and older ones a few at a time. Same pixels. Its CLAUDE.md, "Cheap to draw on a budget
   phone".
3. **Today pulsed forever,** so the window was redrawn every frame for as long as Stats was open. Both calendars (Stats' and
   Records' Daily one) hand it `TODAY_PULSES` (3), on every platform.

**What's left:** the wells below the fold fill in over about 5 s after the screen shows, and frames run 0.1 to 0.2 s while they
do (about 28 fps), since each text still costs the main thread its 2 ms. **Scrolling is 58 to 60 fps since
`@tastic/hud` 0.41.0** (44 before it: every frame walked every view on the page): on Android `BaseStatsScreen` drops its off-screen
children (`removeClippedSubviews`, main thread 16 to 5 ms, RenderThread 21 to 11) and holds the page still while a menu on it is
open, whose row would take it along (hud's CLAUDE.md).

**Measuring a package's change without touching the app:** an overlay folder in `.expo/perf-harness/` mirroring the project
(`node_modules/@rific/heatmap/src/...`), put over Metro's resolution by a `NODE_OPTIONS=--require` hook that wraps
`metro.config.js`' `resolveRequest`, so the working tree, `node_modules` and yalc stay as they were. The hook, scripts and
recordings: `~/Library/Application Support/Claude/side-session-notes/cardtastic-stats-2026-11-30/`.

Seen on the phone: the page as it fills, a tapped day outlined with its deals on the line. Seen on the web (402x874): all 365 days and
every well come in, the first tap on a day. Not checked: an iPhone, the pulse's third beat by eye, a phone held sideways. Tests:
`playCalendar`, `dailyCalendar` and `solitaireStats`.
