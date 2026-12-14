// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { extractBlocks, replaceBlockContent } from './blocks'

describe('extractBlocks', () => {
  it('treats a whole .mmd file as one Mermaid block, even when empty or PlantUML-looking', () => {
    expect(extractBlocks('mermaid', '')).toMatchObject([{ index: 0, content: '', syntaxId: 'mermaid', startLine: 1 }])
    expect(extractBlocks('mermaid', '@startuml\nA -> B\n@enduml')[0].syntaxId).toBe('mermaid')
  })

  it('treats a whole .cnc file as one C&C block, even when empty', () => {
    expect(extractBlocks('cnc', '')).toMatchObject([{ index: 0, content: '', syntaxId: 'cnc', startLine: 1 }])
    expect(extractBlocks('cnc', 'component A "a"\r\n')).toMatchObject([{ content: 'component A "a"\n', syntaxId: 'cnc' }])
  })

  it('picks the cnc fence in markdown, case-insensitively', () => {
    expect(extractBlocks('markdown', '```CNC\ncomponent A "a"\n```\n')).toMatchObject([{ syntaxId: 'cnc', content: 'component A "a"' }])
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

  it('keeps the line breaks of a .cnc file', () => {
    const text = 'component A "a"\r\ncomponent B "b"\r\n'
    const [block] = extractBlocks('cnc', text)
    expect(replaceBlockContent('cnc', text, block, 'component A "a"\n\ncomponent B "b"\n')).toBe('component A "a"\r\n\r\ncomponent B "b"\r\n')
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

describe('whole-file kinds (.mmd and .cnc)', () => {
  const FENCED = 'component A "a"\n```mermaid\ngraph TD\n```\n@startuml\nA -> B\n@enduml\n'

  it('keeps a .cnc file that contains fence text as one whole-file block', () => {
    const blocks = extractBlocks('cnc', FENCED)
    expect(blocks).toHaveLength(1)
    expect(blocks[0]).toMatchObject({ index: 0, start: 0, end: FENCED.length, content: FENCED, prefix: '', syntaxId: 'cnc', startLine: 1 })
  })

  it('writes an edit of a fence-containing .cnc file without touching anything around it', () => {
    const [block] = extractBlocks('cnc', FENCED)
    const edited = FENCED + '```cnc\ncomponent B "b"\n```\n'
    expect(replaceBlockContent('cnc', FENCED, block, edited)).toBe(edited)
  })

  it('spans the whole text, so a mixed-break file is written with the first break kind', () => {
    const text = 'a\r\nb\nc\r\n'
    const [block] = extractBlocks('cnc', text)
    expect(block).toMatchObject({ start: 0, end: text.length, content: 'a\nb\nc\n' })
    expect(replaceBlockContent('cnc', text, block, 'a\nb\nc\n')).toBe('a\r\nb\r\nc\r\n')
  })

  it('writes into an empty .cnc file with LF breaks and back to empty', () => {
    const [block] = extractBlocks('cnc', '')
    expect(replaceBlockContent('cnc', '', block, 'component A "a"\ncomponent B "b"')).toBe('component A "a"\ncomponent B "b"')
    expect(replaceBlockContent('cnc', 'component A "a"\r\n', extractBlocks('cnc', 'component A "a"\r\n')[0], '')).toBe('')
  })

  it('does not treat a lone first-line break as CRLF', () => {
    // fileEol needs a "\n" at index > 0 preceded by "\r"; a file that starts with "\n" is LF.
    const text = '\ncomponent A "a"\r\n'
    const [block] = extractBlocks('cnc', text)
    expect(replaceBlockContent('cnc', text, block, 'x\ny')).toBe('x\ny')
  })

  it.each([
    ['empty', ''],
    ['LF', 'graph TD\n  A\n'],
    ['CRLF', 'graph TD\r\n  A\r\n'],
    ['fence text', FENCED],
    ['puml text', '@startuml\nA -> B\n@enduml\n']
  ])('.mmd and .cnc differ only by syntax id (%s)', (_name, text) => {
    const [mmd] = extractBlocks('mermaid', text)
    const [cnc] = extractBlocks('cnc', text)
    expect(mmd.syntaxId).toBe('mermaid')
    expect({ ...cnc, syntaxId: 'mermaid', hash: undefined }).toEqual({ ...mmd, hash: undefined })
    expect(cnc.hash).toBe(mmd.hash)
    const edit = 'x\r\ny\nz'
    expect(replaceBlockContent('cnc', text, cnc, edit)).toBe(replaceBlockContent('mermaid', text, mmd, edit))
  })

  it('keeps .mmd whole-file semantics: Mermaid even when it holds a cnc fence', () => {
    const text = '```cnc\ncomponent A "a"\n```\n'
    expect(extractBlocks('mermaid', text)).toMatchObject([{ content: text, syntaxId: 'mermaid' }])
  })
})

describe('markdown fences of every syntax', () => {
  it('finds cnc, CNC and "cnc title" fences between mermaid and plantuml ones, in file order', () => {
    const md = [
      '# Doc', //                      1
      '```mermaid', //                 2
      'graph TD', //                   3
      '```', //                        4
      '```cnc', //                     5
      'component A "a"', //            6
      '```', //                        7
      '~~~CNC', //                     8
      'component B "b"', //            9
      '~~~', //                       10
      '```cnc title="orders"', //     11
      'component C "c"', //           12
      '```', //                       13
      '```puml', //                   14
      '@startuml', //                 15
      'A -> B', //                    16
      '@enduml', //                   17
      '```', //                       18
      '```cncx', //                   19
      'component D "d"', //           20
      '```', //                       21
      '```cnc{.wide}', //             22
      'component E "e"', //           23
      '```'
    ].join('\n')
    const blocks = extractBlocks('markdown', md)
    expect(blocks.map((b) => [b.index, b.syntaxId, b.startLine, b.content.split('\n')[0]])).toEqual([
      [0, 'mermaid', 3, 'graph TD'],
      [1, 'cnc', 6, 'component A "a"'],
      [2, 'cnc', 9, 'component B "b"'],
      [3, 'cnc', 12, 'component C "c"'],
      [4, 'plantuml', 15, '@startuml'],
      [5, 'cnc', 23, 'component E "e"']
    ])
  })

  it('replaces a cnc fence with the file CRLF and leaves its neighbours alone', () => {
    const md = '```mermaid\r\ngraph TD\r\n```\r\n\r\n```CNC title="x"\r\ncomponent A "a"\r\n```\r\n'
    const blocks = extractBlocks('markdown', md)
    expect(blocks.map((b) => b.syntaxId)).toEqual(['mermaid', 'cnc'])
    expect(replaceBlockContent('markdown', md, blocks[1], 'component A "a"\ncomponent B "b"')).toBe(
      '```mermaid\r\ngraph TD\r\n```\r\n\r\n```CNC title="x"\r\ncomponent A "a"\r\ncomponent B "b"\r\n```\r\n'
    )
  })

  it('keeps a cnc fence nested in a longer fence of another language as text', () => {
    const md = '````md\n```cnc\ncomponent A "a"\n```\n````\n'
    expect(extractBlocks('markdown', md)).toEqual([])
  })

  it('ignores an unclosed cnc fence', () => {
    expect(extractBlocks('markdown', '```cnc\ncomponent A "a"\n')).toEqual([])
  })
})
