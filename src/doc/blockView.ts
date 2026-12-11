import { replaceBlockContent, type DiagramBlock, type FileKind } from './blocks'

/**
 * Frozen view of one block: the file text and block span as they were when the block was
 * opened. Every edit rebuilds the file from this snapshot, so the block is never searched for
 * again — typing a fence or `@end…` line inside the block cannot move or duplicate text around it.
 */
export interface BlockView {
  kind: FileKind
  text: string
  block: DiagramBlock
}

export function openBlockView(kind: FileKind, text: string, block: DiagramBlock): BlockView {
  return { kind, text, block }
}

/** File text with the block content replaced by `content`, using the block's prefix and the file's line breaks. */
export function composeBlockView(view: BlockView, content: string): string {
  return replaceBlockContent(view.kind, view.text, view.block, content)
}
