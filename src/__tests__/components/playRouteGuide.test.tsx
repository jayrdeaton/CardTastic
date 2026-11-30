import { render } from '@testing-library/react-native'

import Play from '@/app/play/[game]'

// A Daily Deal's seconds are the server's and count from the tap that started it, so How to Play never opens over one: the cards
// wait for the player's next ordinary deal.

const mockPlayRoute = jest.fn((_props: { guide?: boolean }) => null)
jest.mock('@tastic/shell', () => ({ PlayRoute: (props: { guide?: boolean }) => mockPlayRoute(props) }))
let mockParams: { game: string; daily?: string } = { game: 'klondike' }
jest.mock('expo-router', () => ({ useLocalSearchParams: () => mockParams }))
jest.mock('@/components/portraitOnPhones', () => ({ usePortraitOnPhones: jest.fn() }))
jest.mock('@/pack', () => ({ games: [] }))
jest.mock('@/utils/seo', () => ({ GamePageTitle: () => null, gameMetadata: jest.fn() }))

it('opens How to Play over an ordinary game, never over a Daily Deal', async () => {
  await render(<Play />)
  expect(mockPlayRoute).toHaveBeenLastCalledWith({ guide: true })

  mockParams = { game: 'klondike', daily: '2026-11-30' }
  await render(<Play />)
  expect(mockPlayRoute).toHaveBeenLastCalledWith({ guide: false })
})
