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
  const variant = settings.invertDarkModeColors && dark ? 'invert' : 'normal'
  const faces = CARD_FACE_BITMAPS[settings.cardStyle][variant]
  // Home's rows draw these cards 15-25pt wide: a small copy where there is one (see SMALL_CARD_FACE_BITMAPS).
  const rowSized = smallFaces(width)
  const small = variant === 'normal' && rowSized ? SMALL_CARD_FACE_BITMAPS[settings.cardStyle] : undefined
  // Keyed by place: a preview's cards never change, and a slap game's decks show one face-down card several times.
  return cards.map(({ card, style }, i) =>
    card.faceUp && !isJoker(card) ? (
      <View key={i} style={[styles.card, { backgroundColor: colors.cardFace }, size, style]}>
        <Image source={small?.[card.suit]?.[card.rank] ?? faces[card.suit][card.rank - 1]} style={size} resizeMode='stretch' fadeDuration={NO_IMAGE_FADE} />
      </View>
    ) : (
      // The back's color on the shadowed view too: React Native gives iOS a shadow's shape only over a solid background, and
      // without one iOS works it out from the pixels in a pass of its own on every frame the card is drawn.
      <View key={i} style={[styles.card, { backgroundColor: colors.cardBack }, size, style]}>
        <View style={[styles.clip, { backgroundColor: colors.cardBack }, size]}>
          {/* A row's backs from the bitmap layers on iOS too: Home builds the Two Player tab a row at a time after it appears, and
          on iOS each live SVG back parsed its paths and drew itself in software on the main thread, about half of each row's
          cost there, which stalled the hero's wave and a first scroll. Hidden while it's built, so a layer that fills in a
          frame late (cardFacePaint.ts) is never seen. The setup screen's bigger cards keep the SVG. */}
          <CardBackArt backStyle={settings.cardBackStyle} colors={colors} width={width} height={height} tag={profile?.tag} invertDarkModeColors={settings.invertDarkModeColors} bitmap={rowSized || undefined} />
        </View>
      </View>
    )
  )
}

/** Whether a card this many points wide draws a small face: no more pixels across than the small faces have. */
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
