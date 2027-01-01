// A two-player game's part of the shell's setup screen (GameLoadout.options), the same in every one: its rules on a card
// (Jay, 2026-11-10: "both places"), the same row as in the Settings sheet (components/RuleRows.tsx: the choices in effect,
// a tap sliding every rule's choices open), writing the same settings, so the two always agree. From 2026-11-08 to 11-10
// the setup screen only listed the choices, muted, and a tap on them opened Settings, with nothing saying they were rules
// or could be changed. Who's playing is the shell's. With one person (and in Four Crowns and Crazy Eights, which keep one
// page for up to four people: GameDefinition.passedAround) the card heads the shell's list under the game's preview, the
// Players button follows it, and every person's seat button sits over Ready in the shell's footer, as on every other
// setup page (Jay, 2026-12-12; from 2026-11-18 the seat buttons came here, over the rules: GameLoadout.placesSeats). With
// two sharing the screen it sits in the band between them, and face to face it names the game too: everywhere else the
// shell's header does (titleShown; Jay, 2026-11-21: the name right over the seat buttons read as one of the options).

import { FadingScrollView } from '@rific/scroll-view/fading'
import type { LoadoutOptionsProps } from '@tastic/shell'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import { Text } from 'react-native-paper'

import { CardWell } from '@/components/cardRows'
import type { GameRule } from '@/components/gameRule'
import { RuleRows } from '@/components/RuleRows'
import { CHROME_FG } from '@/components/theme'
import { WithSetupHero } from '@/games/shared/SetupHero'

/** The rules card's width: the dialogs' 360 (the Settings sheet's rows are that wide), never closer than 16pt to an edge. */
export const RULES_CARD_MAX_WIDTH = 360
const RULES_CARD_MARGIN = 16

/** Where two share the screen, the window height the rest of the setup screen keeps when the card would not fit: face to
 * face, each person's seat button and Ready at their edge (116pt each, the 16 at the edge included), the band's action row,
 * title and Players button (188) and the gaps between (16), measured on the web build at 375x667 (2026-12-12; 420 before
 * the Players button joined the band, which then pushed the near Ready button 16pt off the screen), and 12pt to spare at
 * each edge. A shorter window scrolls the card (its edges fade while there's more) rather than push a Ready button off the
 * screen. With one person the card never scrolls on its own: the shell's list does, with the card, the Players button and
 * all. */
export const RULES_CARD_RESERVED_HEIGHT = 460
/** The least the card is ever given: nearly two rows, its edge fading over the next. */
export const RULES_CARD_MIN_HEIGHT = 120
/** What the shell's one-person list draws after the options: the Players button (56pt) and the 20pt over it. */
const PLAYERS_ROW = 76
/** The column's gap. */
const COLUMN_GAP = 16

export function MatchSetup({ game, title, titleShown, rules, compact }: LoadoutOptionsProps & { game: string; title: string; rules: GameRule[] }) {
  const window = useWindowDimensions()
  const width = Math.min(RULES_CARD_MAX_WIDTH, window.width - 2 * RULES_CARD_MARGIN)
  // `compact` is the shell's: two or more share the screen. Without it this heads one person's list.
  const alone = !compact
  const maxHeight = Math.max(RULES_CARD_MIN_HEIGHT, window.height - RULES_CARD_RESERVED_HEIGHT)
  const rows = <RuleRows rules={rules} />
  return (
    // With one person, the game's preview over it all, in what height the shell's list has left over the card and the
    // Players button (SetupHero.tsx)
    <WithSetupHero game={game} enabled={alone} width={width} listAfter={PLAYERS_ROW}>
      <View style={styles.column} testID={`${game}-setup`}>
        {!titleShown && (
          <Text variant='headlineSmall' style={[styles.center, { color: CHROME_FG }]} accessibilityRole='header'>
            {title}
          </Text>
        )}
        {rules.length > 0 && (
          // Its row runs to the card's edges (components/cardRows.tsx), so the whole card is the touch target
          <CardWell style={{ width }} testID={`${game}-rules`}>
            {alone ? (
              rows
            ) : (
              <FadingScrollView style={{ maxHeight }} alwaysBounceVertical={false} showsVerticalScrollIndicator={false} testID={`${game}-rules-scroll`}>
                {rows}
              </FadingScrollView>
            )}
          </CardWell>
        )}
      </View>
    </WithSetupHero>
  )
}

const styles = StyleSheet.create({
  center: {
    textAlign: 'center'
  },
  column: {
    alignItems: 'center',
    gap: COLUMN_GAP
  }
})
