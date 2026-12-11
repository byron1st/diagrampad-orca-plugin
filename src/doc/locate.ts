import { hashContent } from './fence'
import type { DiagramBlock } from './blocks'

/**
 * The block to keep open after the file changed outside the editor: same index and content, then
 * the same content anywhere, then the same index, then the last block. Null when there are none.
 */
export function locateBlock(blocks: readonly DiagramBlock[], index: number, content: string): DiagramBlock | null {
  if (blocks.length === 0) return null
  const hash = hashContent(content)
  return (
    blocks.find((b) => b.index === index && b.hash === hash) ??
    blocks.find((b) => b.hash === hash) ??
    blocks[index] ??
    blocks[blocks.length - 1]
  )
}
