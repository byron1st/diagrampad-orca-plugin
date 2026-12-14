import { Compartment, EditorSelection, RangeSet, RangeSetBuilder, StateEffect, StateField, type Extension, type Range, type Text } from "@codemirror/state";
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
import type { Diagnostic, DiagramSyntax } from "../lib/syntax";

export type CodeEditorHandle = {
  /** Moves the cursor to a 1-based line (and 0-based column) and focuses the editor. */
  goTo: (line: number, column?: number) => void;
};

const setDiagnostics = StateEffect.define<readonly Diagnostic[]>();

class ErrorGutterMarker extends GutterMarker {
  elementClass = "cm-error-gutter";
}
const errorGutterMarker = new ErrorGutterMarker();

const lineDecoration = Decoration.line({ class: "cm-error-line" });
const errorDecoration = Decoration.mark({ class: "cm-error-token" });
const warningDecoration = Decoration.mark({ class: "cm-warning-token" });

/** The text a diagnostic underlines, or null when it has no position inside the document. */
function underlineRange(doc: Text, { from, to }: Diagnostic): { start: number; end: number } | null {
  if (!from || from.line < 1 || from.line > doc.lines) return null;
  const line = doc.line(from.line);
  const indent = line.text.length - line.text.trimStart().length;
  let start = line.from + Math.min(Math.max(from.column ?? indent, 0), line.length);
  if (to && to.line >= 1 && to.line <= doc.lines) {
    const last = doc.line(to.line);
    // No end column: through the end of that line.
    const end = last.from + Math.min(Math.max(to.column ?? last.length, 0), last.length);
    if (end > start) return { start, end };
  }
  // A column at the end of the line (e.g. a missing closing bracket) underlines the line's content.
  if (start >= line.to) start = line.from + indent;
  return start < line.to ? { start, end: line.to } : null;
}

// Errors also tint their first line (and its gutter); warnings only underline.
function buildDecorations(doc: Text, diagnostics: readonly Diagnostic[]): DecorationSet {
  const ranges: Range<Decoration>[] = [];
  const tintedLines = new Set<number>();
  for (const diagnostic of diagnostics) {
    const range = underlineRange(doc, diagnostic);
    const line = diagnostic.from?.line;
    if (diagnostic.severity === "error" && line !== undefined && line >= 1 && line <= doc.lines && !tintedLines.has(line)) {
      tintedLines.add(line);
      ranges.push(lineDecoration.range(doc.line(line).from));
    }
    if (range) ranges.push((diagnostic.severity === "error" ? errorDecoration : warningDecoration).range(range.start, range.end));
  }
  return Decoration.set(ranges, true);
}

const errorField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setDiagnostics)) return buildDecorations(tr.state.doc, effect.value);
    }
    return tr.docChanged ? value.map(tr.changes) : value;
  },
  provide: (field) => [
    EditorView.decorations.from(field),
    gutterLineClass.compute([field], (state) => {
      const markers: { from: number }[] = [];
      state.field(field).between(0, state.doc.length, (from, _to, decoration) => {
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
  ".cm-warning-token": {
    textDecoration: "underline wavy var(--dp-warning)",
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

const NO_DIAGNOSTICS: readonly Diagnostic[] = [];

type Props = {
  value: string;
  syntax: DiagramSyntax;
  /** Keeps the text selectable and searchable but not editable (CodeMirror disables replace too). */
  readOnly?: boolean;
  /** 1-based line and column to put the cursor on when the editor is created. */
  initialCursor?: { line: number; column: number };
  onChange: (value: string) => void;
  /** Errors tint their line and underline their range; warnings only underline. */
  diagnostics?: readonly Diagnostic[];
  /** Wraps long lines at the editor edge with a hanging indent. */
  wordWrap?: boolean;
  /** Reports the 1-based cursor line and column. */
  onCursor?: (line: number, column: number) => void;
};

const CodeEditor = forwardRef<CodeEditorHandle, Props>(function CodeEditor(
  { value, syntax, readOnly = false, initialCursor, onChange, diagnostics = NO_DIAGNOSTICS, wordWrap = false, onCursor },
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
    cm.current?.view?.dispatch({ effects: setDiagnostics.of(diagnostics) });
  }, [diagnostics]);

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
        const effects = [language.reconfigure(languageExtension(syntax)), wrap.reconfigure(wrapExtension(wordWrap)), setDiagnostics.of(diagnostics)];
        if (!initialCursor) return view.dispatch({ effects });
        const target = view.state.doc.line(Math.min(Math.max(initialCursor.line, 1), view.state.doc.lines));
        const pos = target.from + Math.min(Math.max(initialCursor.column - 1, 0), target.length);
        view.dispatch({ effects, selection: EditorSelection.cursor(pos), scrollIntoView: true });
      }}
    />
  );
});

export default CodeEditor;
