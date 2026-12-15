import type { Suit } from '@tastic/cards'

/** Every face-up card Home's Two Player tiles show (the nine games' `*Preview.tsx`), by suit, ranks in order. The bitmap
 * generator writes a small face for each (`SMALL_CARD_FACE_BITMAPS`, cardFaceBitmaps.ts), which `PreviewCards` draws in
 * Home's rows. Only these, not the whole deck: EAS takes at most 1000 assets per platform in one update, and every face
 * in every style is 392 files. `previewCards.test.tsx` fails when a preview shows a card that isn't here, or this lists
 * one no preview shows. Dependency-free (a type import only) so the generator can bundle it. */
export const TWO_PLAYER_PREVIEW_CARDS: Record<Suit, readonly number[]> = {
  clubs: [4, 7, 9, 10, 12, 13],
  diamonds: [1, 3, 4, 5, 7, 13],
  hearts: [3, 4, 5, 6, 7, 8, 9, 11, 12, 13],
  spades: [1, 2, 4, 7, 8, 9, 12]
}
