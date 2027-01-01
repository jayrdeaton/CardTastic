import { readdirSync, readFileSync, statSync } from 'fs'
import { join, relative } from 'path'

// @rific/heatmap presses its days and hours through React Native's own Pressable, with no click or buzz, unless it's given
// another as `pressable`. Every calendar here is given feedback-press's, like every other press in the app.

const SRC = join(__dirname, '..', '..')

/** Every app source file (tests and mocks left out). */
function sourceFiles(dir = SRC): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === '__tests__' || name === '__mocks__' ? [] : sourceFiles(path)
    return /\.tsx$/.test(name) ? [path] : []
  })
}

describe('the calendars', () => {
  it("press through feedback-press's Pressable", () => {
    const tags = sourceFiles().flatMap((file) => {
      const source = readFileSync(file, 'utf8')
      const ours = /import \{[^}]*\bPressable\b[^}]*\} from '@rific\/feedback-press'/.test(source)
      return [...source.matchAll(/<Heatmap\.\w+\s+(\S+)/g)].map(([, first]) => ({ file: relative(SRC, file), pressed: ours && first === 'pressable={Pressable}' }))
    })
    expect(tags).toHaveLength(3)
    expect(tags.filter(({ pressed }) => !pressed)).toEqual([])
  })
})
