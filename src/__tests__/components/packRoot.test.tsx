import { render } from '@testing-library/react-native'

import { SolitaireProvider } from '@/components/packRoot'
import { playerTheme } from '@/components/theme'

// The root's theme sync: the Paper theme follows the player's muted color, and a theme that already is theirs is left alone.
// Setting it again, as every launch used to, renders the whole app once more (0.1 s of a slow phone's launch).

const mockSet = jest.fn()
let mockSettings: object = {}
let mockPlayer = '#e91e63'

jest.mock('@rific/auto-paper', () => ({ ...jest.requireActual('@rific/auto-paper'), useAutoPaperTheme: () => ({ dark: false, colors: {} }), useThemeSettings: () => ({ settings: mockSettings, set: mockSet }) }))
jest.mock('@/stores/profiles', () => ({ usePlayer: () => ({ color: mockPlayer, profile: null, profileId: null }) }))
jest.mock('@/stores/gameStats', () => ({ GameStatsProvider: ({ children }: { children: unknown }) => children }))
jest.mock('@/stores/daily', () => ({ followOnlinePlayers: () => () => {} }))
jest.mock('@/stores/online', () => ({ online: {} }))
jest.mock('@/components/CardBackWarmup', () => ({ CardBackWarmup: () => null }))
jest.mock('@/components/reducedMotion', () => ({ ReducedMotionBridge: () => null, useMotionReduced: () => false }))
jest.mock('@/components/useCardSounds', () => ({ useCardSoundPlayers: jest.fn() }))
jest.mock('@tastic/profile/online', () => ({ useOnlinePlayersSync: () => {} }))
jest.mock('@tastic/shell', () => ({ useProfiles: () => ({ profiles: [], loaded: true }) }))

beforeEach(() => mockSet.mockClear())

it("leaves a theme that already is the player's alone", async () => {
  mockSettings = { ...playerTheme('#e91e63', false) }
  await render(<SolitaireProvider>{null}</SolitaireProvider>)
  expect(mockSet).not.toHaveBeenCalled()
})

it('sets it for another player, and where only the harmony is an old one', async () => {
  mockSettings = { ...playerTheme('#e91e63', false) }
  const { rerender } = await render(<SolitaireProvider>{null}</SolitaireProvider>)
  mockPlayer = '#009688'
  await rerender(<SolitaireProvider>{null}</SolitaireProvider>)
  expect(mockSet).toHaveBeenCalledTimes(1)
  expect(mockSet).toHaveBeenCalledWith(playerTheme('#009688', false))

  mockSet.mockClear()
  mockSettings = { ...playerTheme('#009688', false), harmony: 'split-complementary' }
  await render(<SolitaireProvider>{null}</SolitaireProvider>)
  expect(mockSet).toHaveBeenCalledWith(playerTheme('#009688', false))
})
