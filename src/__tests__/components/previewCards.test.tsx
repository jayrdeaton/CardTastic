import { render } from '@testing-library/react-native'
import type { ComponentType } from 'react'
import { PixelRatio } from 'react-native'

import { CARD_FACE_BITMAPS, SMALL_CARD_FACE_BITMAPS, SMALL_CARD_FACE_PIXEL_WIDTH } from '@/components/cardFaceBitmaps'
import { PreviewCards, smallFaces } from '@/components/PreviewCards'
import { games } from '@/pack'

// Home's two-player tiles hold 65 cards between them. As PlayingCards (a Pressable, its sound and haptics, a gloss and a border
// each) building them froze a slow phone for a second, so PreviewCards draws each as a still view over one bitmap or the
// player's back (a back is a handful of layers). The budget fails if the pressable cards come back.

jest.mock('@/hooks/useSettings', () => {
  const { DEFAULT_SETTINGS } = jest.requireActual('@/redux/settingsSlice')
  return { useSettings: () => ({ settings: { ...DEFAULT_SETTINGS }, setSettings: jest.fn() }) }
})
jest.mock('@/stores/profiles', () => ({ usePlayer: () => ({ profileId: null, profile: null, color: '#e91e63', setColor: jest.fn(), select: jest.fn() }) }))
jest.mock('@/components/CardBackArt', () => {
  const { View } = require('react-native')
  return { CardBackArt: () => <View testID='back-art' /> }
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

// iOS hands a bundled image to its view whole and decodes it the first time it is drawn, on the main thread: a card 15-25pt
// wide in a Home row decoding the 288px face stuttered the tab's first scroll (Jay's iPhone, 2026-12-15), so a card no
// wider than the small faces in pixels draws those.
describe('which faces a card draws', () => {
  const NINE = { id: 'clubs-9', suit: 'clubs', rank: 9, faceUp: true } as const

  async function drawnAt(width: number) {
    const view = await render(<PreviewCards width={width} cards={[{ card: NINE, style: {} }]} />)
    return nodes(view.toJSON() as Node).find((node) => node.type === 'Image')?.props?.source
  }

  beforeEach(() => {
    jest.spyOn(PixelRatio, 'get').mockReturnValue(3)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('is the small face for a card in a Home row', async () => {
    expect(await drawnAt(22)).toEqual(SMALL_CARD_FACE_BITMAPS.compact.normal.clubs[8])
    expect(SMALL_CARD_FACE_BITMAPS.compact.normal.clubs[8]).not.toEqual(CARD_FACE_BITMAPS.compact.normal.clubs[8])
  })

  it('is the full face for a bigger card (a grid tile, the setup hero)', async () => {
    expect(await drawnAt(60)).toEqual(CARD_FACE_BITMAPS.compact.normal.clubs[8])
  })

  it('takes the small faces only while they have at least as many pixels as the screen', () => {
    expect(SMALL_CARD_FACE_PIXEL_WIDTH).toBe(96)
    expect(smallFaces(32)).toBe(true)
    expect(smallFaces(33)).toBe(false)
    jest.spyOn(PixelRatio, 'get').mockReturnValue(2)
    expect(smallFaces(48)).toBe(true)
    expect(smallFaces(49)).toBe(false)
  })
})
