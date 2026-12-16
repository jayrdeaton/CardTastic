import { render } from '@testing-library/react-native'
import type { ComponentType } from 'react'
import { type ImageSourcePropType, PixelRatio, type StyleProp, StyleSheet, type ViewStyle } from 'react-native'

import { CARD_FACE_BITMAPS, SMALL_CARD_FACE_BITMAPS, SMALL_CARD_FACE_PIXEL_WIDTH } from '@/components/cardFaceBitmaps'
import { PreviewCards, smallFaces } from '@/components/PreviewCards'
import { TWO_PLAYER_PREVIEW_CARDS } from '@/components/twoPlayerPreviewCards'
import { games } from '@/pack'

// Home's two-player tiles hold 65 cards between them. As PlayingCards (a Pressable, its sound and haptics, a gloss and a border
// each) building them froze a slow phone for a second, so PreviewCards draws each as a still view over one bitmap or the
// player's back (a back is a handful of layers). The budget fails if the pressable cards come back.

jest.mock('@/hooks/useSettings', () => {
  const { DEFAULT_SETTINGS } = jest.requireActual('@/redux/settingsSlice')
  return { useSettings: () => ({ settings: { ...DEFAULT_SETTINGS }, setSettings: jest.fn() }) }
})
jest.mock('@/stores/profiles', () => ({ usePlayer: () => ({ profileId: null, profile: null, color: '#e91e63', setColor: jest.fn(), select: jest.fn() }) }))
const mockBackArt = jest.fn((_props: { bitmap?: boolean; width: number }) => undefined)
jest.mock('@/components/CardBackArt', () => {
  const { View } = require('react-native')
  return {
    CardBackArt: (props: { bitmap?: boolean; width: number }) => {
      mockBackArt(props)
      return <View testID='back-art' />
    }
  }
})
const mockPlayingCard = jest.fn((_props: object) => null)
jest.mock('@/components/PlayingCard', () => ({ ...jest.requireActual('@/components/PlayingCard'), PlayingCard: (props: object) => mockPlayingCard(props) }))

type Preview = ComponentType<{ width: number; height: number; p1Color: string; p2Color: string; dark: boolean }>
const twoPlayer = games.filter((game) => game.seatTwo)

interface Node {
  type?: string
  props?: Record<string, unknown>
  children?: (Node | string)[] | null
}
function nodes(node: Node | string | null): Node[] {
  if (!node || typeof node === 'string') return []
  return [node, ...(node.children ?? []).flatMap(nodes)]
}

async function drawn(Preview: Preview) {
  const view = await render(<Preview width={88} height={49} p1Color='#e91e63' p2Color='#2196f3' dark={false} />)
  return nodes(view.toJSON() as Node)
}

it('covers the nine two-player games', () => {
  expect(twoPlayer).toHaveLength(9)
})

it.each(twoPlayer.map((game) => [game.id, game.Preview as Preview]))('%s draws its cards still, each a couple of views', async (_id, Preview) => {
  mockPlayingCard.mockClear()
  const all = await drawn(Preview)
  const faces = all.filter((node) => node.type === 'Image').length
  const backs = all.filter((node) => node.props?.testID === 'back-art').length

  expect(mockPlayingCard).not.toHaveBeenCalled()
  expect(faces + backs).toBeGreaterThanOrEqual(6)
  expect(all.some((node) => node.props?.onClick || node.props?.onStartShouldSetResponder)).toBe(false)
  // The box, two views a face, three a back with its art, and a few marks (a meld's line, a crown).
  expect(all.length).toBeLessThanOrEqual(1 + faces * 2 + backs * 3 + 6)
})

