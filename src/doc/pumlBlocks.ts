import { makeBlock, type Block } from './fence'

const START_RE = /^[ \t]*@start([a-z]+)\b/i

type Line = { start: number; textEnd: number; text: string }

function lines(text: string): Line[] {
  const out: Line[] = []
  let pos = 0
  while (pos <= text.length) {
    const lf = text.indexOf('\n', pos)
    const end = lf === -1 ? text.length : lf
    const textEnd = end > pos && text.charCodeAt(end - 1) === 13 ? end - 1 : end
    out.push({ start: pos, textEnd, text: text.slice(pos, textEnd) })
    if (lf === -1) break
    pos = lf + 1
  }
  return out
}

/**
 * Splits a `.puml` file into its `@start<kind>` … `@end<kind>` blocks. A block's span covers its
 * `@start…` line through its `@end…` line (without the trailing line break); the text between blocks
 * (comments, blank lines) stays outside every block. An unclosed last block runs to the end of the file.
 */
export function findPumlBlocks(text: string): Block[] {
  const all = lines(text)
  // A file ending in a line break has an empty last "line" that is not part of any block.
  if (all.length > 1 && all[all.length - 1].text === '' && all[all.length - 1].start === text.length) all.pop()
  const blocks: Block[] = []
  for (let i = 0; i < all.length; i++) {
    const open = START_RE.exec(all[i].text)
    if (!open) continue
    const endRe = new RegExp(`^[ \\t]*@end${open[1]}\\b`, 'i')
    let j = i + 1
    while (j < all.length && !endRe.test(all[j].text)) j++
    const last = Math.min(j, all.length - 1)
    const content = all
      .slice(i, last + 1)
      .map((l) => l.text)
      .join('\n')
    blocks.push(
      makeBlock({
        index: blocks.length,
        start: all[i].start,
        end: all[last].textEnd,
        content,
        prefix: '',
        syntaxId: 'plantuml',
        startLine: i + 1
      })
    )
    i = last
  }
  return blocks
}

/** The file's line break: CRLF when the file uses it, LF otherwise. */
export function fileEol(text: string): '\r\n' | '\n' {
  const lf = text.indexOf('\n')
  return lf > 0 && text.charCodeAt(lf - 1) === 13 ? '\r\n' : '\n'
}

/** Replaces the block's span with `content` (LF lines), written with the file's line break. */
export function replacePumlBlock(text: string, block: Block, content: string): string {
  const eol = fileEol(text)
  return text.slice(0, block.start) + content.split(/\r?\n/).join(eol) + text.slice(block.end)
}
