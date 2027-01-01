import { render, screen } from '@testing-library/react-native'
import { StyleSheet } from 'react-native'
import { Provider as PaperProvider } from 'react-native-paper'

import { GameChrome } from '@/components/GameChrome'

jest.mock('@/components/SettingsDialog', () => ({ SettingsDialog: () => null }))
jest.mock('@/hooks/useSettings', () => ({ useSettings: () => ({ settings: { ...jest.requireActual('@/redux/settingsSlice').DEFAULT_SETTINGS }, setSettings: jest.fn() }) }))
jest.mock('@/components/RulesDialog', () => ({ RulesDialog: () => null }))
jest.mock('@/components/cardFont', () => ({ CARD_FONT_FAMILY: 'TestSerif' }))
// GameChrome reads the player's par (holding the score shows it) and the toaster; neither is under test here.
jest.mock('@/stores/gameStats', () => ({ useGameStats: () => ({ getPlayerPar: () => ({ par: { kind: 'expert', moves: 100, seconds: 200, score: 300, goldScore: null }, wins: 0 }) }) }))
jest.mock('@rific/toaster', () => ({ useToast: () => ({ info: () => {} }) }))

// Android leaves whatever is in a box with no height out of its accessibility tree: on a board, TalkBack could reach neither
// button (found on the emulator, 2027-01-01). The mocked icon buttons draw their icon's first letter: an arrow and a cog.
describe('GameChrome: Back and Settings', () => {
  it.each([
    ['Back', 'A'],
    ['Settings', 'C']
  ])('%s sits in a layer as tall as the screen', async (_, letter) => {
    await render(
      <PaperProvider>
        <GameChrome title='Klondike' onNewGame={jest.fn()} onUndo={jest.fn()} undoDisabled onHint={jest.fn()} autoHintKey={null} hintShowing={false} won={false} winRevealed={false} hasProgress={false} getElapsedSeconds={() => 0} pauseClock={jest.fn()} variant='klondike' clockRunning={false} movesCount={0} rules={[]}>
          {null}
        </GameChrome>
      </PaperProvider>
    )

    const around = []
    for (let view = screen.getByText(letter).parent; view; view = view.parent) around.push(StyleSheet.flatten(view.props.style) ?? {})
    const layer = around.find(({ zIndex }) => zIndex === 10)
    expect(layer).toMatchObject({ bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 })
  })
})
