import { describe, expect, it } from 'vitest'
import { findBlocks, hashContent, replaceBlock } from './fence'

describe('fence.ts', () => {
  it('finds basic backtick and tilde mermaid blocks', () => {
    const md = [
      '# Title',
      '',
      '```mermaid',
      'flowchart LR',
      '  A --> B',
      '```',
      '',
      '~~~MERMAID theme="dark"',
      'sequenceDiagram',
      '  Alice->>Bob: Hi',
      '~~~',
      ''
    ].join('\n')

    const blocks = findBlocks(md)
    expect(blocks).toHaveLength(2)

    expect(blocks[0].index).toBe(0)
    expect(blocks[0].prefix).toBe('')
    expect(blocks[0].content).toBe('flowchart LR\n  A --> B')
    expect(blocks[0].hash).toBe(hashContent('flowchart LR\n  A --> B'))
    expect(md.slice(blocks[0].start, blocks[0].end)).toBe('flowchart LR\n  A --> B\n')

    expect(blocks[1].index).toBe(1)
    expect(blocks[1].prefix).toBe('')
    expect(blocks[1].content).toBe('sequenceDiagram\n  Alice->>Bob: Hi')
  })

  it('ignores non-mermaid blocks and info strings starting with mermaidjs', () => {
    const md = [
      '```ts',
      'const x = 1',
      '```',
      '',
      '```mermaidjs',
      'flowchart LR',
      '```',
      '',
      '```mermaid`inline',
      'flowchart LR',
      '```'
    ].join('\n')

    expect(findBlocks(md)).toEqual([])
  })

  it('handles 4-backtick fences containing ``` text and outer 4-backtick non-mermaid fences', () => {
    const md = [
      '````mermaid',
      'flowchart LR',
      '  A["```code```"] --> B',
      '```',
      '  B --> C',
      '````',
      '',
      '````markdown',
      '```mermaid',
      'flowchart TD',
      '  X --> Y',
      '```',
      '````'
    ].join('\n')

    const blocks = findBlocks(md)
    expect(blocks).toHaveLength(1)
    expect(blocks[0].content).toBe('flowchart LR\n  A["```code```"] --> B\n```\n  B --> C')

    const updated = replaceBlock(md, blocks[0], 'flowchart TD\n  A --> Z')
    expect(findBlocks(updated)).toHaveLength(1)
    expect(findBlocks(updated)[0].content).toBe('flowchart TD\n  A --> Z')
    expect(updated).toContain('````markdown\n```mermaid')
  })

  it('ignores unclosed fences without crashing', () => {
    const md = ['# Unclosed', '', '```mermaid', 'flowchart LR', '  A --> B'].join('\n')
    expect(findBlocks(md)).toEqual([])

    const unclosedInQuote = ['> ```mermaid', '> flowchart LR', '', 'Outside quote'].join('\n')
    expect(findBlocks(unclosedInQuote)).toEqual([])
  })

  it('handles callouts / nested blockquotes and strips/re-applies prefixes per line', () => {
    const md = [
      '> [!note] Architecture',
      '> ```mermaid',
      '> flowchart LR',
      '>   A --> B',
      '>',
      '>   B --> C',
      '> ```',
      '',
      '> > Nested quote',
      '> > ~~~mermaid',
      '> > graph TD',
      '> >   X --> Y',
      '> > ~~~'
    ].join('\n')

    const blocks = findBlocks(md)
    expect(blocks).toHaveLength(2)
    expect(blocks[0].prefix).toBe('> ')
    expect(blocks[0].content).toBe('flowchart LR\n  A --> B\n\n  B --> C')

    expect(blocks[1].prefix).toBe('> > ')
    expect(blocks[1].content).toBe('graph TD\n  X --> Y')

    const replaced = replaceBlock(md, blocks[0], 'flowchart TD\n  A --> D\n\n  D --> E')
    expect(replaced).toContain('> flowchart TD\n>   A --> D\n>\n>   D --> E\n> ```')
    expect(findBlocks(replaced)[0].content).toBe('flowchart TD\n  A --> D\n\n  D --> E')
    expect(findBlocks(replaced)[1].content).toBe('graph TD\n  X --> Y')
  })

  it('handles nested list indentation and preserves inner diagram indentation', () => {
    const md = [
      '- Top item',
      '  - Nested item',
      '    ```mermaid',
      '    flowchart LR',
      '      A --> B',
      '',
      '      B --> C',
      '    ```',
      '  - Next item'
    ].join('\n')

    const blocks = findBlocks(md)
    expect(blocks).toHaveLength(1)
    expect(blocks[0].prefix).toBe('    ')
    expect(blocks[0].content).toBe('flowchart LR\n  A --> B\n\n  B --> C')

    const updated = replaceBlock(md, blocks[0], 'flowchart LR\n  A --> Z')
    expect(updated).toBe(
      [
        '- Top item',
        '  - Nested item',
        '    ```mermaid',
        '    flowchart LR',
        '      A --> Z',
        '    ```',
        '  - Next item'
      ].join('\n')
    )
  })

  it('is CRLF safe on findBlocks and replaceBlock', () => {
    const md = ['# CRLF Doc', '> ```mermaid', '> flowchart LR', '>   A --> B', '> ```', 'End'].join(
      '\r\n'
    )

    const blocks = findBlocks(md)
    expect(blocks).toHaveLength(1)
    expect(blocks[0].content).toBe('flowchart LR\n  A --> B')

    const updated = replaceBlock(md, blocks[0], 'flowchart TD\n  C --> D')
    expect(updated).toBe(
      ['# CRLF Doc', '> ```mermaid', '> flowchart TD', '>   C --> D', '> ```', 'End'].join('\r\n')
    )
    expect(findBlocks(updated)[0].content).toBe('flowchart TD\n  C --> D')
  })

  it('handles empty mermaid blocks and replacing to empty content', () => {
    const md = ['```mermaid', '```'].join('\n')
    const blocks = findBlocks(md)
    expect(blocks).toHaveLength(1)
    expect(blocks[0].content).toBe('')
    expect(blocks[0].start).toBe(blocks[0].end)

    const filled = replaceBlock(md, blocks[0], 'flowchart LR\n  A --> B')
    expect(filled).toBe('```mermaid\nflowchart LR\n  A --> B\n```')

    const filledBlocks = findBlocks(filled)
    expect(replaceBlock(filled, filledBlocks[0], '')).toBe(md)
  })

  it('finds plantuml and puml fences case-insensitively, with their syntax and start line', () => {
    const md = [
      '# Doc', //                     1
      '```Mermaid', //                2
      'graph TD', //                  3
      '```', //                       4
      '~~~puml', //                   5
      '@startuml', //                 6
      'A -> B', //                    7
      '@enduml', //                   8
      '~~~', //                       9
      '```PlantUML title="x"', //     10
      '@startmindmap', //             11
      '@endmindmap', //               12
      '```', //                       13
      '```js', //                     14
      'x', //                         15
      '```', //                       16
      '@startuml', //                 17
      'A -> B', //                    18
      '@enduml' //                    19
    ].join('\n')
    const blocks = findBlocks(md)
    expect(blocks.map((b) => [b.syntaxId, b.startLine])).toEqual([
      ['mermaid', 3],
      ['plantuml', 6],
      ['plantuml', 11]
    ])
    expect(blocks[1].content).toBe('@startuml\nA -> B\n@enduml')
  })

  it('reads the first info word before an attribute block', () => {
    expect(findBlocks('```mermaid{.x}\ngraph TD\n```\n')[0]?.syntaxId).toBe('mermaid')
    expect(findBlocks('```pumlx\n@startuml\n```\n')).toEqual([])
  })
})

