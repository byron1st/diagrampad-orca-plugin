import { describe, expect, it } from 'vitest'
import { extractBlocks } from './blocks'
import { findBlocks } from './fence'
import { locateBlock } from './locate'

const md = (...contents: string[]): string => contents.map((c) => '```mermaid\n' + c + '\n```\n').join('\ntext\n\n')

describe('locateBlock', () => {
  it('prefers the same index with the same content', () => {
    const blocks = findBlocks(md('graph A', 'graph B', 'graph A'))
    expect(locateBlock(blocks, 2, 'graph A')?.index).toBe(2)
  })

  it('follows the content when a block moved', () => {
    const blocks = findBlocks(md('graph new', 'graph A', 'graph B'))
    expect(locateBlock(blocks, 0, 'graph A')?.index).toBe(1)
  })

  it('falls back to the same index, then to the last block', () => {
    const blocks = findBlocks(md('graph X', 'graph Y'))
    expect(locateBlock(blocks, 1, 'graph edited')?.index).toBe(1)
    expect(locateBlock(blocks, 5, 'graph edited')?.index).toBe(1)
    expect(locateBlock([], 0, 'graph A')).toBeNull()
  })
})

describe('locateBlock for whole-file and cnc blocks', () => {
  it('keeps the only block of a .cnc file when the file changed outside', () => {
    const blocks = extractBlocks('cnc', 'component A "a"\n')
    expect(locateBlock(blocks, 0, 'component A "a"\n')).toBe(blocks[0])
    expect(locateBlock(blocks, 0, 'component Old "old"\n')).toBe(blocks[0])
  })

  it('matches the content of a CRLF .cnc file, which blocks hold with LF breaks', () => {
    const blocks = extractBlocks('cnc', 'component A "a"\r\ncomponent B "b"\r\n')
    expect(locateBlock(blocks, 0, 'component A "a"\ncomponent B "b"\n')?.hash).toBe(blocks[0].hash)
  })

  it('finds the block of an empty .cnc file', () => {
    const blocks = extractBlocks('cnc', '')
    expect(blocks).toHaveLength(1)
    expect(locateBlock(blocks, 0, '')).toBe(blocks[0])
    expect(locateBlock(blocks, 3, 'component A "a"')).toBe(blocks[0])
  })

  it('follows a cnc fence that moved in a markdown file, among other syntaxes', () => {
    const md = '```cnc\ncomponent New "n"\n```\n\n```mermaid\ngraph TD\n```\n\n```cnc\ncomponent A "a"\n```\n'
    const blocks = extractBlocks('markdown', md)
    expect(locateBlock(blocks, 0, 'component A "a"')?.index).toBe(2)
    expect(locateBlock(blocks, 1, 'graph TD')?.syntaxId).toBe('mermaid')
  })

  it('does not mix the content of a cnc and a mermaid block that read the same', () => {
    const md = '```mermaid\nsame\n```\n\n```cnc\nsame\n```\n'
    const blocks = extractBlocks('markdown', md)
    expect(locateBlock(blocks, 1, 'same')?.syntaxId).toBe('cnc')
    expect(locateBlock(blocks, 0, 'same')?.syntaxId).toBe('mermaid')
  })
})
