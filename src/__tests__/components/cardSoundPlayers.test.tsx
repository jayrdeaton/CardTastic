import { renderHook } from '@testing-library/react-native'

import { useCardSoundPlayers } from '@/components/useCardSoundPlayers'

// The two sound pools, made at the root. Each player costs a slow Android phone about 0.1 s of its launch, so with Sound off
// neither pool makes any (@rific/feedback-press' `enabled`), and the setting turns them on and off live.

let mockEnabled = false
const mockPool = jest.fn((_source: unknown, _options?: object) => () => {})

jest.mock('react-redux', () => ({ useSelector: (select: (state: object) => unknown) => select({ sound: { enabled: mockEnabled } }) }))
jest.mock('@rific/feedback-press/audio', () => ({ useAudioPool: (source: unknown, options?: object) => mockPool(source, options) }))

beforeEach(() => mockPool.mockClear())

it('make no players while Sound is off, and follow the setting', async () => {
  mockEnabled = false
  const { rerender } = await renderHook(() => useCardSoundPlayers())
  expect(mockPool.mock.calls.map(([, options]) => options)).toEqual([{ poolSize: 8, enabled: false }, { enabled: false }])

  mockPool.mockClear()
  mockEnabled = true
  await rerender(undefined)
  expect(mockPool.mock.calls.map(([, options]) => options)).toEqual([{ poolSize: 8, enabled: true }, { enabled: true }])
})
