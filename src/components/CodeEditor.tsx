import { Compartment, EditorSelection, RangeSet, RangeSetBuilder, StateEffect, StateField, type Extension } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  GutterMarker,
  gutterLineClass,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import { search } from "@codemirror/search";
import CodeMirror, { type ReactCodeMirrorRef } from "@uiw/react-codemirror";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type { DiagramSyntax } from "../lib/syntax";

/** Where the current parse error points; line is 1-based, column 0-based. */
export type ErrorLocation = { line?: number; column?: number } | null;

export type CodeEditorHandle = {
  /** Moves the cursor to a 1-based line (and 0-based column) and focuses the editor. */
  goTo: (line: number, column?: number) => void;
};

const setError = StateEffect.define<ErrorLocation>();

class ErrorGutterMarker extends GutterMarker {
  elementClass = "cm-error-gutter";
}
const errorGutterMarker = new ErrorGutterMarker();

const lineDecoration = Decoration.line({ class: "cm-error-line" });
const tokenDecoration = Decoration.mark({ class: "cm-error-token" });

function buildDecorations(view: EditorView["state"], location: ErrorLocation): DecorationSet {
  if (location?.line === undefined || location.line < 1 || location.line > view.doc.lines) return Decoration.none;
  const line = view.doc.line(location.line);
  const indent = line.text.length - line.text.trimStart().length;
  let from = line.from + Math.min(Math.max(location.column ?? indent, 0), line.length);
  // A column at the end of the line (e.g. a missing closing bracket) underlines the line's content.
  if (from >= line.to) from = line.from + indent;
  const ranges = [lineDecoration.range(line.from)];
  if (from < line.to) ranges.push(tokenDecoration.range(from, line.to));
  return Decoration.set(ranges);
}

const errorField = StateField.define<{ location: ErrorLocation; decorations: DecorationSet }>({
  create: () => ({ location: null, decorations: Decoration.none }),
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setError)) return { location: effect.value, decorations: buildDecorations(tr.state, effect.value) };
    }
    return tr.docChanged ? { ...value, decorations: value.decorations.map(tr.changes) } : value;
  },
  provide: (field) => [
    EditorView.decorations.from(field, (value) => value.decorations),
    gutterLineClass.compute([field], (state) => {
      const { decorations } = state.field(field);
      const markers: { from: number }[] = [];
      decorations.between(0, state.doc.length, (from, _to, decoration) => {
        if (decoration.spec.class === "cm-error-line") markers.push({ from });
      });
      return RangeSet.of(markers.map(({ from }) => errorGutterMarker.range(from)));
    }),
  ],
});

// Colors come from Orca's --orca-* variables (and --dp-* Workbench tokens for what Orca lacks), so a theme switch
// restyles the editor without rebuilding this theme. Font values come from Orca's editor typography (--dp-code-*).
const theme = EditorView.theme({
  "&": { height: "100%", color: "var(--orca-foreground)", backgroundColor: "var(--orca-background)" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": {
    fontFamily: "var(--dp-code-font)",
    fontSize: "var(--dp-code-size)",
    fontWeight: "var(--dp-code-weight)",
    lineHeight: "var(--dp-code-line-height)",
    fontVariantLigatures: "var(--dp-code-ligatures)",
  },
  ".cm-content": { padding: "12px 0", caretColor: "var(--orca-primary)" },
  ".cm-line": { padding: "0 16px 0 0" },
  ".cm-cursor, .cm-dropCursor": { borderLeft: "2px solid var(--orca-primary)" },
  ".cm-gutters": { backgroundColor: "var(--orca-background)", border: "none", color: "var(--orca-muted-foreground, var(--orca-foreground))" },
  ".cm-lineNumbers .cm-gutterElement": {
    position: "relative",
    minWidth: "48px",
    padding: "0 16px 0 0",
    textAlign: "right",
    boxSizing: "border-box",
  },
  ".cm-activeLine": { backgroundColor: "color-mix(in srgb, var(--orca-accent) 50%, transparent)" },
  ".cm-activeLineGutter": { backgroundColor: "color-mix(in srgb, var(--orca-accent) 50%, transparent)", color: "var(--orca-foreground)" },
  ".cm-error-line, .cm-error-line.cm-activeLine": { backgroundColor: "color-mix(in srgb, var(--orca-destructive) 12%, transparent)" },
  ".cm-gutterElement.cm-error-gutter": {
    backgroundColor: "color-mix(in srgb, var(--orca-destructive) 12%, transparent)",
    color: "var(--orca-destructive)",
  },
  ".cm-gutterElement.cm-error-gutter::before": {
    content: '""',
    position: "absolute",
    left: "12px",
    top: "calc(50% - 3px)",
    width: "6px",
    height: "6px",
    borderRadius: "3px",
    backgroundColor: "var(--orca-destructive)",
  },
  ".cm-error-token": {
    textDecoration: "underline wavy var(--orca-destructive)",
    textUnderlineOffset: "4px",
    textDecorationSkipInk: "none",
  },
  // Match the base theme's selectors so this color wins over its default selection colors.
  "& > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, &.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, ::selection":
    { backgroundColor: "color-mix(in srgb, var(--orca-primary) 25%, transparent)" },
});