// A shadow on a view with no solid background has no shape iOS can use (React Native gives it a shadowPath only over an opaque
// background), so iOS works it out from the pixels in a render pass of its own, on every frame the card is drawn. The backs'
// shadowed view had none (only the clip inside it did), which cost every frame while Home's Two Player tab scrolled.
it.each(twoPlayer.map((game) => [game.id, game.Preview as Preview]))('%s gives every shadowed card a solid background', async (_id, Preview) => {
  const shadowed = (await drawn(Preview)).map((node) => StyleSheet.flatten(node.props?.style as StyleProp<ViewStyle>) ?? {}).filter((style) => Number(style.shadowOpacity ?? 0) > 0)
  expect(shadowed.length).toBeGreaterThan(0)
  for (const style of shadowed) expect(style.backgroundColor).toMatch(/^#[0-9a-f]{6}$/i)
})

// Home's rows draw these cards 15-25pt wide, and iOS decodes a bundled image whole the first time it is drawn: a 288px face
// for a 75px card was nine times the decoding, on the main thread, as the tab first scrolled. They draw 96px copies of the
// cards the previews show (twoPlayerPreviewCards.ts); EAS's 1000-asset cap on an update rules out a copy of every face.
describe('which faces a card draws', () => {
  let ratio: jest.SpyInstance
  beforeEach(() => {
    ratio = jest.spyOn(PixelRatio, 'get').mockReturnValue(3)
  })
  afterEach(() => ratio.mockRestore())

  const sources = (all: Node[]) => all.filter((node) => node.type === 'Image').map((node) => node.props?.source as ImageSourcePropType)
  const smallSet = () => new Set(Object.values(SMALL_CARD_FACE_BITMAPS.compact).flatMap((ranks) => Object.values(ranks ?? {})))

  it("every face a Home row shows is a small one, and every small one is shown (twoPlayerPreviewCards.ts lists exactly the previews' cards)", async () => {
    const shown = new Set<ImageSourcePropType>()
    for (const game of twoPlayer) for (const source of sources(await drawn(game.Preview as Preview))) shown.add(source)
    const small = smallSet()
    for (const source of shown) expect(small.has(source)).toBe(true)
    expect(shown.size).toBe(small.size)
  })

  it('lists the same cards for every card style', () => {
    for (const style of ['compact', 'numeric', 'tarot', 'decorated'] as const) {
      for (const [suit, ranks] of Object.entries(TWO_PLAYER_PREVIEW_CARDS)) {
        expect(Object.keys(SMALL_CARD_FACE_BITMAPS[style][suit as keyof typeof TWO_PLAYER_PREVIEW_CARDS] ?? {}).map(Number)).toEqual([...ranks])
      }
    }
  })

  it('a card too wide for the small faces, or one with no small copy, draws the full face', async () => {
    const card = (rank: number) => ({ card: { id: `c${rank}`, suit: 'hearts' as const, rank: rank as 7, faceUp: true }, style: {} })
    const at = async (width: number, rank: number) => sources(nodes((await render(<PreviewCards cards={[card(rank)]} width={width} />)).toJSON() as Node))[0]
    expect(await at(22, 7)).toBe(SMALL_CARD_FACE_BITMAPS.compact.hearts?.[7])
    expect(await at(60, 7)).toBe(CARD_FACE_BITMAPS.compact.normal.hearts[6])
    expect(await at(22, 2)).toBe(CARD_FACE_BITMAPS.compact.normal.hearts[1])
  })

  // On iOS a live SVG back parses its paths and draws itself in software on the main thread, and Home builds the Two Player
  // rows while the hero's wave runs and the player may be scrolling. The setup screen's bigger cards keep the platform's choice.
  it("draws a row's backs from the bitmap layers, and leaves bigger cards to the platform", async () => {
    const back = { card: { id: 'b', suit: 'hearts' as const, rank: 7 as const, faceUp: false }, style: {} }
    await render(<PreviewCards cards={[back]} width={22} />)
    expect(mockBackArt).toHaveBeenLastCalledWith(expect.objectContaining({ bitmap: true, width: 22 }))
    await render(<PreviewCards cards={[back]} width={60} />)
    expect(mockBackArt).toHaveBeenLastCalledWith(expect.objectContaining({ bitmap: undefined, width: 60 }))
  })

  it('smallFaces: no more pixels across than the small faces have', () => {
    expect(SMALL_CARD_FACE_PIXEL_WIDTH).toBe(96)
    expect(smallFaces(32)).toBe(true)
    expect(smallFaces(33)).toBe(false)
    ratio.mockReturnValue(2)
    expect(smallFaces(48)).toBe(true)
    expect(smallFaces(49)).toBe(false)
  })
})
