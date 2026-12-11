// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { extractBlocks, replaceBlockContent } from './blocks'

describe('extractBlocks', () => {
  it('treats a whole .mmd file as one Mermaid block, even when empty or PlantUML-looking', () => {
    expect(extractBlocks('mermaid', '')).toMatchObject([{ index: 0, content: '', syntaxId: 'mermaid', startLine: 1 }])
    expect(extractBlocks('mermaid', '@startuml\nA -> B\n@enduml')[0].syntaxId).toBe('mermaid')
  })

  it('ignores @startuml outside fences in markdown', () => {
    expect(extractBlocks('markdown', '@startuml\nA -> B\n@enduml\n')).toEqual([])
  })

  it('extracts and replaces 1 MB of markdown within 50 ms each (median of warm runs)', () => {
    // About 11 000 diagram blocks: far more than a real document.
    const chunk = '## Section\n\nSome prose that is not a diagram.\n\n```mermaid\nflowchart TD\n  A --> B\n  B --> C\n```\n\n'
    const text = chunk.repeat(Math.ceil((1024 * 1024) / chunk.length))
    const median = (run: () => void): number => {
      for (let i = 0; i < 2; i++) run()
      const times = Array.from({ length: 5 }, () => {
        const t = performance.now()
        run()
        return performance.now() - t
      }).sort((x, y) => x - y)
      return times[2]
    }
    const blocks = extractBlocks('markdown', text)
    const last = blocks[blocks.length - 1]
    const out = replaceBlockContent('markdown', text, last, 'flowchart LR\n  X --> Y')
    expect(out.endsWith('```mermaid\nflowchart LR\n  X --> Y\n```\n\n')).toBe(true)
    expect(median(() => extractBlocks('markdown', text))).toBeLessThan(50)
    expect(median(() => replaceBlockContent('markdown', text, last, 'flowchart LR\n  X --> Y'))).toBeLessThan(50)
  })
})

describe('replaceBlockContent', () => {
  it('writes a whole .mmd file with LF breaks when the file has them', () => {
    const [block] = extractBlocks('mermaid', 'graph TD\n  A\n')
    expect(replaceBlockContent('mermaid', 'graph TD\n  A\n', block, 'graph LR\r\n  B\n')).toBe('graph LR\n  B\n')
  })

  it('replaces a .puml block and a markdown fence through the same call', () => {
    const puml = '@startuml\nA -> B\n@enduml\n'
    const [pumlBlock] = extractBlocks('plantuml', puml)
    expect(replaceBlockContent('plantuml', puml, pumlBlock, '@startuml\nB -> C\n@enduml')).toBe('@startuml\nB -> C\n@enduml\n')
    const md = '```mermaid\ngraph TD\n```\n'
    const [mdBlock] = extractBlocks('markdown', md)
    expect(replaceBlockContent('markdown', md, mdBlock, 'graph LR')).toBe('```mermaid\ngraph LR\n```\n')
  })

  it('extracts .puml blocks for the plantuml kind', () => {
    expect(extractBlocks('plantuml', "' c\n@startuml\nA -> B\n@enduml\n")).toMatchObject([{ index: 0, startLine: 2, syntaxId: 'plantuml' }])
  })
})
