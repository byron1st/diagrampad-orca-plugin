import type { DiagramBlock } from "../doc/blocks";
import { syntaxById } from "../lib/syntax";

/** `2 / 5 · sequence · L42`: position, the syntax's type name (or its label when unknown) and the start line. */
export function blockLabel(block: DiagramBlock, count: number, content = block.content): string {
  const syntax = syntaxById(block.syntaxId);
  return `${block.index + 1} / ${count} · ${syntax.typeName(content) ?? syntax.label} · L${block.startLine}`;
}

type Props = {
  blocks: readonly DiagramBlock[];
  current: number;
  /** The open block's live text, so its entry follows edits. */
  currentContent: string;
  onSelect: (index: number) => void;
};

/** Chooses the block to edit; hidden for files with one block. */
export default function BlockPicker({ blocks, current, currentContent, onSelect }: Props) {
  if (blocks.length < 2) return null;
  return (
    <select className="block-picker" aria-label="Diagram block" value={current} onChange={(event) => onSelect(Number(event.target.value))}>
      {blocks.map((block) => (
        <option key={block.index} value={block.index}>
          {blockLabel(block, blocks.length, block.index === current ? currentContent : block.content)}
        </option>
      ))}
    </select>
  );
}
