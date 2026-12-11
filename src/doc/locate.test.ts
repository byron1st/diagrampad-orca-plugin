import { describe, expect, it } from 'vitest'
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
