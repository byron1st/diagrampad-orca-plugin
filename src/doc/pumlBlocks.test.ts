import { describe, expect, it } from 'vitest'
import { fileEol, findPumlBlocks, replacePumlBlock } from './pumlBlocks'

describe('findPumlBlocks', () => {
  it('splits @start…/@end… blocks and leaves the text between them out', () => {
    const text = "' title comment\n\n@startuml\nA -> B\n@enduml\n\n' between\n  @startmindmap\n* root\n  @endmindmap\n"
    const blocks = findPumlBlocks(text)
    expect(blocks.map((b) => [b.index, b.startLine, b.content])).toEqual([
      [0, 3, '@startuml\nA -> B\n@enduml'],
      [1, 8, '  @startmindmap\n* root\n  @endmindmap']
    ])
    expect(text.slice(blocks[0].start, blocks[0].end)).toBe('@startuml\nA -> B\n@enduml')
    expect(blocks.every((b) => b.syntaxId === 'plantuml' && b.prefix === '')).toBe(true)
  })

  it('matches the end line to its own kind', () => {
    const [block] = findPumlBlocks('@startmindmap\n@enduml\n* a\n@endmindmap')
    expect(block.content).toBe('@startmindmap\n@enduml\n* a\n@endmindmap')
  })

  it('runs an unclosed last block to the end of the file, without the final line break', () => {
    const text = '@startuml\nA -> B\n@enduml\n@startuml\nC -> D\n'
    const blocks = findPumlBlocks(text)
    expect(blocks).toHaveLength(2)
    expect(blocks[1].content).toBe('@startuml\nC -> D')
    expect(blocks[1].end).toBe(text.length - 1)
  })

  it('finds nothing without an @start line, and in an empty file', () => {
    expect(findPumlBlocks("' just a comment\nA -> B\n")).toEqual([])
    expect(findPumlBlocks('')).toEqual([])
  })

  it('reads CRLF files and writes replacements back with CRLF', () => {
    const text = '@startuml\r\nA -> B\r\n@enduml\r\n'
    const [block] = findPumlBlocks(text)
    expect(block.content).toBe('@startuml\nA -> B\n@enduml')
    expect(replacePumlBlock(text, block, '@startuml\nA -> C\n@enduml')).toBe('@startuml\r\nA -> C\r\n@enduml\r\n')
  })
})

describe('fileEol', () => {
  it('is CRLF only when the first line ends in CRLF', () => {
    expect(fileEol('a\r\nb\n')).toBe('\r\n')
    expect(fileEol('a\nb\r\n')).toBe('\n')
    expect(fileEol('single line')).toBe('\n')
    expect(fileEol('')).toBe('\n')
  })
})

describe('findPumlBlocks edge cases', () => {
  it('accepts a diagram name after @start… and any letter case', () => {
    const blocks = findPumlBlocks('@startuml login-flow\nA -> B\n@enduml\n@STARTMINDMAP\n* a\n@ENDMINDMAP\n')
    expect(blocks.map((b) => [b.startLine, b.content])).toEqual([
      [1, '@startuml login-flow\nA -> B\n@enduml'],
      [4, '@STARTMINDMAP\n* a\n@ENDMINDMAP']
    ])
  })

  it('replaces the middle block and keeps the text around it', () => {
    const text = "' head\n@startuml\nA -> B\n@enduml\n' mid\n@startuml\nC -> D\n@enduml\n' tail\n"
    const [, second] = findPumlBlocks(text)
    expect(replacePumlBlock(text, second, '@startuml\nX -> Y\nY -> Z\n@enduml')).toBe(
      "' head\n@startuml\nA -> B\n@enduml\n' mid\n@startuml\nX -> Y\nY -> Z\n@enduml\n' tail\n"
    )
  })

  it('ends a block at the end of a file without a final line break', () => {
    const text = '@startuml\nA -> B\n@enduml'
    const [block] = findPumlBlocks(text)
    expect(block.end).toBe(text.length)
    expect(replacePumlBlock(text, block, block.content)).toBe(text)
  })
})
