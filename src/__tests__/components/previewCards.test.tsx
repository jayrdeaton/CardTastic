import { render } from '@testing-library/react-native'
import type { ComponentType } from 'react'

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
