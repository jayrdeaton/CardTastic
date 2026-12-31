import { render, screen } from '@testing-library/react-native'
import { readFileSync } from 'fs'
import { join } from 'path'
import { ScrollView, View } from 'react-native'

import { PlainScrollEdges } from '@/components/PlainScrollEdges'

// iOS 26 and later draws an effect over a scroll view's edges. Over the board's see-through one it was a lighter strip
// across the top of the felt on a Mac (Jay, 2026-12-30).

it('hides the effect on every edge of the ScrollView it holds, which is its only child', async () => {
  await render(
    <PlainScrollEdges>
      <ScrollView testID='board'>
        <View />
      </ScrollView>
    </PlainScrollEdges>
  )
  const marker = screen.getByTestId('board').parent
  expect(marker?.type).toBe('RNSScrollViewMarker')
  expect(marker?.props).toMatchObject({ topScrollEdgeEffect: 'hidden', bottomScrollEdgeEffect: 'hidden', leftScrollEdgeEffect: 'hidden', rightScrollEdgeEffect: 'hidden' })
  expect(marker?.children).toHaveLength(1)
})

it("holds the game board's ScrollView, remounting with it on a new deal", () => {
  const source = readFileSync(join(__dirname, '../../components/GameChrome.tsx'), 'utf8')
  expect(source).toMatch(/<PlainScrollEdges key=\{boardKey\}>\s*<ScrollView /)
})
