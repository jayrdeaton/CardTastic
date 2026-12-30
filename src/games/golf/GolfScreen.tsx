// Golf solitaire screen: a 7-column all-face-up tableau + a single build-pile waste, dealt from a
// real stock. Architecturally the simplest game screen in this app - every move is exactly one
// card, always onto the same fixed destination (the waste/build pile), there's no suit-based
// foundation at all (so no engine/autoFoundation.ts cascade), and there's no multi-card run drag.
import { useVibration } from '@rific/feedback-press'
import { CardSizeProvider } from '@tastic/cards'
import type { ViewInstance } from '@tastic/hud/chrome'
import { useEffect, useMemo, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { cardLayoutForRow } from '@/components/cardLayout'
import { DealCardSpec, useDealAnimator } from '@/components/dealing/DealLayer'
import { dealStaggerMs, paceFaceUpDeal } from '@/components/dealing/dealSpring'
import { measureView } from '@/components/dealing/measureView'
import { useDragGhost } from '@/components/dragdrop/DragGhostLayer'
import { DropZone } from '@/components/dragdrop/DropZone'
import { GAME_CONTENT_PADDING, GameChrome } from '@/components/GameChrome'
import { useFittedCardWidth, useFittedGap, useGameLayout } from '@/components/gameLayout'
import { GameLoading } from '@/components/GameLoading'
import { hintStacking } from '@/components/hintGlow'
import { PileView } from '@/components/PileView'
import { StockWaste } from '@/components/StockWaste'
import { useCardSoundEffects } from '@/components/useCardSounds'
import { useGameSession } from '@/components/useGameSession'
import { PipFireworks } from '@/components/winning/PipFireworks'
import { useWinCascade, WinCascadeGhosts } from '@/components/winning/WinCascadeLayer'
import { GOLF_RULES } from '@/constants/gameRules'
import { PileRef } from '@/engine/gameTypes'
import { hintCountFor } from '@/engine/hint'
import { top } from '@/engine/pile'
import { computeScore } from '@/engine/score'
import { Card } from '@/engine/types'
import { golfVariant, type VariantId } from '@/engine/variants'
import { LossBanner } from '@/games/shared/LossBanner'
import { MoveInfo, UndoEntry } from '@/games/shared/undoTypes'
import { useColumnHandlers } from '@/games/shared/useColumnHandlers'
import { useDailyDeal, useDealSettings } from '@/games/shared/useDailyDeal'
import { useDeferredDeal } from '@/games/shared/useDeferredDeal'
import { useDerivedWinCheck } from '@/games/shared/useDerivedWinCheck'
import { useDimAfterDeal } from '@/games/shared/useDimAfterDeal'
import { useFlightConcurrency } from '@/games/shared/useFlightConcurrency'
import { useGameScreenBasics } from '@/games/shared/useGameScreenBasics'
import { useHint } from '@/games/shared/useHint'
import { useSaveInProgressBackstop } from '@/games/shared/useSaveInProgress'
import { useStuckLossCheck } from '@/games/shared/useStuckLossCheck'
import { useTableauMaxHeight } from '@/games/shared/useTableauMaxHeight'
import { useUndoStack } from '@/games/shared/useUndoStack'
import { useWasteMoves } from '@/games/shared/useWasteMoves'
import { useWinReveal } from '@/games/shared/useWinReveal'
import { sweptWaste, useWinStockSweep } from '@/games/shared/useWinStockSweep'
import { WinBanner } from '@/games/shared/WinBanner'
import { withGameProviders } from '@/games/shared/withGameProviders'
import { loadGameInProgress, SavedGame, saveGameInProgress } from '@/stores/gameInProgress'
import { dealSeed } from '@/stores/winnableDeals'

import { BOARD_MODEL } from './boardModel'
import { buildGolfDealSequence } from './dealSequence'
import { createGolfController, GolfState } from './rules'

const TABLEAU_COLUMNS = 7

export default withGameProviders(GolfScreenInner)

function GolfScreenInner() {
  const { styles, dropZones, recordDealWon, recordDealAbandoned, recordHintUsed, recordUndoUsed } = useGameScreenBasics(makeStyles)
  const { settings } = useDealSettings()
  // The rank-wrap rule the in-progress deal was actually dealt with - deliberately not re-derived
  // from `settings` every render, same reasoning SpiderScreen's own `numSuits` state has: a
  // mid-game settings change must never mutate the current deal's own rules. A useMemo (not a
  // useRef the way Klondike/Canfield's own draw-count settings use) - useDerivedWinCheck below
  // calls controller.isWon(state) synchronously during render, which react-hooks/refs correctly
  // flags for a ref-sourced controller (a genuine "invoked during render" case, not a false
  // positive) but not for a memoized one, same as Spider's own identical setup already proves
  // lint-clean.
  const [golfRankWrap, setGolfRankWrap] = useState(settings.golfRankWrap)
  // The deal's game under the rule it was dealt with: what its stats and par are kept for (engine/variants.ts).
  const variant = golfVariant(golfRankWrap)
  const controller = useMemo(() => createGolfController(golfRankWrap), [golfRankWrap])
  // Width the board may occupy - net of the side-chrome gutters in the wide (landscape) layout; the plain window width
  // (capped) in portrait. See gameLayout.ts.
  const { contentWidth, isWide } = useGameLayout()
  const { cardWidth: widthCardWidth, gap: widthGap } = cardLayoutForRow(contentWidth - GAME_CONTENT_PADDING * 2, TABLEAU_COLUMNS)
  // The width-derived size in portrait (unchanged); in the wide layout also shrunk until the whole board
  // (top row + the tallest starting column) fits the window's short axis - see boardModel.ts.
  const cardWidth = useFittedCardWidth(widthCardWidth, BOARD_MODEL)
  const gap = useFittedGap(widthGap, widthCardWidth, cardWidth, contentWidth - GAME_CONTENT_PADDING * 2, TABLEAU_COLUMNS)
  const tableauMaxHeight = useTableauMaxHeight(cardWidth)
  // Owns state/stateRef/commitState, the `flying` array, activeFlightCount, and undoBusyRef - see
  // useFlightConcurrency's own doc comment for the invariant this protects (undo needs full mutual
  // exclusion with everything else; tap/drag/stock-draw can all run concurrently with each other -
  // PATTERN_OVERLAP_GATE, same as Klondike's own KlondikeScreen.tsx). Destructured below so every
  // existing reference to `state`, `commitState`, `flying`, `startFlights`, `settleFlight`,
  // `undoBusyRef`, etc. keeps working unchanged.
  const flights = useFlightConcurrency<GolfState>()
  const { state, stateRef, commitState, flying, activeFlightCount, startFlights, settleFlight, undoBusyRef, reset: resetFlightConcurrency } = flights
  // Unlike Klondike (whose stock-draw undo entries carry move: null for a recycle - "nothing card-
  // shaped to fly") and Pyramid (same null convention for its pairing moves, which use a totally
  // different removedCards field instead of MoveInfo), every Golf move - a tableau card onto the
  // waste pile, or a stock draw - always has a real origin/destination and a real card to fly.
  // GolfController.drawStock returns null outright when the stock is empty (nothing applied, no
  // undo entry pushed at all) rather than a "successful but nothing moved" recycle result, so no
  // move shape here ever needs move: null. Mirrors FreeCell's/Yukon's own non-nullable
  // UndoEntry<TState, MoveInfo> instantiation instead of Klondike's/Pyramid's nullable default.
  const [undoStack, setUndoStack, undoStackRef] = useUndoStack<UndoEntry<GolfState, MoveInfo>>()
  const session = useGameSession()
  const ghost = useDragGhost()
  const { activeHint, handleHint, hintsUsedRef, resetHints } = useHint({ state, controller: () => controller, resolvePile, variant, recordHintUsed, ghost, dropZones, cardWidth })
  const deal = useDealAnimator()
  const stockViewRef = useRef<ViewInstance>(null)
  // The waste slot itself (StockWaste's wasteRef) - exactly card-sized, so its measured rect is the card's own. Used as the
  // win cascade's single chain origin (see runWinCascade) - the real waste top card is hidden once the win is revealed
  // (wasteTopCard below), same as every other game's own foundation/discard pile during its cascade.
  const wasteViewRef = useRef<ViewInstance>(null)
  const [dealHiddenIds, setDealHiddenIds] = useState<Set<string>>(new Set())
  // Nothing is dimmed while the deal is in the air; the whole board dims at once when it has landed (see useDimAfterDeal).
  const dimAfterDeal = useDimAfterDeal()
  const dealTokenRef = useRef(0)
  const scheduleDeal = useDeferredDeal(state, dealTokenRef, runDeal)
  const winCascade = useWinCascade()
  // A dead board - no move left and no stock to deal - is a loss here, as in Aces Up, recorded when the player leaves it (see useStuckLossCheck):
  // it used to just sit there with the clock running.
  const { stuck } = useStuckLossCheck(controller, state, variant, recordDealAbandoned, session)
  // Derived from `state` every render (see useDerivedWinCheck) rather than mirrored into its own
  // useState, same as Pyramid/Spider (not Klondike/FreeCell's useFoundationWinCheck) - Golf has no
  // suit-based foundation for a "won" flag to hang off, just "every tableau column is empty".
  const { won, recordedRef: recordedWinRef, pendingWinCascadeRef } = useDerivedWinCheck(controller, state, variant, session, dealTokenRef, recordDealWon, hintsUsedRef)
  // The Daily Deal this screen was opened for, if any: its seed deals the board, and a win goes to the server (useDailyDeal)
  const daily = useDailyDeal('golf', won, session)
  // activeFlightCount covers every ghost flight (tap, drag, stock draw, undo all claim one via startFlights before their first
  // await), dealHiddenIds the initial deal.
  const flightsLanded = activeFlightCount === 0 && dealHiddenIds.size === 0
  // A win with cards still in the stock deals them onto the waste once the winning card has landed, so the cascade takes off
  // with all 52 in one pile (see useWinStockSweep): the board shows its stock and waste through it.
  const winSweep = useWinStockSweep({ state, won, othersSettled: flightsLanded, deal, cardWidth, stockViewRef, wasteViewRef })
  // Nothing animating, the initial deal finished and a won board's leftover stock dealt - what the win celebration waits for
  // (see useWinReveal).
  const settled = flightsLanded && !winSweep.active
  // `won` is game state (clock, stat, save, undo/hint gating) and flips with the winning move; the
  // celebration - the waste pile giving way to the win cascade, fireworks, banner - waits until the
  // last card has flown onto the waste and landed. Hiding the waste top on `won` used to unregister
  // the very card the winning flight was measuring to land on, so that flight could not fly at all
  // and the card simply appeared (see the [state] flight effect below). A longer fallback than the
  // default when a sweep follows the last flight.
  const winRevealed = useWinReveal(won, settled, winSweep.revealMaxWaitMs)
  // The loss banner waits for the last card to land too.
  const lossRevealed = useWinReveal(stuck, settled)
  // The board the win cascade has taken over from (set once its ghosts are on screen - startChains' onShown, see
  // runWinCascade): once it IS the current state, and the win is revealed, the real waste top blanks - not a moment
  // earlier. Blanking on winRevealed alone left the waste slot EMPTY for the few frames it takes runWinCascade to measure
  // and mount the ghosts (the pile teleported away, then the ghosts appeared). Compared by identity (state is replaced
  // wholesale on every change) so an undo or a New Game un-blanks the pile with no reset to remember.
  const [cascadeHandoffFor, setCascadeHandoffFor] = useState<GolfState | null>(null)
  const vibration = useVibration()
  const { playCardSound, playInvalidSound } = useCardSoundEffects()
  // Which card (if any) should play its "nowhere to go" shake right now - see handleCardTap and
  // shakeAnimation.ts. Always exactly one card (Golf never drags/taps a run - every move is a
  // single card), unlike Klondike's own shake, which can cover a whole run.
  const [shake, setShake] = useState<{ cardId: string; token: number } | null>(null)
  const shakeTokenRef = useRef(0)

  // Takes the controller to deal with explicitly, rather than reading the outer `controller`
  // memo directly - `setGolfRankWrap` below only takes effect on the NEXT render, so a caller
  // whose own setting just changed (handleNewGame) must build and pass the new controller itself
  // instead of dealing with the current render's now-stale memoized one. Same shape Spider's own
  // startNewGame uses for its identical numSuits setting.
  function startNewGame(ctrl: ReturnType<typeof createGolfController>, dealt: VariantId) {
    const myToken = ++dealTokenRef.current
    const seed = daily?.seed ?? dealSeed(dealt, settings.winnableDeals)
    const s = ctrl.newGame(seed)
    setUndoStack([])
    resetHints()
    resetFlightConcurrency()
    clearPendingFlights()
    session.reset(seed)
    recordedWinRef.current = false
    winCascade.clear()
    winSweep.cancel()
    pendingWinCascadeRef.current = null

    // The starter card's id rides along in the same hidden-until-landed set as every tableau card -
    // harmless for PileView's own hiddenCardIds check (it never appears in a tableau column), and
    // lets wasteHiddenCount below (computed from this same set) reuse one mechanism for both.
    const dealtIds = new Set([...s.tableau.flat().map((c) => c.id), ...s.waste.map((c) => c.id)])
    setDealHiddenIds(dealtIds)
    dimAfterDeal.hold()
    scheduleDeal(myToken)
    commitState(s)
  }

  // Restores a previously saved board exactly as left - no deal-fly-in animation (this isn't a new
  // deal). Also restores the saved undo stack (falling back to empty for an older save written
  // before undo persistence existed - see SavedGame's own doc comment).
  function restoreGame(saved: SavedGame<GolfState, UndoEntry<GolfState, MoveInfo>>) {
    ++dealTokenRef.current
    // config is persisted as 0/1 (see the save effect below) since SavedGame.config is a plain
    // number - narrowed back to a boolean here, falling back to the live setting only if missing.
    const wrap = saved.config === 1 || saved.config === 0 ? saved.config === 1 : settings.golfRankWrap
    // Setting golfRankWrap here is enough to bring `controller` (a useMemo keyed on it) back in
    // sync by the same render that commits `state` below - both setters run inside the same batch,
    // same reasoning SpiderScreen's own restoreGame documents for its identical numSuits setting.
    setGolfRankWrap(wrap)
    setUndoStack(saved.undoStack ?? [])
    resetHints()
    resetFlightConcurrency()
    clearPendingFlights()
    session.restore(saved.moves, saved.elapsedSeconds, saved.run)
    recordedWinRef.current = false
    winSweep.cancel()
    setDealHiddenIds(new Set())
    dimAfterDeal.releaseNow()
    commitState(saved.state)
  }

  // Dealing a new game over one still in progress abandons it (counted as a loss) - GameChrome only
  // ever calls this after the player has confirmed that, or immediately when there's nothing to lose
  // (see components/GameChrome.tsx's warning dialog).
  function handleNewGame() {
    if (session.moves > 0 && !won) recordDealAbandoned(variant, { seconds: session.getElapsed(), moves: session.getMoves() })
    setGolfRankWrap(settings.golfRankWrap)
    startNewGame(createGolfController(settings.golfRankWrap), golfVariant(settings.golfRankWrap))
  }

  // Golf has no placeholder-deck trick (unlike FreeCell/Yukon) - it deals from a real stock pile,
  // so stockViewRef works exactly like Klondike's own stockViewRef. The one destination that isn't
  // a tableau column (buildGolfDealSequence's colIndex === -1 step, the starter card headed for the
  // waste pile) still resolves through the same ghost.cardRegistry.measure() call as every tableau
  // destination: StockWaste renders its wasteTop card via DraggableCard (see StockWaste.tsx), which
  // registers into this same shared CardRegistry on mount exactly like a tableau card does - so
  // there's no need for a dedicated view ref the way Pyramid's discard pile needed one (that one's a
  // plain, non-draggable PlayingCard, never CardRegistry-registered). Flies face-up throughout
  // (unlike Klondike's forced face-down flight) - every Golf card, tableau or starter, is genuinely
  // dealt face up (see rules.ts), matching how FreeCell's own face-up deal leaves step.card as-is.
  // Same dealTokenRef guard as every other async measurement here, for the same "New Game tapped
  // mid-measurement" reason.
  async function runDeal(s: GolfState, token: number) {
    const starter = s.waste[0]
    const sequence = buildGolfDealSequence(s.tableau, starter)
    const [origin, destinations] = await Promise.all([measureView(stockViewRef.current), Promise.all(sequence.map((step) => ghost.cardRegistry.measure(step.cardId)))])
    if (dealTokenRef.current !== token) return
    if (!origin) {
      setDealHiddenIds(new Set())
      dimAfterDeal.release()
      return
    }

    const built: DealCardSpec[] = []
    // A card whose destination can't be measured never enters `built`, so it would never reach the
    // onCardLanded callback that clears it from dealHiddenIds - stuck invisible for the whole hand (and
    // holding the win celebration back to its max wait). Unhide it instead, same fallback FreeCell's
    // runDeal/TriPeaks' starter use.
    const unresolvedIds: string[] = []
    sequence.forEach((step, i) => {
      const dest = destinations[i]
      if (!dest) {
        unresolvedIds.push(step.cardId)
        return
      }
      built.push({
        cardId: step.cardId,
        card: step.card,
        from: origin,
        to: { x: dest.x, y: dest.y },
        delayMs: step.visitOrder * dealStaggerMs(sequence.length)
      })
    })
    // Every card here flies face-up, so the deal is slowed to a pace where each one can actually be seen (see paceFaceUpDeal).
    const entries = paceFaceUpDeal(built)
    if (entries.length === 0) {
      setDealHiddenIds(new Set())
      dimAfterDeal.release()
      return
    }
    if (unresolvedIds.length > 0) {
      setDealHiddenIds((ids) => {
        if (unresolvedIds.every((id) => !ids.has(id))) return ids
        const next = new Set(ids)
        unresolvedIds.forEach((id) => next.delete(id))
        return next
      })
    }

    deal.start(
      entries,
      cardWidth,
      (cardId) => {
        if (dealTokenRef.current !== token) return
        setDealHiddenIds((ids) => {
          if (!ids.has(cardId)) return ids
          const next = new Set(ids)
          next.delete(cardId)
          return next
        })
      },
      () => {
        if (dealTokenRef.current !== token) return
        dimAfterDeal.release()
      }
    )
  }

  // Win cascade: a single chain, every card that ever landed on the waste/build pile (the tableau's
  // whole 35 cards plus the starter, in the order they arrived - the only "foundation-equivalent"
  // pile Golf has), reversed so the most-recently-placed (currently on top of the physical pile)
  // leads the chain, same convention as Pyramid's discard-pile cascade. Origin is wasteViewRef (see
  // its own doc comment above) - always mounted and card-sized whether or not the real top card is
  // drawn - rather than a per-card CardRegistry lookup. The measurement runs while the real waste top
  // is STILL on screen and the pile blanks only afterwards, once the ghosts are on screen
  // (cascadeHandoffFor, set from startChains' onShown - in the commit the ghosts appear, which waits
  // for the parked head's face to paint; see WinCascadeLayer's CascadeChains): blanking first left the
  // waste empty until the ghosts arrived, and blanking in the commit that mounted them showed a
  // blank-faced card there for a frame or two. An undo or New Game before then clears the cascade,
  // which drops the callback (and the hand-off is keyed to `s` anyway). If no chain can start (an
  // unmeasurable slot), the pile simply stays up under the banner instead of vanishing.
  // Same dealTokenRef guard as every other async measurement here.
  // The chain is the waste AFTER the win sweep (sweptWaste: whatever was left in the stock, dealt
  // on top), which has already landed by the reveal; if the reveal's fallback timer fired first, the
  // sweep is cut short here and the chain simply carries every card. Up to 52 cards in one chain at
  // the usual spacing, stringing out across the bounces behind its leader (as in Pyramid).
  async function runWinCascade(s: GolfState, gen: number) {
    winSweep.cancel()
    const origin = await measureView(wasteViewRef.current)
    const cards = sweptWaste(s).slice().reverse()
    if (dealTokenRef.current !== gen || !origin || cards.length === 0) return
    winCascade.startChains([{ cards, origin }], cardWidth, () => setCascadeHandoffFor(s))
  }

  // Same race as the deal effect above: measuring CardRegistry/a view ref synchronously inside
  // checkWin itself would find state from before the winning move's own registration effects have
  // run. Deferring to a [state]-keyed effect guarantees everything has already committed. Also waits
  // for winRevealed (the last card has landed and the finished board has held a beat) - the cascade
  // replaces the waste pile's real cards, so it must not start while the winning card is in the air.
  useEffect(() => {
    const pending = pendingWinCascadeRef.current
    if (!pending || !state || !winRevealed) return
    pendingWinCascadeRef.current = null
    runWinCascade(state, pending.gen)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, winRevealed])

  // How a move, a draw and an undo are made: every card goes onto the waste, whichever triggered it (see useWasteMoves).
  const { completeMove, handleDrawStock, handleUndo, clearPendingFlights } = useWasteMoves<GolfState>({
    flights,
    controller,
    resolvePile,
    undoStackRef,
    setUndoStack,
    session,
    won,
    stopWin: () => {
      winCascade.clear()
      winSweep.cancel()
    },
    ghost,
    cardWidth,
    dealTokenRef,
    stockViewRef,
    wasteViewRef
  })

  // Resumes a saved board if one exists, otherwise deals fresh. The shell's play route (PlayRoute) remembers this game
  // for a cold launch to come back to while this screen is mounted (`resumable`, games/<id>/definition.ts).
  useEffect(() => {
    loadGameInProgress<GolfState, UndoEntry<GolfState, MoveInfo>>('golf').then((saved) => {
      if (saved) restoreGame(saved)
      else startNewGame(controller, variant)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Saves after every move/undo/fresh-deal (all flow through setState). Gated on !won so a just-won
  // deal doesn't get checkpointed as still in-progress - since `won` is derived fresh from `state` on
  // every render, undoing back out of a won position re-enables saving again on that same render.
  // Deliberately NOT also keyed on a ticking elapsed-seconds value the way an earlier version of this
  // effect was: `session.getElapsed()` computes the true current elapsed from wall-clock time on demand
  // (see useGameSession.ts), but a save still holds the elapsed time from when it was made, so
  // useSaveInProgressBackstop saves again every 10s, when the screen is left, and when the app is
  // backgrounded.
  useEffect(() => {
    if (state && !won && !stuck) saveGameInProgress('golf', { state, undoStack, moves: session.moves, elapsedSeconds: session.getElapsed(), run: session.getRun(), config: golfRankWrap ? 1 : 0 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, won, stuck, golfRankWrap, undoStack])
  useSaveInProgressBackstop(!!state && !won && !stuck, () => {
    if (state && !won && !stuck) saveGameInProgress('golf', { state, undoStack, moves: session.moves, elapsedSeconds: session.getElapsed(), run: session.getRun(), config: golfRankWrap ? 1 : 0 })
  })

  function resolvePile(ref: PileRef, s: GolfState): Card[] | null {
    if (ref.zone === 'tableau') return s.tableau[ref.index] ?? null
    return ref.zone === 'waste' ? s.waste : null
  }

  // Tapping a tableau column's top card sends it to the waste pile if legal - Golf has exactly one
  // possible destination (autoMoveHint either finds that one move or returns null), so unlike
  // Klondike/Yukon's own tap-to-move there's no "best of several destinations" ranking here at all.
  async function handleCardTap(ref: PileRef, cardId: string, measure: () => Promise<{ x: number; y: number }>) {
    if (won || !state || !controller.autoMoveHint) return
    if (undoBusyRef.current) return // see PATTERN_OVERLAP_GATE - undo still holds full exclusion
    const move = controller.autoMoveHint(state, ref, cardId)
    if (!move) {
      // Nowhere legal to go - shake the card so the tap reads as "received, just stuck" rather than
      // a dead press, with a short haptic tap alongside. Deliberately never calls measure() - this
      // branch has no use for the tapped card's position (see PileView.tsx's onPress doc comment).
      setShake({ cardId, token: ++shakeTokenRef.current })
      vibration.short()
      playInvalidSound()
      return
    }

    // Claimed synchronously before the await below (see PATTERN_OVERLAP_GATE) - so undo (the only
    // thing that still waits on activeFlightCountRef) sees this tap as in-flight for its whole
    // duration, not just once completeMove lands one.
    startFlights(1)
    const origin = await measure()
    // Reads via stateRef.current, not the closure `state` - see useWasteMoves.
    const current = stateRef.current
    const card = current && ref.zone === 'tableau' ? top(current.tableau[ref.index]) : undefined
    if (!card || undoBusyRef.current) {
      settleFlight()
      return
    }

    // No buzz here: a tap's is its press's own, at touch-down (every card is a feedback-press Pressable).
    playCardSound()
    const flight = ghost.show({ cards: [card], offsetStep: 0, cardWidth }, { x: origin.x, y: origin.y })

    if (!completeMove(move.from, move.to, cardId, flight)) {
      flight.hide()
      settleFlight()
    }
  }

  // Each column's drag config and tap handler, built once so PileView's memo holds: a column re-renders only when it changes.
  const columns = useColumnHandlers(state?.tableau.length ?? 0, dropZones, COLUMN_RUNS, {
    // Claims a flight slot so undo sees the drop as in flight for its whole duration (activeFlightCountRef); refused while an
    // undo runs (see useCardMoves on why undo holds full mutual exclusion).
    onDrop: (colIndex, to, _count, anchorCardId, flight) => {
      if (undoBusyRef.current) return false
      startFlights(1)
      if (!completeMove({ zone: 'tableau', index: colIndex }, to, anchorCardId, flight)) {
        settleFlight()
        return false
      }
      return true
    },
    onPressCard: (colIndex, card, _indexFromTop, measure) => handleCardTap({ zone: 'tableau', index: colIndex }, card.id, measure)
  })

  if (!state) return <GameLoading />

  // Hidden only once the win is REVEALED, not the moment it is won - the winning card is still flying
  // onto this pile until then, and its flight measures the registered waste top to land on - AND the
  // cascade has taken over (cascadeHandoffFor === state): its ghosts are on screen by the commit this
  // blanks, so the pile is never seen empty. Not on winRevealed alone: runWinCascade measures first.
  // The waste as shown: on a won board, with every leftover stock card the win sweep has landed on it.
  const shownWaste = winSweep.waste
  const wasteTopCard = winRevealed && cascadeHandoffFor === state ? undefined : top(shownWaste)
  // Combines two independent reasons the waste top slot might need to stay visually covered by a
  // ghost a beat longer than the real state already shows: the initial deal's starter card (still in
  // dealHiddenIds until its own deal ghost lands - see startNewGame) and an ordinary post-deal flight
  // landing there (a tableau tap/drag move, or a stock draw). The two never overlap in practice (the
  // deal finishes before any real move can happen), but Math.max reads correctly either way.
  const wasteHiddenByDeal = wasteTopCard && dealHiddenIds.has(wasteTopCard.id) ? 1 : 0
  const wasteHiddenByFlight = flying.filter((f) => f.to.zone === 'waste').reduce((sum, f) => sum + f.count, 0)
  const wasteHiddenCount = Math.max(wasteHiddenByDeal, wasteHiddenByFlight)

  return (
    <CardSizeProvider width={cardWidth}>
      <GameChrome onUndoUsed={() => recordUndoUsed(variant)} title='Golf' onNewGame={handleNewGame} onUndo={handleUndo} undoDisabled={undoStack.length === 0} onHint={handleHint} autoHintKey={state} hintShowing={!!activeHint} hintDisabled={won || stuck} won={won} winRevealed={winRevealed} hasProgress={session.moves > 0} getElapsedSeconds={session.getElapsed} pauseClock={session.setPaused} variant={variant} clockRunning={session.started && !won && !stuck} movesCount={session.moves} rules={GOLF_RULES}>
        {/* No foundation row at all (unlike Klondike/FreeCell/Yukon) - Golf has no suit-based
        foundation, just the stock/waste pair. Narrower than the tableau below, so it's centered
        above it by GameChrome's own content styling rather than stretched/pinned to an edge. */}
        {/* Wide layout: cards shrink to fit the window's height (see boardModel.ts), so the tableau row can
        end up narrower than the content column, and `alignSelf: 'flex-end'` would then pin the stock/waste
        to the column's edge instead of the tableau's. There the row is given the tableau row's exact width
        (centered like it) with the pair right-aligned inside it - portrait keeps the plain flex-end row. */}
        <View style={[styles.topRow, isWide && styles.topRowWide, isWide && { width: cardWidth * TABLEAU_COLUMNS + gap * (TABLEAU_COLUMNS - 1) }]}>
          <StockWaste
            canRecycle={false}
            dropZones={dropZones}
            stockTopCard={winSweep.stockTopCard}
            wasteTop={wasteTopCard}
            wasteUnder={wasteTopCard ? shownWaste[shownWaste.length - 2] : undefined}
            wasteHiddenCount={wasteHiddenCount}
            // While the starter card is still being dealt, the waste is really empty: without this the slot painted its frozen
            // 'card from before the flight' under the ghost - the starter itself on a first deal, the last game's top card on New
            // Game - face up beside the stock for the whole deal.
            settledWasteTop={wasteHiddenByDeal ? null : undefined}
            wasteHinted={hintCountFor(activeHint, { zone: 'waste', index: 0 }) > 0}
            stockHinted={activeHint?.kind === 'drawStock'}
            cardWidth={cardWidth}
            gap={gap}
            onDrawStock={handleDrawStock}
            // The waste top card is never draggable or tappable on its own in Golf - it's a passive
            // drop target for the tableau's top cards, never a move source. onWastePress/onWasteDrop
            // are required props on StockWaste (no optional variant exists - confirmed from its own
            // prop types), so these are genuine no-ops rather than omitted: a tap does nothing, and a
            // "drop" of the waste-top card onto itself always fails, snapping any accidental pick-up
            // right back into place instead of ever applying a move.
            onWastePress={() => {}}
            onWasteDrop={() => false}
            stockRef={stockViewRef}
            wasteRef={wasteViewRef}
          />
        </View>

        <View style={[styles.tableauRow, { gap }]}>
          {state.tableau.map((col, colIndex) => {
            // Only ever true during an undo flying a card back into this column - a forward Golf
            // move's destination is always the waste pile, never a tableau column.
            const hiddenCount = flying.filter((f) => f.to.zone === 'tableau' && f.to.index === colIndex).reduce((sum, f) => sum + f.count, 0)
            return (
              <DropZone key={colIndex} registry={dropZones} pileRef={{ zone: 'tableau', index: colIndex }} style={[hintStacking(hintCountFor(activeHint, { zone: 'tableau', index: colIndex }) > 0), styles.tableauColumn, { width: cardWidth }]}>
                {/* dimUnplayable: Golf has no multi-card runs at all - getRunCount below is
                unconditionally 1 for the true top card and 0 for everything else, so every buried
                card in a column is permanently unplayable, not just sometimes-stuck like
                FreeCell/Spider's suit/color-broken runs. Still the same "face-up but not a legal
                move source" cue those need. */}
                <PileView cards={col} onPressCard={columns.onPressCard[colIndex]} maxHeight={tableauMaxHeight} drag={columns.drag[colIndex]} hiddenCount={hiddenCount} hiddenCardIds={dealHiddenIds} dimUnplayable={settings.dimUnplayable && !dimAfterDeal.held} shakeCardId={shake?.cardId} shakeToken={shake?.token} hintCount={hintCountFor(activeHint, { zone: 'tableau', index: colIndex })} />
              </DropZone>
            )
          })}
        </View>
      </GameChrome>
      {/* Fireworks and the bouncing cascade both paint above the whole board by plain sibling order
      (see WinCascadeGhosts' own doc comment for why nesting depth alone can't do this) - the win
      banner comes last of all three so it's the one thing guaranteed to sit on top of the animation,
      not buried under it. */}
      {winRevealed && <PipFireworks />}
      <WinCascadeGhosts />
      {winRevealed && <WinBanner elapsedSeconds={session.getElapsed()} moves={session.moves} score={computeScore(session.moves, session.getElapsed())} variant={variant} onNewGame={handleNewGame} />}
      {lossRevealed && !won && <LossBanner onNewGame={handleNewGame} onUndo={handleUndo} />}
    </CardSizeProvider>
  )
}

// Only a column's top card can be played (useColumnHandlers' getRunCount).
const COLUMN_RUNS = { getRunCount: (indexFromTop: number) => (indexFromTop === 0 ? 1 : 0) }

function makeStyles() {
  return StyleSheet.create({
    tableauColumn: {},
    tableauRow: {
      flexDirection: 'row',
      paddingBottom: 20
    },
    topRow: {
      // Right-aligned to land on the tableau's own right edge below - Klondike/Spider/Canfield
      // all put their stock pile at that same right edge, and Golf's own waste+stock pair (with
      // no foundations to balance against on the left, unlike Klondike) previously just centered
      // under the tableau instead of matching them. Only right while the tableau row spans the whole
      // content column (portrait) - the wide layout overrides it inline, see the topRow JSX.
      alignSelf: 'flex-end',
      flexDirection: 'row',
      marginBottom: 16
    },
    // Wide layout: same row, but centered like the tableau row and given that row's width inline (it
    // depends on the fitted card size), with the stock/waste pair right-aligned inside it.
    topRowWide: {
      alignSelf: 'center',
      justifyContent: 'flex-end'
    }
  })
}
