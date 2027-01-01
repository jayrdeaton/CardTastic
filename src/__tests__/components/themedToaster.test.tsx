import { getTintTextColor } from '@rific/auto-paper'
import { OverlayCard } from '@rific/dialogs'
import { Toast, Toaster, type ToasterProps } from '@rific/toaster'
import { HEADER_BOTTOM, TOAST_GAP } from '@tastic/shell'
import { render, screen } from '@testing-library/react-native'
import { StyleSheet, Text } from 'react-native'
import { Icon, Provider as PaperProvider } from 'react-native-paper'

import { usePickedColors } from '@/components/playerColors'
import { ThemedToaster, TOAST_BADGE_SIZE, TOAST_LEVEL_ICONS, toastBadgeInk } from '@/components/ThemedToaster'
import { showNoHintToast } from '@/games/shared/gameToasts'

jest.mock('@/components/cardFont', () => ({ CARD_FONT_FAMILY: 'TestSerif' }))

// The toaster itself is stood in for: what's pinned here is what ThemedToaster hands it (the toaster's own stacking, swiping and timing are
// @rific/toaster's tests).
jest.mock('@rific/toaster', () => ({ ...jest.requireActual('@rific/toaster'), Toaster: jest.fn(() => null) }))

// Paper's Icon, wrapped so a test can see what each badge's glyph was drawn with.
jest.mock('react-native-paper', () => {
  const actual = jest.requireActual('react-native-paper')
  return { ...actual, Icon: jest.fn((props: object) => actual.Icon(props)) }
})

// The real card, wrapped so a test can see the toast was drawn on it.
jest.mock('@rific/dialogs', () => {
  const actual = jest.requireActual('@rific/dialogs')
  return { ...actual, OverlayCard: jest.fn((props: object) => actual.OverlayCard(props)) }
})

describe('ThemedToaster', () => {
  async function toasterProps(): Promise<ToasterProps> {
    await render(
      <PaperProvider>
        <ThemedToaster />
      </PaperProvider>
    )
    return (Toaster as unknown as jest.Mock).mock.lastCall![0]
  }

  it("stacks from the top, in the shell's place below the header, with no history or clear chips", async () => {
    const props = await toasterProps()
    expect(props.position).toBe('top')
    expect(props.wrapperStyle).toEqual(expect.objectContaining({ marginTop: HEADER_BOTTOM + TOAST_GAP }))
    expect(props.clearButton).toBeNull()
    expect(props.historyButton).toBeNull()
  })

  it("draws each toast on the dialogs' own card (OverlayCard), as a 40pt pill", async () => {
    const { Card, toastStyle } = await toasterProps()
    expect(toastStyle).toMatchObject({ borderRadius: 20, marginHorizontal: 0, minHeight: 40 })

    await render(
      <PaperProvider>
        {Card ? (
          <Card style={toastStyle} toast={new Toast({ title: 'Saved' })}>
            <Text>Saved</Text>
          </Card>
        ) : null}
      </PaperProvider>
    )
    expect(screen.getByText('Saved')).toBeTruthy()
    expect((OverlayCard as unknown as jest.Mock).mock.lastCall![0].style).toBe(toastStyle)
  })

  // Jay, 2026-10-17: the toasts were "still missing custom colors or icons". A bare 20pt glyph in the dark theme's primary (the muted card back)
  // all but vanished on the dark frosted pill, so each icon is now a filled badge in its level's color with the glyph knocked out of it.
  it("gives every level a bare glyph for its badge (the badge is the circle, so no ringed icons): the player's own color for news, the theme's role for the rest", async () => {
    const props = await toasterProps()
    expect(props.levelIcons).toBe(TOAST_LEVEL_ICONS)
    expect(TOAST_LEVEL_ICONS).toEqual({ error: 'close-thick', info: 'information-variant', success: 'check-bold', warning: 'exclamation-thick' })
    const { colors, primary } = await new Promise<{ colors: Record<string, string>; primary: string }>((resolve) => {
      const { useAutoPaperTheme } = jest.requireActual('@rific/auto-paper')
      function Read() {
        resolve({ colors: useAutoPaperTheme().colors, primary: usePickedColors().primary })
        return null
      }
      void render(
        <PaperProvider>
          <Read />
        </PaperProvider>
      )
    })
    expect(props.levelColors).toEqual({ error: colors.danger, info: primary, success: colors.success, warning: colors.warning })
  })

  it("draws the icon as a filled badge in the toast's color, as tall as a one-line pill less its inset, with the glyph in a contrasting ink", async () => {
    const { Icon: ToastIcon } = await toasterProps()
    await render(<PaperProvider>{ToastIcon ? <ToastIcon color='#9d2d53' name='lightbulb-off-outline' size={20} /> : null}</PaperProvider>)
    const glyph = (Icon as unknown as jest.Mock).mock.lastCall![0]
    expect(glyph).toMatchObject({ color: toastBadgeInk('#9d2d53'), source: 'lightbulb-off-outline' })
    expect(toastBadgeInk('#9d2d53')).toBe(getTintTextColor('#9d2d53', '#9d2d53', 1))
    expect(StyleSheet.flatten(screen.getByTestId('toast-badge').props.style)).toMatchObject({ backgroundColor: '#9d2d53', borderRadius: TOAST_BADGE_SIZE / 2, height: TOAST_BADGE_SIZE, width: TOAST_BADGE_SIZE })
  })
})

describe('showNoHintToast', () => {
  it("shows the no-hint copy with the Hint button's light bulb, switched off", () => {
    const info = jest.fn()
    showNoHintToast(info)
    expect(info).toHaveBeenCalledWith('No helpful moves right now.', undefined, undefined, { icon: 'lightbulb-off-outline' })
  })
})
