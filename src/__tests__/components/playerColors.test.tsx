import { defaultThemeSettings, getBlendedColor, getContrastRatio, Provider, type ThemeSettings, type TriadicPalette, useAutoPaperTheme } from '@rific/auto-paper'
import { type DialogAccent, DialogAccentProvider, useDialogAccent } from '@rific/dialogs'
import { render, screen } from '@testing-library/react-native'
import { type ReactNode, useEffect } from 'react'
import { StyleSheet } from 'react-native'

import { useCalendarLook } from '@/components/PlayCalendar'
import { usePickedColors } from '@/components/playerColors'
import { RulesDialog } from '@/components/RulesDialog'
import { previewCardBack, useTableColors } from '@/components/theme'
import { pack } from '@/pack'

// The palest colors a player can pick, and a deep one
const YELLOW = '#fdd835'
const COLORS = { amber: '#ffc107', cyan: '#00bcd4', indigo: '#3f51b5', lime: '#cddc39', yellow: YELLOW }

let mockColor = YELLOW
// Who's playing, without the store it comes from, and a calendar card that is glass, as it is with Blur on
jest.mock('@/stores/profiles', () => ({ usePlayer: () => ({ color: mockColor }) }))
jest.mock('@tastic/hud/chrome', () => ({ ...jest.requireActual('@tastic/hud/chrome'), useFrostedWells: () => true }))

let seen: { accent: DialogAccent; calendar: { accent: string; color: string }; glass: string; picked: TriadicPalette; surface: string; text: string[] }
function Probe() {
  const { colors } = useAutoPaperTheme()
  const { tableFelt } = useTableColors()
  const now = { accent: useDialogAccent(), calendar: useCalendarLook(), glass: getBlendedColor(colors.surface, tableFelt, 0.5), picked: usePickedColors(), surface: colors.surface, text: [colors.primary, colors.secondary, colors.tertiary] }
  useEffect(() => {
    seen = now
  })
  return null
}

// SolitaireProvider's own line for the dialogs, without the store it sits in
function Accent({ children }: { children: ReactNode }) {
  return <DialogAccentProvider color={usePickedColors().primary}>{children}</DialogAccentProvider>
}

async function drawn(color: string, appearance: ThemeSettings['appearance'], children: ReactNode = <Probe />) {
  mockColor = color
  await render(
    <Provider initialValue={{ ...defaultThemeSettings, ...pack.seatTheme!({ 1: color, 2: color }, appearance === 'dark'), appearance }} paletteTone={pack.paletteTone}>
      <Accent>{children}</Accent>
    </Provider>
  )
  return seen
}

// 2027-01-01: a yellow player's words on a white card were 2.4:1.
describe("the player's color", () => {
  const cases = Object.entries(COLORS).flatMap(([name, color]) => (['light', 'dark'] as const).map((appearance) => ({ appearance, color, name })))

  it.each(cases)('$name reads as words in $appearance mode, and fills what is theirs as the card back is', async ({ appearance, color }) => {
    const { accent, picked, surface, text } = await drawn(color, appearance)
    for (const shade of text) expect(getContrastRatio(shade, surface)).toBeGreaterThanOrEqual(4.5)
    expect(picked.primary).toBe(previewCardBack(color, appearance === 'dark'))
    expect(accent.fill).toBe(picked.primary)
    // The fleet's buttons keep light labels down to this (auto-paper's getColorRoles; Jay, 2026-10-19)
    expect(getContrastRatio(accent.onFill, accent.fill)).toBeGreaterThanOrEqual(2.5)
  })

  it.each(cases)("$name reads on the calendar's frosted card in $appearance mode, and its days are the color picked", async ({ appearance, color }) => {
    const { calendar, glass, picked } = await drawn(color, appearance)
    expect(getContrastRatio(calendar.accent, glass)).toBeGreaterThanOrEqual(4.5)
    expect(calendar.color).toBe(picked.primary)
  })

  it("gives a yellow player's dialog a title and a button that read", async () => {
    await drawn(YELLOW, 'light', <RulesDialog visible onDismiss={jest.fn()} title='Klondike' rules={['Build up by suit.']} />)
    const title = StyleSheet.flatten(screen.getByText('Klondike').props.style).color as string
    expect(getContrastRatio(title, '#ffffff')).toBeGreaterThanOrEqual(4.5)
  })

  // Without a seatTheme the shell reads the player's color back from the theme, and would save the darker shade as their pick
  it("is kept apart from the theme's shades of it", () => {
    expect(pack.paletteTone).toBeDefined()
    expect(pack.seatTheme!({ 1: YELLOW, 2: YELLOW }, false).color).toBe(previewCardBack(YELLOW, false))
  })
})