// The language follows the block's syntax; swapping it reconfigures the editor without remounting.
const language = new Compartment();

// The label goes on the editable .cm-content (role="textbox"), not the wrapper div.
function languageExtension(syntax: DiagramSyntax): Extension {
  return [syntax.editor, EditorView.contentAttributes.of({ "aria-label": `${syntax.label} code` })];
}

// Word wrap toggles without remounting, like the language.
const wrap = new Compartment();

const indentDecorations = new Map<number, Decoration>();
function indentDecoration(width: number): Decoration {
  let decoration = indentDecorations.get(width);
  if (!decoration) {
    decoration = Decoration.line({ attributes: { style: `padding-left: ${width}ch; text-indent: -${width}ch` } });
    indentDecorations.set(width, decoration);
  }
  return decoration;
}

/** Hanging indent: wrapped continuation lines align with the line's leading whitespace. */
const hangingIndent = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = this.build(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) this.decorations = this.build(update.view);
    }
    build(view: EditorView): DecorationSet {
      const builder = new RangeSetBuilder<Decoration>();
      const tabSize = view.state.tabSize;
      for (const { from, to } of view.visibleRanges) {
        for (let pos = from; pos <= to; ) {
          const line = view.state.doc.lineAt(pos);
          let chars = 0;
          let width = 0;
          for (const char of line.text) {
            if (char === " ") width += 1;
            else if (char === "\t") width += tabSize - (width % tabSize);
            else break;
            chars += 1;
          }
          // Whitespace-only lines have nothing to wrap.
          if (chars > 0 && chars < line.length) builder.add(line.from, line.from, indentDecoration(width));
          pos = line.to + 1;
        }
      }
      return builder.finish();
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

function wrapExtension(on: boolean): Extension {
  return on ? [EditorView.lineWrapping, hangingIndent] : [];
}

// The find/replace panel sits at the top, as in mermaid-studio; basicSetup supplies searchKeymap and
// highlightSelectionMatches. It searches the open block only.
const extensions: Extension[] = [language.of([]), wrap.of([]), theme, errorField, search({ top: true })];

type Props = {
  value: string;
  syntax: DiagramSyntax;
  /** Keeps the text selectable and searchable but not editable (CodeMirror disables replace too). */
  readOnly?: boolean;
  /** 1-based line and column to put the cursor on when the editor is created. */
  initialCursor?: { line: number; column: number };
  onChange: (value: string) => void;
  error?: ErrorLocation;
  /** Wraps long lines at the editor edge with a hanging indent. */
  wordWrap?: boolean;
  /** Reports the 1-based cursor line and column. */
  onCursor?: (line: number, column: number) => void;
};

const CodeEditor = forwardRef<CodeEditorHandle, Props>(function CodeEditor(
  { value, syntax, readOnly = false, initialCursor, onChange, error = null, wordWrap = false, onCursor },
  ref,
) {
  const cm = useRef<ReactCodeMirrorRef>(null);

  useImperativeHandle(ref, () => ({
    goTo(line, column = 0) {
      const view = cm.current?.view;
      if (!view) return;
      const target = view.state.doc.line(Math.min(Math.max(line, 1), view.state.doc.lines));
      const pos = target.from + Math.min(column, target.length);
      view.dispatch({ selection: EditorSelection.cursor(pos), scrollIntoView: true });
      view.focus();
    },
  }));

  useEffect(() => {
    cm.current?.view?.dispatch({ effects: setError.of(error) });
  }, [error]);

  useEffect(() => {
    cm.current?.view?.dispatch({ effects: language.reconfigure(languageExtension(syntax)) });
  }, [syntax]);

  useEffect(() => {
    cm.current?.view?.dispatch({ effects: wrap.reconfigure(wrapExtension(wordWrap)) });
  }, [wordWrap]);

  const onUpdate = (update: ViewUpdate) => {
    if (!onCursor || !(update.selectionSet || update.docChanged)) return;
    const head = update.state.selection.main.head;
    const line = update.state.doc.lineAt(head);
    onCursor(line.number, head - line.from + 1);
  };

  return (
    <CodeMirror
      ref={cm}
      className="code-editor"
      value={value}
      height="100%"
      // "none": colors come from the --orca-* theme above, not the package's light theme.
      theme="none"
      readOnly={readOnly}
      extensions={extensions}
      basicSetup={{
        lineNumbers: true,
        foldGutter: false,
        highlightActiveLine: true,
        highlightActiveLineGutter: true,
        indentOnInput: true,
        tabSize: 2,
        searchKeymap: true,
        highlightSelectionMatches: true,
      }}
      onChange={onChange}
      onUpdate={onUpdate}
      onCreateEditor={(view) => {
        const effects = [language.reconfigure(languageExtension(syntax)), wrap.reconfigure(wrapExtension(wordWrap)), setError.of(error)];
        if (!initialCursor) return view.dispatch({ effects });
        const target = view.state.doc.line(Math.min(Math.max(initialCursor.line, 1), view.state.doc.lines));
        const pos = target.from + Math.min(Math.max(initialCursor.column - 1, 0), target.length);
        view.dispatch({ effects, selection: EditorSelection.cursor(pos), scrollIntoView: true });
      }}
    />
  );
});

export default CodeEditor;