describe('hashContent', () => {
  it.each([
    ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
    ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
    ['한글 다이어그램 😀', '63c79a51ef3e8f0da0ec0a1e09af5060f69a499180a9c5fb38d11e16ab5203a6'],
    ['a'.repeat(55), '9f4390f8d30c2dd92ec9f095b65e2b9ae9b0a925a5258e241c9f1e910f734318'],
    ['a'.repeat(56), 'b35439a4ac6f0948b6d6f9e3c6af0f5f590ce20f1bde7090ef7970686ec6738a'],
    ['a'.repeat(64), 'ffe054fe7ae0cb6dc65c3af9b61d5209f439851db43d0ba5997337df154668eb']
  ])('is the SHA-256 hex digest of the UTF-8 text (%#)', (text, digest) => {
    expect(hashContent(text)).toBe(digest)
  })

  it('gives the same digest for short text after hashing a long one', () => {
    const before = hashContent('abc')
    hashContent('x'.repeat(5000))
    expect(hashContent('abc')).toBe(before)
  })
})

describe('findBlocks edge cases', () => {
  it('reads a fence opened on a list item line, with the item indent as prefix', () => {
    const md = '1. Step\n2. ```mermaid\n   graph TD\n     A --> B\n   ```\n3. Next\n'
    const [block] = findBlocks(md)
    expect(block.prefix).toBe('   ')
    expect(block.content).toBe('graph TD\n  A --> B')
    expect(block.startLine).toBe(3)
    expect(replaceBlock(md, block, 'graph LR')).toBe('1. Step\n2. ```mermaid\n   graph LR\n   ```\n3. Next\n')
  })

  it('closes a fence only with the same character, at least as long, with nothing after it', () => {
    const md = [
      '~~~~mermaid',
      '```',
      '~~~',
      '~~~~ trailing',
      'graph TD',
      '   ~~~~~  ',
      'after'
    ].join('\n')
    const blocks = findBlocks(md)
    expect(blocks).toHaveLength(1)
    expect(blocks[0].content).toBe('```\n~~~\n~~~~ trailing\ngraph TD')
  })

  it('does not close a fence with a line indented four spaces', () => {
    const blocks = findBlocks('```mermaid\ngraph TD\n    ```\n```\n')
    expect(blocks.map((b) => b.content)).toEqual(['graph TD\n    ```'])
  })

  it('reads the line that ends a blockquote again outside it, so a fence there still counts', () => {
    const md = ['> ```mermaid', '> graph TD', '```mermaid', 'graph LR', '```'].join('\n')
    const blocks = findBlocks(md)
    expect(blocks).toHaveLength(1)
    expect(blocks[0].content).toBe('graph LR')
    expect(blocks[0].prefix).toBe('')
    expect(blocks[0].startLine).toBe(4)
  })

  it('counts start lines across CRLF files and fences of other languages', () => {
    const md = ['```js', 'x', '```', '', '```mermaid', 'graph TD', '```'].join('\r\n')
    const [block] = findBlocks(md)
    expect(block.startLine).toBe(6)
    expect(block.index).toBe(0)
    expect(md.slice(block.start, block.end)).toBe('graph TD\r\n')
  })

  it('fills an empty block in a CRLF file with CRLF line breaks', () => {
    const md = 'a\r\n```mermaid\r\n```\r\n'
    const [block] = findBlocks(md)
    expect(replaceBlock(md, block, 'graph TD\nA')).toBe('a\r\n```mermaid\r\ngraph TD\r\nA\r\n```\r\n')
  })

  it('leaves every other byte of the file alone when one block is replaced', () => {
    const md = '# T\r\n\r\n```mermaid\r\ngraph TD\r\n```\r\n\r\ntext\r\n\r\n~~~puml\r\n@startuml\r\n@enduml\r\n~~~\r\n'
    const [first, second] = findBlocks(md)
    const out = replaceBlock(md, second, '@startuml\nA -> B\n@enduml')
    expect(out).toBe('# T\r\n\r\n```mermaid\r\ngraph TD\r\n```\r\n\r\ntext\r\n\r\n~~~puml\r\n@startuml\r\nA -> B\r\n@enduml\r\n~~~\r\n')
    expect(out.slice(0, first.end)).toBe(md.slice(0, first.end))
  })
})
