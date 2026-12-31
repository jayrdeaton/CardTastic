import { type ReactElement } from 'react'
import { StyleSheet } from 'react-native'
// The one place this app imports it from: the marker is only exported by the package's experimental entry.
import { ScrollViewMarker } from 'react-native-screens/experimental'

const NO_EDGE_EFFECTS = { bottom: 'hidden', left: 'hidden', right: 'hidden', top: 'hidden' } as const

/** Turns off the effect iOS 26 and later draws over the edges of a scroll view (UIScrollEdgeEffect), which blurs and
 * tints what is behind it across the safe-area inset at the top. The board's scroll view is see-through and narrower than
 * a big window, so there the effect showed as a lighter strip on the felt, as wide as the board's column, under the title
 * bar on a Mac (Jay, 2026-12-30).
 *
 * The stack's own `scrollEdgeEffects` screen option can't do this: it only finds a scroll view by following first children
 * down from the screen, and the board's comes after GameContentGutter's left gutter.
 *
 * Its one child must be the ScrollView itself. The effect is set when this mounts, so a ScrollView that remounts by `key`
 * needs the same `key` here. */
export function PlainScrollEdges({ children }: { children: ReactElement }) {
  return (
    <ScrollViewMarker scrollEdgeEffects={NO_EDGE_EFFECTS} style={styles.fill}>
      {children}
    </ScrollViewMarker>
  )
}

const styles = StyleSheet.create({
  fill: {
    flex: 1
  }
})
