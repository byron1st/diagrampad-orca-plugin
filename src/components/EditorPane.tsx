import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { DiagramSyntax, RenderError } from "../lib/syntax";
import type { RenderStatus } from "../lib/useDiagramRender";
import CodeEditor, { type CodeEditorHandle } from "./CodeEditor";
import { IconButton, Spinner } from "./Controls";
import { Icon } from "./Icons";

type Props = {
  code: string;
  syntax: DiagramSyntax;
  readOnly?: boolean;
  /** A new key starts a fresh editor (new undo history, search panel closed): another block, or an outside change. */
  editorKey: string | number;
  /** Where the fresh editor puts the cursor (1-based). */
  initialCursor?: { line: number; column: number };
  /** Reports the 1-based cursor line and column. */
  onCursor?: (line: number, column: number) => void;
  onChange: (code: string) => void;
  status: RenderStatus;
  ms: number | null;
  error: RenderError | null;
  wordWrap: boolean;
  onToggleWordWrap: () => void;
  style?: CSSProperties;
  /** Replaces the "Source" title (the pane tabs in the single-pane layout). */
  title?: ReactNode;
  /** Hidden but kept mounted, so the editor keeps its cursor, scroll and undo history. */
  hidden?: boolean;
};

function RenderStatusText({ status, ms }: { status: RenderStatus; ms: number | null }) {
  if (status === "rendering")
    return (
      <span className="status-item">
        <Spinner />
        Rendering…
      </span>
    );
  if (status === "error")
    return (
      <span className="status-item status-error">
        <Icon name="close" size={14} />1 error
      </span>
    );
  if (status === "rendered" && ms !== null)
    return (
      <span className="status-item status-ok">
        <Icon name="check" size={14} />
        Rendered in {ms} ms
      </span>
    );
  return null;
}

export default function EditorPane({
  code,
  syntax,
  readOnly = false,
  editorKey,
  initialCursor,
  onCursor,
  onChange,
  status,
  ms,
  error,
  wordWrap,
  onToggleWordWrap,
  style,
  title,
  hidden,
}: Props) {
  const editor = useRef<CodeEditorHandle>(null);
  const [cursor, setCursor] = useState(initialCursor ?? { line: 1, column: 1 });

  return (
    <section className="pane editor-pane" aria-label="Source" style={style} hidden={hidden}>
      <div className="pane-header">
        {title ?? <span className="pane-title">Source</span>}
        <span className="grow" />
        <IconButton
          icon="wrap"
          label="Word wrap"
          title="Word wrap"
          aria-pressed={wordWrap}
          onClick={onToggleWordWrap}
        />
      </div>
      <div className="editor-body">
        <CodeEditor
          key={editorKey}
          ref={editor}
          value={code}
          syntax={syntax}
          readOnly={readOnly}
          initialCursor={initialCursor}
          onChange={onChange}
          error={error}
          wordWrap={wordWrap}
          onCursor={(line, column) => {
            setCursor({ line, column });
            onCursor?.(line, column);
          }}
        />
      </div>
      {error && (
        <div className="error-banner" role="alert">
          <Icon name="alert" size={18} className="error-banner-icon" />
          <div className="error-banner-text">
            <p className="error-banner-title">{error.line !== undefined ? `Parse error on line ${error.line}` : "Parse error"}</p>
            <p className="error-banner-message">{error.message}</p>
          </div>
          {error.line !== undefined && (
            <button type="button" className="error-banner-action" onClick={() => editor.current?.goTo(error.line ?? 1, error.column)}>
              Go to line
            </button>
          )}
        </div>
      )}
      <div className="status-bar">
        <RenderStatusText status={status} ms={ms} />
        <span>
          Ln {cursor.line}, Col {cursor.column}
        </span>
        <span className="grow" />
        <span>Spaces: 2</span>
        <span>UTF-8</span>
      </div>
    </section>
  );
}
