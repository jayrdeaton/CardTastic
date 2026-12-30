// Forty Thieves solitaire screen: 8 foundations (dynamically assigned, 2 decks x 4 suits), 10
// tableau columns building down by suit, single-card stock/waste (draw-1, no recycle). Closest
// architecturally to Canfield/Klondike (same imperative checkWin-after-applyMove flow, same
// tap-to-move/drag/undo/auto-play shape), simplified by having no reserve pile and no cyclic
// wraparound - see rules.ts for the full rules and for why its own auto-play-to-foundation is a
// scoped reimplementation rather than a reuse of engine/autoFoundation.ts.
import { CardSizeProvider, faceUpFanOffset } from '@tastic/cards'
import { runMove } from '@tastic/cardtastic-engine'
import type { ViewInstance } from '@tastic/hud/chrome'
import { useEffect, useMemo, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { cardLayoutForRow, SPLIT_TOP_ROW_MIN_GAP, splitTopRowGroupGap } from '@/components/cardLayout'
import { DealCardSpec, useDealAnimator } from '@/components/dealing/DealLayer'
import { dealStaggerMs, paceFaceUpDeal } from '@/components/dealing/dealSpring'
import { measureView } from '@/components/dealing/measureView'
import { useDragGhost } from '@/components/dragdrop/DragGhostLayer'
import { DropZone } from '@/components/dragdrop/DropZone'
import { GAME_CONTENT_PADDING, GameChrome } from '@/components/GameChrome'
import { useGameLayout } from '@/components/gameLayout'
import { GameLoading } from '@/components/GameLoading'
import { hintStacking } from '@/components/hintGlow'
import { PileView } from '@/components/PileView'
import { StockWaste } from '@/components/StockWaste'
import type { UndoRequestOptions } from '@/components/undoHold'
import { useCardSoundEffects } from '@/components/useCardSounds'
import { useGameSession } from '@/components/useGameSession'
import { PipFireworks } from '@/components/winning/PipFireworks'
import { ChainSpec, useWinCascade, WinCascadeGhosts } from '@/components/winning/WinCascadeLayer'
import { FORTYTHIEVES_RULES } from '@/constants/gameRules'
import { AutoCompleteStep } from '@/engine/autoFoundation'
import { FOUNDATION_SUITS } from '@/engine/foundation'
import { AccessibleCard, PileRef } from '@/engine/gameTypes'
import { hintCountFor } from '@/engine/hint'
import { isDescendingSameSuit, runCountFrom, top } from '@/engine/pile'
import { computeScore } from '@/engine/score'
import { Card } from '@/engine/types'
import { fortyThievesVariant } from '@/engine/variants'
import { useCascadeFeedback } from '@/games/shared/cascadeFeedback'
import { FoundationCell } from '@/games/shared/FoundationCell'
import { LossBanner } from '@/games/shared/LossBanner'
import { MoveInfo, UndoEntry } from '@/games/shared/undoTypes'
import { useAutoFinish } from '@/games/shared/useAutoFinish'
import { useAutoFoundationCascade } from '@/games/shared/useAutoFoundationCascade'
import { useCardMoves } from '@/games/shared/useCardMoves'
import { useColumnHandlers } from '@/games/shared/useColumnHandlers'
import { useDailyDeal, useDealSettings } from '@/games/shared/useDailyDeal'
import { useDeferredDeal } from '@/games/shared/useDeferredDeal'
import { useDimAfterDeal } from '@/games/shared/useDimAfterDeal'
import { UndoGate, useFlightConcurrency } from '@/games/shared/useFlightConcurrency'
import { useFoundationWinCheck } from '@/games/shared/useFoundationWinCheck'
import { useGameScreenBasics } from '@/games/shared/useGameScreenBasics'
import { useHint } from '@/games/shared/useHint'
import { useSaveInProgressBackstop } from '@/games/shared/useSaveInProgress'
import { useStuckLossCheck } from '@/games/shared/useStuckLossCheck'
import { useTableauMaxHeight } from '@/games/shared/useTableauMaxHeight'
import { useTapToMove } from '@/games/shared/useTapToMove'
import { useUndoStack } from '@/games/shared/useUndoStack'
import { useWinReveal } from '@/games/shared/useWinReveal'
import { WinBanner } from '@/games/shared/WinBanner'
import { withGameProviders } from '@/games/shared/withGameProviders'
import { loadGameInProgress, SavedGame, saveGameInProgress } from '@/stores/gameInProgress'
import { dealSeed } from '@/stores/winnableDeals'

import { buildFortyThievesDealSequence } from './dealSequence'
import { canAutoFinish, createFortyThievesController, FortyThievesState, isFullyAutoCompletableWithDraws, nextAutoCompleteMoveWithDraws, nextFinishMove } from './rules'

const TABLEAU_COLUMNS = 10
const NUM_FOUNDATIONS = 8
const WASTE: PileRef = { zone: 'waste', index: 0 }

function makeStyles() {
  return StyleSheet.create({
    foundationSlot: {},
    foundationsGroup: {
      flexDirection: 'row'
    },
    tableauColumn: {},
    tableauRow: {
      flexDirection: 'row',
      paddingBottom: 20
    },
    topRow: {
      alignItems: 'flex-start',
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: 16
    }
  })
}

export default withGameProviders(FortyThievesScreenInner)

function FortyThievesScreenInner() {
  const { styles, dropZones, recordDealWon, recordDealAbandoned, recordHintUsed, recordUndoUsed } = useGameScreenBasics(makeStyles)
  const { settings } = useDealSettings()
  // The move-style rule the in-progress deal was actually dealt with - deliberately not
  // re-derived from `settings` every render, same reasoning KlondikeScreen's own `klondikeDraw`
  // state has: a mid-game settings change must never mutate the current deal's own rules.
  const controllerRef = useRef(createFortyThievesController(settings.fortyThievesRunMoves))
  const [runMoves, setRunMoves] = useState(settings.fortyThievesRunMoves)
  // The deal's game under the rule it was dealt with: what its stats and par are kept for (engine/variants.ts).
  const variant = fortyThievesVariant(runMoves)
  // Owns state/stateRef/commitState, the `flying` array, activeFlightCount, and undoBusyRef - see
  // useFlightConcurrency's own doc comment for the invariant this protects (undo needs full mutual
  // exclusion with everything else; tap/drag/auto-play/stock-draw can all run concurrently with
  // each other - PATTERN_OVERLAP_GATE). Destructured below so every existing reference to `state`,
  // `commitState`, `flying`, `startFlights`, `settleFlight`, `undoBusyRef`, etc. keeps working
  // unchanged.
  const flights = useFlightConcurrency<FortyThievesState>()
  const { state, stateRef, commitState, flying, beginFlying, isLanding, shrinkLanding, activeFlightCount, startFlights, settleFlight, undoBusyRef, runUndo, reset: resetFlightConcurrency } = flights
  const [undoStack, setUndoStack, undoStackRef] = useUndoStack<UndoEntry<FortyThievesState>>()
  const session = useGameSession()
  // Width the board may occupy - net of the side-chrome gutters in the wide (landscape) layout; the plain window width
  // (capped) in portrait. See gameLayout.ts.
  const { contentWidth } = useGameLayout()
  // The tableau's gap floor is doubled so the top row can squeeze its foundations and its waste/stock pair to half of it
  // and pool the rest between the two groups - see SPLIT_TOP_ROW_MIN_GAP.
  // Sized by the width alone, in both layouts: in the wide layout a column too long for the ~400pt of height scrolls
  // rather than shrinking every card to fit it (Jay, 2026-10-14: big cards in landscape, and scroll a bit sometimes).
  const { cardWidth, gap } = cardLayoutForRow(contentWidth - GAME_CONTENT_PADDING * 2, TABLEAU_COLUMNS, SPLIT_TOP_ROW_MIN_GAP)
  const topRowGroupGap = splitTopRowGroupGap(gap)
  const tableauMaxHeight = useTableauMaxHeight(cardWidth)
  const ghost = useDragGhost()
  const { activeHint, handleHint, hintsUsedRef, resetHints } = useHint({ state, controller: () => controllerRef.current, resolvePile, variant, recordHintUsed, ghost, dropZones, cardWidth })
  const deal = useDealAnimator()
  const stockViewRef = useRef<ViewInstance>(null)
  // The waste slot itself (StockWaste's wasteRef) - exactly card-sized, and where the top card sits.
  const wasteViewRef = useRef<ViewInstance>(null)
  const [dealHiddenIds, setDealHiddenIds] = useState<Set<string>>(new Set())
  // Nothing is dimmed while the deal is in the air; the whole board dims at once when it has landed (see useDimAfterDeal).
  const dimAfterDeal = useDimAfterDeal()
  const dealTokenRef = useRef(0)
  const scheduleDeal = useDeferredDeal(state, dealTokenRef, runDeal)
  const winCascade = useWinCascade()
  // Same rules as controllerRef.current (runMoves is set beside it everywhere), memoized so isStuck can run during render.
  const stuckController = useMemo(() => createFortyThievesController(runMoves), [runMoves])
  // A dead board - no move left and no stock to deal - is a loss here, as in Aces Up, recorded when the player leaves it (see useStuckLossCheck):
  // it used to just sit there with the clock running.
  const { stuck } = useStuckLossCheck(stuckController, state, variant, recordDealAbandoned, session)
  // Reads controllerRef.current live inside isWon (rather than passing controllerRef.current
  // directly, which would freeze this render's controller into checkWin's closure) - matches
  // KlondikeScreen's identical fix, so a straggling call from a stale render's closure chain still
  // checks against the CURRENT controller, same as every other controllerRef.current read in this
  // file.
  const { won, setWon, recordedWinRef, pendingWinCascadeRef, checkWin } = useFoundationWinCheck({ isWon: (s: FortyThievesState) => controllerRef.current.isWon(s) }, variant, session, dealTokenRef, recordDealWon, hintsUsedRef)
  // The Daily Deal this screen was opened for, if any: its seed deals the board, and a win goes to the server (useDailyDeal)
  const daily = useDailyDeal('fortythieves', won, session)
  // Nothing animating and the initial deal finished - what the auto-play hook below waits for, and
  // what the win celebration waits for too (see useWinReveal).
  const settled = activeFlightCount === 0 && dealHiddenIds.size === 0
  // `won` is game state (clock, stat, save, undo/hint gating) and flips with the winning move; the
  // celebration - foundations giving way to the win cascade, fireworks, banner - waits until the
  // last card has flown in and landed, so it is never hidden mid-flight (which used to make it
  // simply appear) and the finished board reads for a beat first.
  const winRevealed = useWinReveal(won, settled)
  // The loss banner waits for the last card to land too.
  const lossRevealed = useWinReveal(stuck, settled)
  // The board the win cascade has taken over from, and which piles it took over (set once its ghosts are on screen -
  // startChains' onShown, see runWinCascade): once it IS the current state, and the win is revealed, exactly those piles
  // blank their real cards - not a moment earlier. Compared by identity (state is replaced wholesale on every change), so
  // an undo or a New Game un-blanks the piles with no reset to remember.
  const [cascadeHandoff, setCascadeHandoff] = useState<{ state: FortyThievesState; piles: ReadonlySet<number> } | null>(null)
  /** One ref per foundation slot's own container (see FoundationCell's slotRef) - measured
   * independently of CardRegistry so the win cascade can still find each pile's screen position
   * after its real top card has been hidden (won-gated, see the foundation row below). */
  const foundationSlotRefs = useRef<(ViewInstance | null)[]>(new Array(NUM_FOUNDATIONS).fill(null))
  const { playCardSound, hapticCard } = useCardSoundEffects()
  const cascadeFeedback = useCascadeFeedback(playCardSound, hapticCard)

  function startNewGame() {
    const myToken = ++dealTokenRef.current
    // A cascade or finish still running from the old deal must not carry on into this one, and a deal that happens to be
    // solved is not filed away until the player moves (see useAutoFoundationCascade's disarm, useAutoFinish's suppress).
    finish.suppress()
    cascade.disarm()
    controllerRef.current = createFortyThievesController(settings.fortyThievesRunMoves)
    setRunMoves(settings.fortyThievesRunMoves)
    const seed = daily?.seed ?? dealSeed(fortyThievesVariant(settings.fortyThievesRunMoves), settings.winnableDeals)
    const s = controllerRef.current.newGame(seed)
    setUndoStack([])
    resetHints()
    resetFlightConcurrency()
    clearPendingFlights()
    session.reset(seed)
    setWon(false)
    recordedWinRef.current = false
    winCascade.clear()
    pendingWinCascadeRef.current = null

    setDealHiddenIds(new Set(s.tableau.flat().map((c) => c.id)))
    dimAfterDeal.hold()
    scheduleDeal(myToken)
    commitState(s)
  }

  // Restores a previously saved board exactly as left - no deal-fly-in animation (this isn't a
  // new deal). Also restores the saved undo stack (falling back to empty for an older save
  // written before undo persistence existed - see SavedGame's own doc comment).
  function restoreGame(saved: SavedGame<FortyThievesState>) {
    ++dealTokenRef.current
    // Nothing auto-plays on a resumed board until the player's own next play of a card to a foundation (the cascade, and the
    // finish if the board is solved).
    finish.suppress()
    cascade.disarm()
    // config is persisted as 0/1 (see the save effect below) since SavedGame.config is a plain
    // number - narrowed back to a boolean here, falling back to the live setting only if missing.
    const moves = saved.config === 1 || saved.config === 0 ? saved.config === 1 : settings.fortyThievesRunMoves
    controllerRef.current = createFortyThievesController(moves)
    setRunMoves(moves)
    setUndoStack(saved.undoStack ?? [])
    resetHints()
    resetFlightConcurrency()
    clearPendingFlights()
    session.restore(saved.moves, saved.elapsedSeconds, saved.run)
    setWon(false)
    recordedWinRef.current = false
    setDealHiddenIds(new Set())
    dimAfterDeal.releaseNow()
    commitState(saved.state)
  }

  function handleNewGame() {
    if (session.moves > 0 && !won) recordDealAbandoned(variant, { seconds: session.getElapsed(), moves: session.getMoves() })
    startNewGame()
  }

  // Every card here is genuinely dealt face up (see rules.ts) - flies showing its real face
  // throughout, same as FreeCell's/Golf's own all-face-up deal.
  async function runDeal(s: FortyThievesState, token: number) {
    const sequence = buildFortyThievesDealSequence(s.tableau)
    const [origin, destinations] = await Promise.all([measureView(stockViewRef.current), Promise.all(sequence.map((step) => ghost.cardRegistry.measure(step.cardId)))])
    if (dealTokenRef.current !== token) return
    if (!origin) {
      setDealHiddenIds(new Set())
      dimAfterDeal.release()
      return
    }

    const built: DealCardSpec[] = []
    sequence.forEach((step, i) => {
      const dest = destinations[i]
      if (!dest) return
      built.push({ cardId: step.cardId, card: step.card, from: origin, to: { x: dest.x, y: dest.y }, delayMs: step.visitOrder * dealStaggerMs(sequence.length) })
    })
    // Every card here flies face-up, so the deal is slowed to a pace where each one can actually be seen (see paceFaceUpDeal).
    const entries = paceFaceUpDeal(built)
    if (entries.length === 0) {
      setDealHiddenIds(new Set())
      dimAfterDeal.release()
      return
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

  // Foundation piles are guaranteed full (13 cards each) the instant isWon() is true - measures
  // each pile's own slot container (see foundationSlotRefs/FoundationCell's slotRef), which is
  // card-sized and always mounted, whether or not the pile's real cards are drawn. Chains each pile
  // top-first (King) down to bottom-last (Ace).
  //
  // The real cards blank only once the ghosts that replace them are on screen (cascadeHandoff, set from startChains'
  // onShown - in the commit the ghosts appear, which waits for their parked faces to paint; see WinCascadeLayer's
  // CascadeChains): blanking them when the win is revealed instead, and starting the chains from the async continuation
  // that follows, left every pile empty for the frames in between, and blanking them in the commit that mounted the
  // ghosts showed blank-faced cards for a frame or two. An undo or New Game before then clears the cascade, which drops
  // the callback (and the hand-off is keyed to `s` anyway). A pile whose chain could not start (no measurable slot) keeps
  // its real cards, and if no chain can start at all the piles simply stay up under the banner instead of vanishing (an
  // empty cascade never calls onShown).
  async function runWinCascade(s: FortyThievesState, gen: number) {
    const origins = await Promise.all(foundationSlotRefs.current.map((view) => measureView(view)))
    if (dealTokenRef.current !== gen) return
    const chains: ChainSpec[] = []
    const handedOff = new Set<number>()
    s.foundation.forEach((pile, index) => {
      const origin = origins[index]
      if (!origin || pile.length === 0) return
      chains.push({ cards: pile.slice().reverse(), origin })
      handedOff.add(index)
    })
    winCascade.startChains(chains, cardWidth, () => setCascadeHandoff({ state: s, piles: handedOff }))
  }

  // Held back until the win is REVEALED (not merely won): the cascade takes over from the
  // foundations' real cards, which must stay put until the last flight has landed on them.
  useEffect(() => {
    const pending = pendingWinCascadeRef.current
    if (!pending || !state || !winRevealed) return
    pendingWinCascadeRef.current = null
    runWinCascade(state, pending.gen)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, winRevealed])

  // How a move is made, whichever triggered it (a tap, a drop, an auto-play), and the flights waiting for its commit (see useCardMoves).
  const { completeMove, firePlay, attemptDrop, queueFlight, clearPendingFlights } = useCardMoves<FortyThievesState>({
    flights,
    controller: () => controllerRef.current,
    resolvePile,
    pushUndo,
    session,
    checkWin,
    onPlayerMove: (from, to) => {
      cascade.afterPlayerMove(to)
      finish.afterPlayerMove(from)
    },
    isCascadeArmed: (): boolean => cascade.isArmed(),
    ghost,
    dropZones,
    cardWidth,
    dealTokenRef,
    slotView: (pile) => (pile.zone === 'foundation' ? foundationSlotRefs.current[pile.index] : pile.zone === 'waste' ? wasteViewRef.current : pile.zone === 'stock' ? stockViewRef.current : null)
  })

  // Auto-play-to-foundation has two halves. This one only ever follows the player's own play of a card to a foundation -
  // see useAutoFoundationCascade for the trigger model (afterPlayerMove, called from onPlayerMove above; any
  // other move of theirs and a stock draw stop it), and rules.ts's own header comment on why this game only ever
  // fires once the whole remaining deal is provably clearable (no continuous "safe" heuristic,
  // unlike Klondike/FreeCell/Yukon/Canfield - no computeNextStep fallback to one below either).
  // It steps aside once the board is solved (computeNextStep), where the finish below takes over.
  const cascade = useAutoFoundationCascade<FortyThievesState>({
    state,
    isLanding,
    getState: () => stateRef.current,
    enabled: () => settings.autoMoveToFoundation,
    isBusy: () => undoBusyRef.current,
    computeNextStep,
    firePlay,
    fireDraw: handleDrawStock,
    fireDrawAndPlay,
    beat: cascadeFeedback
  })
  // The finish: once the board is solved (the stock and waste empty, every card able to go up - rules.ts's canAutoFinish),
  // the rest files away on its own, at a pace that ramps up - after any move of the player's that leaves it that way, or the
  // cascade a foundation play set off (see useAutoFinish). Both read the live controller (it is replaced every deal).
  const finish = useAutoFinish<FortyThievesState>({
    state,
    enabled: () => settings.autoMoveToFoundation,
    isBusy: () => undoBusyRef.current,
    getState: () => stateRef.current,
    canFinish: (s) => canAutoFinish(controllerRef.current, s),
    nextMove: (s) => nextFinishMove(controllerRef.current, s),
    isLanding,
    firePlay,
    beat: cascadeFeedback
  })

  useEffect(() => {
    loadGameInProgress<FortyThievesState>('fortythieves').then((saved) => {
      if (saved) restoreGame(saved)
      else startNewGame()
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Deliberately not keyed on a ticking elapsed-seconds value: `session.getElapsed()` computes the true
  // current elapsed from wall-clock time on demand (see useGameSession.ts), but a save still holds the
  // elapsed time from when it was made, so useSaveInProgressBackstop saves again every 10s, when the
  // screen is left, and when the app is backgrounded.
  useEffect(() => {
    if (state && !won && !stuck) saveGameInProgress('fortythieves', { state, undoStack, moves: session.moves, elapsedSeconds: session.getElapsed(), run: session.getRun(), config: runMoves ? 1 : 0 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, won, stuck, runMoves, undoStack])
  useSaveInProgressBackstop(!!state && !won && !stuck, () => {
    if (state && !won && !stuck) saveGameInProgress('fortythieves', { state, undoStack, moves: session.moves, elapsedSeconds: session.getElapsed(), run: session.getRun(), config: runMoves ? 1 : 0 })
  })

  function pushUndo(prev: FortyThievesState, move: MoveInfo | null) {
    setUndoStack((stack) => [...stack, { state: prev, move }])
  }

  // One undo per call - see useFlightConcurrency's runUndo.
  function handleUndo(opts?: UndoRequestOptions) {
    return runUndo(undoGate, revertTopUndo, opts)
  }

  // Every undo - a draw included - takes its cards back off the pile they went to, so it overlaps the
  // undos before it once nothing is still landing there. One that lands on the waste also waits for
  // the waste to be quiet: its frozen top expects one arrival at a time.
  function undoGate(): UndoGate {
    const entry = undoStackRef.current[undoStackRef.current.length - 1]
    const current = stateRef.current
    if (!entry || !current) return null
    const { move } = entry
    if (!move) return 'exclusive'
    const lands = move.from.zone === 'waste' ? [WASTE] : []
    // Cards still flying in to a column or a foundation turn back in mid-air (revertTopUndo's peel):
    // nothing to wait for there. The waste takes one arrival at a time, so a card flying back to it
    // is still waited for.
    if (move.to.zone !== 'waste' && ghost.canPeel(undoGhost(move, current))) return { takesFrom: lands }
    return { takesFrom: [move.to, ...lands] }
  }

  // The ghost a plain undo of `move` flies back: the cards it takes off `move.to` as `current` has them.
  // A foundation move's own card can sit BURIED under silent auto-plays that landed on the same
  // pile after it in a save written before every auto-play got its own undo entry (see useCardMoves)
  // - so it is found by id, not assumed to be on top, or the ghost would carry the wrong card.
  function undoGhost(move: MoveInfo, current: FortyThievesState) {
    const sourcePile = resolvePile(move.to, current)
    const buriedAt = move.to.zone === 'foundation' && sourcePile ? sourcePile.findIndex((c) => c.id === move.anchorCardId) : -1
    const cards = sourcePile ? (buriedAt >= 0 ? [sourcePile[buriedAt]] : sourcePile.slice(sourcePile.length - move.count)) : []
    return { cards, offsetStep: move.count > 1 ? faceUpFanOffset(cardWidth) : 0, cardWidth }
  }

  async function revertTopUndo() {
    // The stack and the board are read via their refs, not the closure: undos can run back-to-back
    // before React re-renders (see runUndo).
    const current = stateRef.current
    const entry = undoStackRef.current[undoStackRef.current.length - 1]
    if (!current || !entry) return
    if (won) {
      setWon(false)
      winCascade.clear()
    }
    // Every auto-played step is its own entry now (see useCardMoves), so an undo can land between two
    // steps of a cascade that is still armed: dropped here, or the reverted board - provably
    // finishable again - would set the cascade straight back off with no player move behind it. The
    // same for the finish: undoing a card off a solved board leaves it solved.
    finish.suppress()
    cascade.disarm()
    const { move, state: prevState } = entry
    startFlights(1)

    if (!move) {
      setUndoStack((stack) => stack.slice(0, -1))
      session.registerUndo()
      commitState(prevState)
      settleFlight() // nothing to fly, settles immediately
      return
    }

    const ghostContent = undoGhost(move, current)
    const movingCards = ghostContent.cards
    // Cards the undo before this one is still flying in (a held Undo, where that undo's move put them
    // on this pile): they turn back in mid-air, the rest of that flight landing as before, instead of
    // the undo waiting for them to land and then sending them off again. Taken here, before any await,
    // in the same task the gate saw them (undoGate).
    const peeled = move.to.zone !== 'waste' && movingCards.length > 0 ? ghost.peel(ghostContent) : null
    // A buried card, or any foundation card once the win celebration has hidden the real ones, is not
    // in CardRegistry (only a visible top card is) - the pile's own always-present slot container is
    // where it sits, so it flies from there instead of simply reappearing.
    const origin = peeled || movingCards.length === 0 ? null : ((await ghost.cardRegistry.measure(move.anchorCardId)) ?? (move.to.zone === 'foundation' ? await measureView(foundationSlotRefs.current[move.to.index]) : null))

    setUndoStack((stack) => stack.slice(0, -1))
    session.registerUndo()

    const flight = peeled ?? (origin ? ghost.show(ghostContent, { x: origin.x, y: origin.y }) : null)
    if (flight) {
      playCardSound()
      hapticCard()
      // The flight they were taken out of now reveals only what it still carries when it lands.
      if (peeled) shrinkLanding(move.to, movingCards.length)
      const flyingId = beginFlying(move.from, move.count)
      commitState(prevState)
      queueFlight({ cardId: move.anchorCardId, to: move.from, gen: dealTokenRef.current, flyingId, flight })
    } else {
      commitState(prevState)
      settleFlight()
    }
  }

  // No Mechanism A fallback here (see rules.ts's own header comment on why this game only
  // reimplements the conservative "whole board provably clearable" mechanism B, draws-aware so it
  // can also reach through the stock) - a step only ever comes from
  // isFullyAutoCompletableWithDraws/nextAutoCompleteMoveWithDraws, never a continuous heuristic.
  function computeNextStep(s: FortyThievesState): AutoCompleteStep | null {
    // A solved board is the finish's: it files the cards away at its own, quicker pace, and the two
    // would otherwise fight over the same cards.
    if (canAutoFinish(controllerRef.current, s)) return null
    if (!isFullyAutoCompletableWithDraws(controllerRef.current, s)) return null
    return nextAutoCompleteMoveWithDraws(controllerRef.current, s)
  }

  // Only ever called by the win-completing sweep once a stock card is provably about to go straight
  // to its foundation (see engine/autoFoundation.ts's 'drawAndPlay' step) - draws AND plays it in
  // one committed state change, animated as one continuous flight straight from the stock pile,
  // skipping the ordinary "land on waste first" stop entirely (the confirmed sweep visual). It counts
  // as two moves, like every auto-play (see useCardMoves), and each half is its own undo step: the draw (the board before it) and then the waste-to-foundation play
  // (the board after the draw). Both are kinds handleUndo already flies, so the first Undo sends the
  // card back to the waste and the next one back into the stock.
  async function fireDrawAndPlay(entry: AccessibleCard, to: PileRef) {
    const current = stateRef.current
    if (!current || !controllerRef.current.drawStock) return
    const afterDraw = controllerRef.current.drawStock(current)
    if (!afterDraw) return
    const result = controllerRef.current.tryMove(afterDraw, { from: entry.ref, to, count: 1 })
    if (!result) return
    startFlights(1)

    const origin = await measureView(stockViewRef.current)
    if (!origin || stateRef.current !== current || undoBusyRef.current || !cascade.isArmed()) {
      settleFlight()
      return
    }

    const flight = ghost.show({ cards: [entry.card], offsetStep: 0, cardWidth }, { x: origin.x, y: origin.y })
    const flyingId = beginFlying(to, 1)
    pushUndo(current, { from: { zone: 'stock', index: 0 }, to: { zone: 'waste', index: 0 }, count: 1, anchorCardId: entry.card.id })
    pushUndo(afterDraw, { from: entry.ref, to, count: 1, anchorCardId: entry.card.id })
    commitState(result)
    // Two moves, the draw and the play, as the player would make them with Auto-Move off.
    session.registerMove('d')
    session.registerMove(runMove({ from: entry.ref, to, count: 1 }))
    checkWin(result)
    queueFlight({ cardId: entry.card.id, to, gen: dealTokenRef.current, flyingId, flight })
  }

  function tableauRunCount(colIndex: number, indexFromTop: number): number {
    if (!state) return 0
    if (!runMoves) return indexFromTop === 0 ? 1 : 0
    return runCountFrom(state.tableau[colIndex], indexFromTop, isDescendingSameSuit)
  }

  // `opts.sweep` marks this as an automatic step of the win-completing sweep (see the shared
  // cascade hook's own fireDraw callback above) rather than a genuine player tap. Like every auto-play (see useCardMoves)
  // it counts as a move and is its own undo step.
  async function handleDrawStock(opts?: { sweep?: boolean }) {
    // Reads via stateRef.current, not the closure `state` - see useCardMoves.
    const current = stateRef.current
    if (won || !current || !controllerRef.current.drawStock) return
    if (undoBusyRef.current) return // see PATTERN_OVERLAP_GATE - undo still holds full exclusion
    if (!controllerRef.current.drawStock(current)) return
    startFlights(1)
    // A draw is the player's, but it is not a play: it never sets auto-play off, and it stops a cascade
    // still running from their last play, so a card they just drew is theirs to find and play. Stopped
    // at the tap, before the measurement below, so no auto-played card can go up in between.
    if (!opts?.sweep) cascade.disarm()

    const gen = dealTokenRef.current
    const origin = await measureView(stockViewRef.current)
    // A New Game or restore mid-measurement replaced the board and already dropped this claim
    // (resetFlightConcurrency) - drop the draw too, rather than draw from the new deal.
    if (dealTokenRef.current !== gen) return
    // The cascade's own draw (a sweep) must not commit once the player's move has ended the cascade, or over a board that
    // moved on while it was measuring (its step was worked out for the board it started from).
    if (opts?.sweep && (!cascade.isArmed() || stateRef.current !== current)) {
      settleFlight()
      return
    }
    // What is drawn is worked out from the board as it is now that the measurement is back, and
    // committed in this same synchronous stretch (Pyramid's handleDrawStock does the same): computed
    // before the await and committed after it, two quick taps both drew the SAME card (two moves and
    // two undo entries for it), and a tap-to-move committed meanwhile was undone in state while its
    // ghost flew on. The stock may have run out meanwhile (a tap ahead of this one drew its last card).
    const board = stateRef.current
    const result = board && controllerRef.current.drawStock(board)
    if (!board || !result) {
      settleFlight()
      return
    }
    // Counted here, with the draw that really happens - not at the tap, whose draw may have been dropped.
    session.registerMove('d') // a sweep\'s own draw counts too, as the player\'s would with Auto-Move off

    const drawnCard = top(result.waste)!
    const move: MoveInfo = { from: { zone: 'stock', index: 0 }, to: { zone: 'waste', index: 0 }, count: 1, anchorCardId: drawnCard.id }
    if (!origin) {
      pushUndo(board, move)
      commitState(result)
      settleFlight()
      return
    }

    if (opts?.sweep) cascadeFeedback()
    else {
      playCardSound()
    }
    const flight = ghost.show({ cards: [drawnCard], offsetStep: 0, cardWidth }, { x: origin.x, y: origin.y })
    const flyingId = beginFlying({ zone: 'waste', index: 0 }, 1)

    pushUndo(board, move)
    commitState(result)
    queueFlight({ cardId: drawnCard.id, to: { zone: 'waste', index: 0 }, gen: dealTokenRef.current, flyingId, flight })
  }

  // A pile's cards on the board given (always stateRef.current's, or the board an effect ran for): never a default of the render's
  // `state`, which can be a move behind it.
  function resolvePile(ref: PileRef, s: FortyThievesState | null): Card[] | null {
    if (!s) return null
    switch (ref.zone) {
      case 'tableau':
        return s.tableau[ref.index] ?? null
      case 'foundation':
        return s.foundation[ref.index] ?? null
      case 'waste':
        return s.waste
      default:
        return null
    }
  }

  // Tap-to-move, and the shake of a card with nowhere to go (see useTapToMove).
  const { shake, handleCardTap } = useTapToMove({ flights, controller: () => controllerRef.current, resolvePile, runCount: tableauRunCount, completeMove, ghost, cardWidth })

  // How a column card moves (useColumnHandlers' getRunCount): with the same-suit run on top of it when the deal allows runs,
  // else only the top card. Rebuilt only when that rule changes.
  const columnRuns = useMemo(() => ({ getRunCount: runMoves ? (indexFromTop: number, cards: Card[]) => runCountFrom(cards, indexFromTop, isDescendingSameSuit) : (indexFromTop: number) => (indexFromTop === 0 ? 1 : 0) }), [runMoves])
  // Each column's drag config and tap handler, built once so PileView's memo holds: a column re-renders only when it changes.
  const columns = useColumnHandlers(state?.tableau.length ?? 0, dropZones, columnRuns, {
    // Claims a flight slot so undo sees the drop as in flight for its whole duration (activeFlightCountRef); refused while an
    // undo runs (see useCardMoves on why undo holds full mutual exclusion).
    onDrop: (colIndex, to, count, anchorCardId, flight) => {
      if (undoBusyRef.current) return false
      startFlights(1)
      if (!completeMove({ zone: 'tableau', index: colIndex }, to, count, anchorCardId, flight)) {
        settleFlight()
        return false
      }
      return true
    },
    onPressCard: (colIndex, card, indexFromTop, measure) => handleCardTap({ zone: 'tableau', index: colIndex }, card.id, measure, indexFromTop)
  })

  if (!state) return <GameLoading />

  const wasteTop = top(state.waste)

  return (
    <CardSizeProvider width={cardWidth}>
      <GameChrome onUndoUsed={() => recordUndoUsed(variant)} title='Forty Thieves' onNewGame={handleNewGame} onUndo={handleUndo} undoDisabled={undoStack.length === 0} onHint={handleHint} autoHintKey={state} hintShowing={!!activeHint} hintDisabled={won || stuck} won={won} winRevealed={winRevealed} hasProgress={session.moves > 0} getElapsedSeconds={session.getElapsed} pauseClock={session.setPaused} variant={variant} clockRunning={session.started && !won && !stuck} movesCount={session.moves} rules={FORTYTHIEVES_RULES}>
        {/* As wide as the tableau, the foundations at its left edge and the waste/stock pair at its right. It used to
        put a fixed 18pt between the two in portrait, which made it 16pt wider than the tableau: it ran off both
        edges of a phone. */}
        <View style={[styles.topRow, { width: cardWidth * TABLEAU_COLUMNS + gap * (TABLEAU_COLUMNS - 1) }]}>
          <View style={[styles.foundationsGroup, { gap: topRowGroupGap }]}>
            {state.foundation.map((pile, i) => {
              const t = top(pile)
              // Several tap flights can be headed to one pile at once (they overlap), so count the cards still
              // in the air: the pile keeps showing the top card that has already LANDED under the rest instead of
              // reverting to the one from before the whole stream (see FoundationCell's settledCard).
              const flightsInAir = flying.filter((f) => f.to.zone === 'foundation' && f.to.index === i).reduce((sum, f) => sum + f.count, 0)
              const isFlyingHere = flightsInAir > 0
              const cascadeTookOver = winRevealed && cascadeHandoff?.state === state && cascadeHandoff.piles.has(i)
              return (
                <DropZone key={i} registry={dropZones} pileRef={{ zone: 'foundation', index: i }} style={[styles.foundationSlot, { width: cardWidth }]}>
                  <FoundationCell
                    card={cascadeTookOver ? undefined : t}
                    isFlyingHere={isFlyingHere}
                    settledCard={pile[pile.length - 1 - flightsInAir] ?? null}
                    suit={FOUNDATION_SUITS[i % 4]}
                    highlighted={hintCountFor(activeHint, { zone: 'foundation', index: i }) > 0}
                    slotRef={(el) => {
                      foundationSlotRefs.current[i] = el
                    }}
                  />
                </DropZone>
              )
            })}
          </View>

          <StockWaste canRecycle={false} dropZones={dropZones} stockTopCard={top(state.stock)} wasteTop={wasteTop} wasteUnder={state.waste[state.waste.length - 2]} wasteHiddenCount={flying.filter((f) => f.to.zone === 'waste').reduce((sum, f) => sum + f.count, 0)} wasteShakeToken={wasteTop && shake?.cardId === wasteTop.id ? shake.token : undefined} wasteHinted={hintCountFor(activeHint, { zone: 'waste', index: 0 }) > 0} stockHinted={activeHint?.kind === 'drawStock'} cardWidth={cardWidth} gap={topRowGroupGap} onDrawStock={() => handleDrawStock()} onWastePress={(measure) => handleCardTap({ zone: 'waste', index: 0 }, wasteTop!.id, measure)} onWasteDrop={(x, y, flight, dragged) => attemptDrop({ zone: 'waste', index: 0 }, 1, x, y, dragged.id, flight)} stockRef={stockViewRef} wasteRef={wasteViewRef} />
        </View>

        <View style={[styles.tableauRow, { gap }]}>
          {state.tableau.map((col, colIndex) => {
            const hiddenCount = flying.filter((f) => f.to.zone === 'tableau' && f.to.index === colIndex).reduce((sum, f) => sum + f.count, 0)
            return (
              <DropZone key={colIndex} registry={dropZones} pileRef={{ zone: 'tableau', index: colIndex }} style={[hintStacking(hintCountFor(activeHint, { zone: 'tableau', index: colIndex }) > 0), styles.tableauColumn, { width: cardWidth }]}>
                {/* dimUnplayable: the whole tableau is always face-up (like FreeCell/Canfield), so
                a face-up card that isn't currently the head of a movable run (every card but the
                true top, while runMoves is off) needs its own dimmed cue to read as temporarily
                stuck rather than pickable. */}
                <PileView cards={col} onPressCard={columns.onPressCard[colIndex]} maxHeight={tableauMaxHeight} drag={columns.drag[colIndex]} hiddenCount={hiddenCount} hiddenCardIds={dealHiddenIds} dimUnplayable={!dimAfterDeal.held} shakeCardId={shake?.cardId} shakeCount={shake?.count} shakeToken={shake?.token} hintCount={hintCountFor(activeHint, { zone: 'tableau', index: colIndex })} />
              </DropZone>
            )
          })}
        </View>
      </GameChrome>
      {winRevealed && <PipFireworks />}
      <WinCascadeGhosts />
      {winRevealed && <WinBanner elapsedSeconds={session.getElapsed()} moves={session.moves} score={computeScore(session.moves, session.getElapsed())} variant={variant} onNewGame={startNewGame} />}
      {lossRevealed && !won && <LossBanner onNewGame={handleNewGame} onUndo={handleUndo} />}
    </CardSizeProvider>
  )
}
