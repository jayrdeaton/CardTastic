import type { LoadoutOptionsProps } from '@tastic/shell'
import { fireEvent, render, renderHook, screen } from '@testing-library/react-native'
import { Text } from 'react-native'

import { EIGHTS_RULE_KEYS, eightsRuleSettings } from '@/games/crazyeights/ruleSettings'
import { ginRuleSettings } from '@/games/ginrummy/ruleSettings'
import { MatchSetup } from '@/games/table/MatchSetup'
import { useNextRound } from '@/games/table/useNextRound'
import { DEFAULT_SETTINGS } from '@/redux/settingsSlice'

// A two-player game's setup screen (Jay, 2026-11-10: "both places"): its rules as the same row the Settings sheet has, a tap
// sliding every rule's choices open right there (2026-11-21). Who's playing is the shell's: with one person every seat button
// sits over Ready in its footer (2026-12-12), and the card heads its list, which scrolls. The game's name is the shell's header's, but in 2 Player face to face, whose band names it here.
// And a Rematch takes the rules from Settings as they are when it's pressed (games/table/useNextRound.ts).

const mockDispatch = jest.fn()
let mockSettings = { ...DEFAULT_SETTINGS }

jest.mock('@tastic/shell', () => ({
  liveplayActions: { setActiveRound: (round: object) => ({ type: 'liveplay/setActiveRound', payload: round }) }
}))
jest.mock('@/hooks/useSettings', () => ({ useSettings: () => ({ settings: mockSettings, setSettings: jest.fn() }) }))
jest.mock('react-redux', () => ({ useDispatch: () => mockDispatch }))

const optionsProps = { host: { openId: null, open: jest.fn(), close: jest.fn(), toggle: jest.fn() }, accentColor: '#fff', mutedColor: '#888', onAccentColor: '#000', dark: true } as unknown as LoadoutOptionsProps

beforeEach(() => {
  mockDispatch.mockClear()
  mockSettings = { ...DEFAULT_SETTINGS }
})

describe('MatchSetup', () => {
  it("draws no seat buttons, even handed some: they're the shell's footer's", async () => {
    await render(<MatchSetup {...optionsProps} game='crazyeights' title='Crazy Eights' rules={eightsRuleSettings(DEFAULT_SETTINGS, jest.fn())} seats={<Text>Who is playing</Text>} />)
    expect(screen.queryByText('Who is playing')).toBeNull()
    expect(screen.getByText('Rules')).toBeTruthy()
  })

  it("lets the shell's list scroll the card with one person, and scrolls it on its own where two share the screen", async () => {
    const rules = ginRuleSettings(DEFAULT_SETTINGS, jest.fn())
    await render(<MatchSetup {...optionsProps} compact={false} game='ginrummy' title='Gin Rummy' rules={rules} />)
    expect(screen.queryByTestId('ginrummy-rules-scroll')).toBeNull()
    await render(<MatchSetup {...optionsProps} compact game='ginrummy' title='Gin Rummy' rules={rules} />)
    expect(screen.getByTestId('ginrummy-rules-scroll')).toBeTruthy()
  })

  it("leaves the game's name to the shell's header wherever it has one", async () => {
    await render(<MatchSetup {...optionsProps} titleShown game='crazyeights' title='Crazy Eights' rules={eightsRuleSettings(DEFAULT_SETTINGS, jest.fn())} />)
    expect(screen.queryByText('Crazy Eights')).toBeNull()
  })

  it('names the game and shows its rules as one row saying every choice in effect, as in Settings', async () => {
    await render(<MatchSetup {...optionsProps} game='crazyeights' title='Crazy Eights' rules={eightsRuleSettings(DEFAULT_SETTINGS, jest.fn())} />)

    expect(screen.getByText('Crazy Eights')).toBeTruthy()
    expect(screen.getByTestId('crazyeights-rules')).toBeTruthy()
    expect(screen.getByText('Keep Drawing · Only 8s · 7 Cards, 5 for 3+')).toBeTruthy()
  })

  it('slides every rule open right there, and a pick writes the setting the Settings sheet shows', async () => {
    const setSettings = jest.fn()
    await render(<MatchSetup {...optionsProps} game='crazyeights' title='Crazy Eights' rules={eightsRuleSettings(DEFAULT_SETTINGS, setSettings)} />)

    expect(screen.queryByText('2s Draw Two')).toBeNull()
    await fireEvent.press(screen.getByText('Rules'))
    for (const label of ['When Nothing Fits', 'Special Cards', 'Hand Size']) expect(screen.getByText(label)).toBeTruthy()
    await fireEvent.press(screen.getByText('2s Draw Two'))
    expect(setSettings).toHaveBeenCalledWith({ eightsSpecials: 'twos' })
  })

  it('has no card for a game without rules', async () => {
    await render(<MatchSetup {...optionsProps} game='war' title='War' rules={[]} />)

    expect(screen.getByText('War')).toBeTruthy()
    expect(screen.queryByTestId('war-rules')).toBeNull()
  })
})

describe('useNextRound', () => {
  it('takes the rules from Settings as they are now, keeps who is playing, and commits that as the round', async () => {
    const round = { eightsCpu: 'easy' as const, eightsDraw: 'untilPlayable' as const, eightsSpecials: 'eights' as const, eightsHand: 'byPlayers' as const }
    // Changed in Settings mid-game: a rule, and (not a rule) the CPU's level.
    mockSettings = { ...DEFAULT_SETTINGS, eightsSpecials: 'action', eightsCpu: 'hard' }
    const { result } = await renderHook(() => useNextRound('crazyeights', 'vsCpu', round, EIGHTS_RULE_KEYS))

    const next = result.current()
    expect(next).toEqual({ ...round, eightsSpecials: 'action' })
    expect(mockDispatch).toHaveBeenCalledWith({ type: 'liveplay/setActiveRound', payload: { game: 'crazyeights', mode: 'vsCpu', settings: next } })
  })

  it("keeps a party's seats and the CPUs' for the next match", async () => {
    const round = { eightsCpu: 'easy' as const, eightsDraw: 'untilPlayable' as const, eightsSpecials: 'eights' as const, eightsHand: 'byPlayers' as const }
    const { result } = await renderHook(() => useNextRound('crazyeights', 'party', round, EIGHTS_RULE_KEYS, { seats: [1, 2, 3, 4], cpuSeats: [3, 4] }))

    const next = result.current()
    expect(mockDispatch).toHaveBeenCalledWith({ type: 'liveplay/setActiveRound', payload: { game: 'crazyeights', mode: 'party', settings: next, seats: [1, 2, 3, 4], cpuSeats: [3, 4] } })
  })
})
