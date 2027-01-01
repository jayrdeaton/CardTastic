import { getTriadicPalette, type TriadicPalette, useThemeSettings } from '@rific/auto-paper'
import { useMemo } from 'react'

// The player's theme as it was made (theme.ts's playerTheme): the muted card back, and the two colors the theme sets round it.
// The theme's own `primary`, `secondary` and `tertiary` are for words and line icons: pack.ts's `paletteTone` darkens a pale one in
// light mode so it reads on white, which turns yellow brown. Anything filled with the color takes it from here. A dialog's button
// and header take it from @rific/dialogs' useDialogAccent, which packRoot.tsx hands this same color.
export function usePickedColors(): TriadicPalette {
  const { color, harmony } = useThemeSettings().settings
  return useMemo(() => (typeof color === 'string' ? getTriadicPalette(color, harmony) : color), [color, harmony])
}
