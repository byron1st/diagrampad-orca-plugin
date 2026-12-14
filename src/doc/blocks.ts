import { findBlocks, makeBlock, replaceBlock, type Block } from './fence'
import { fileEol, findPumlBlocks, replacePumlBlock } from './pumlBlocks'

/** Which custom editor opened the file; each manifest editor has its own entry. Orca does not tell the frame the file name. */
export type FileKind = 'mermaid' | 'plantuml' | 'markdown' | 'cnc'

/** One editable diagram of a file: its span, prefix-free LF content, content hash, syntax and 1-based start line. */
export type DiagramBlock = Block

/** `.mmd`, `.cnc`: the whole file is one block of that syntax, whatever it contains (an empty file included). */
function wholeFile(text: string, syntaxId: Extract<FileKind, 'mermaid' | 'cnc'>): DiagramBlock[] {
  const content = text.replace(/\r\n/g, '\n')
  return [makeBlock({ index: 0, start: 0, end: text.length, content, prefix: '', syntaxId, startLine: 1 })]
}

/** The diagram blocks of a file, by the editor that opened it (SPEC FR-1). */
export function extractBlocks(kind: FileKind, text: string): DiagramBlock[] {
  switch (kind) {
    case 'mermaid':
    case 'cnc':
      return wholeFile(text, kind)
    case 'plantuml':
      return findPumlBlocks(text)
    case 'markdown':
      return findBlocks(text)
  }
}

/** The file text with `block`'s content replaced by `content` (LF lines), keeping prefixes and the file's line breaks. */
export function replaceBlockContent(kind: FileKind, text: string, block: DiagramBlock, content: string): string {
  switch (kind) {
    case 'mermaid':
    case 'cnc':
      return content.split(/\r?\n/).join(fileEol(text))
    case 'plantuml':
      return replacePumlBlock(text, block, content)
    case 'markdown':
      return replaceBlock(text, block, content)
  }
}
