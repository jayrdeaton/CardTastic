import { type AnyCard, CARD_ASPECT, isJoker } from '@tastic/cards'
import { Image, PixelRatio, StyleSheet, View, type ViewStyle } from 'react-native'
import { useTheme } from 'react-native-paper'

import { useSettings } from '@/hooks/useSettings'
import { usePlayer } from '@/stores/profiles'

import { CardBackArt } from './CardBackArt'
import { CARD_FACE_BITMAPS, SMALL_CARD_FACE_BITMAPS, SMALL_CARD_FACE_PIXEL_WIDTH } from './cardFaceBitmaps'
import { NO_IMAGE_FADE } from './imageFade'
import { cardRadiusForWidth, useTableColors } from './theme'

/** A card and where a preview puts it: an absolute position, and a tilt if it has one. */
export interface PreviewCard {
  card: AnyCard
  style: ViewStyle
}

/**
 * The cards of a two-player game's preview (its Home tile and its setup screen's hero), drawn still: a shadowed view holding the
 * face's one bitmap, or the player's back. They look like PlayingCards at a fraction of the cost. A PlayingCard is a Pressable
 * wired for sound and haptics with a dozen hooks and five to eight native views, and Home's nine two-player tiles hold 65 cards:
 * as PlayingCards, building them froze a slow phone for a second. The theme, settings and player are read once a preview.
 *
 * No joker: a preview doesn't show one.
 */
export function PreviewCards({ cards, width }: { cards: readonly PreviewCard[]; width: number }) {
  const colors = useTableColors()
  const { dark } = useTheme()
  const { profile } = usePlayer()
  const { settings } = useSettings()
  const height = width / CARD_ASPECT
  const borderRadius = cardRadiusForWidth(width)
  const size = { borderRadius, height, width }
  // iOS decodes a bundled image whole, on the main thread, the first time it is drawn: a card 15-25pt wide in a Home row
  // decoding the 288px face stuttered the tab's first scroll, as the solitaire rows' layers did (Jay's iPhone, 2026-12-15).
  const bitmaps = smallFaces(width) ? SMALL_CARD_FACE_BITMAPS : CARD_FACE_BITMAPS
  const faces = bitmaps[settings.cardStyle][settings.invertDarkModeColors && dark ? 'invert' : 'normal']
  // Keyed by place: a preview's cards never change, and a slap game's decks show one face-down card several times.
  return cards.map(({ card, style }, i) =>
    card.faceUp && !isJoker(card) ? (
      <View key={i} style={[styles.card, { backgroundColor: colors.cardFace }, size, style]}>
        <Image source={faces[card.suit][card.rank - 1]} style={size} resizeMode='stretch' fadeDuration={NO_IMAGE_FADE} />
      </View>
    ) : (
      <View key={i} style={[styles.card, size, style]}>
        <View style={[styles.clip, { backgroundColor: colors.cardBack }, size]}>
          <CardBackArt backStyle={settings.cardBackStyle} colors={colors} width={width} height={height} tag={profile?.tag} invertDarkModeColors={settings.invertDarkModeColors} />
        </View>
      </View>
    )
  )
}

/** Whether a card this many points wide draws the small faces: they have at least as many pixels as the screen. */
export function smallFaces(width: number): boolean {
  return width * PixelRatio.get() <= SMALL_CARD_FACE_PIXEL_WIDTH
}

const styles = StyleSheet.create({
  // PlayingCard's own shadow.
  card: {
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3
  },
  // Apart from the shadow: iOS clips a view's shadow with its content.
  clip: { overflow: 'hidden' }
})
