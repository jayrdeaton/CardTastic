import { FeedbackPressProvider, SegmentedButtons } from '@rific/feedback-press'
import { render } from '@testing-library/react-native'
import { readdirSync, readFileSync, statSync } from 'fs'
import { join, relative } from 'path'
import * as RNPaper from 'react-native-paper'

import { SEGMENT_RADIUS } from '@/components/segmentedButtons'

// Paper's SegmentedButtons smear the last segment's left border across it on iOS when the ends' corner image (twice the
// corner plus a point) is taller than the segment, whose height comes out a fraction over a whole point there (40.33 at
// the regular density). @rific/feedback-press's wrapper rounds them to fit, so every switch here is the wrapper's, with
// no theme over its own and the regular size.

const SRC = join(__dirname, '..', '..')

/** Every app source file (tests and mocks left out). */
function sourceFiles(dir = SRC): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === '__tests__' || name === '__mocks__' ? [] : sourceFiles(path)
    return /\.(ts|tsx)$/.test(name) ? [path] : []
  })
}

/** Each `<SegmentedButtons ... />` tag in a source, up to its closing `/>`. */
function segmentedTags(source: string): string[] {
  return [...source.matchAll(/<SegmentedButtons\b[\s\S]*?\/>/g)].map((match) => match[0])
}

/** What a source imports by name from a package. */
function importsFrom(source: string, from: string): string {
  return [...source.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*'([^']+)'/g)]
    .filter((match) => match[2] === from)
    .map((match) => match[1])
    .join()
}

describe('segmented switches', () => {
  it('round their ends so the corner image fits a regular segment', () => {
    // React Native's border image for an end segment: the corner, less the 1pt border, rounded up, on each side of a 1pt middle, plus the borders.
    expect(2 * (1 + Math.ceil(SEGMENT_RADIUS - 1)) + 1).toBeLessThanOrEqual(40)
  })

  it("SEGMENT_RADIUS is the corner feedback-press's switch gives Paper's", async () => {
    const themes: { roundness?: number }[] = []
    const paper = {
      ...RNPaper,
      SegmentedButtons: ({ theme }: { theme: { roundness?: number } }) => {
        themes.push(theme)
        return null
      }
    }
    await render(
      <FeedbackPressProvider paper={paper as unknown as typeof RNPaper}>
        <SegmentedButtons value='a' onValueChange={() => {}} buttons={[{ value: 'a', label: 'A' }]} />
      </FeedbackPressProvider>
    )
    // Paper rounds a segment at 5 x the theme's roundness
    expect(5 * (themes[0]?.roundness ?? 0)).toBe(SEGMENT_RADIUS)
  })

  it("every SegmentedButtons in the app is feedback-press's, with no theme of its own and the regular density", () => {
    const files = sourceFiles()
      .map((file) => ({ file: relative(SRC, file), source: readFileSync(file, 'utf8') }))
      .filter(({ source }) => segmentedTags(source).length > 0)
    expect(files.length).toBeGreaterThan(0)
    expect(files.filter(({ source }) => !/\bSegmentedButtons\b/.test(importsFrom(source, '@rific/feedback-press'))).map(({ file }) => file)).toEqual([])
    expect(files.filter(({ source }) => segmentedTags(source).some((tag) => /\b(theme|density)=/.test(tag))).map(({ file }) => file)).toEqual([])
  })
})
