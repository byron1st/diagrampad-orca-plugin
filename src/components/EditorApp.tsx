import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { composeBlockView, openBlockView, type BlockView } from "../doc/blockView";
import { extractBlocks, type DiagramBlock, type FileKind } from "../doc/blocks";
import { locateBlock } from "../doc/locate";
import { exportFileName } from "../lib/export";
import { LightRenderError, preparePng, renderLightSvg, savePng, saveSvg, type ExportFormat, type ExportReport } from "../lib/exportActions";
import { clampStoredRatio, type Layout, type Pane, type Settings } from "../lib/settings";
import { syntaxById } from "../lib/syntax";
import { codeFontVars, type Typography } from "../lib/typography";
import { useDiagramRender } from "../lib/useDiagramRender";
import { useDiagramScheme } from "../lib/useDiagramScheme";
import { useToasts } from "../lib/useToasts";
import type { EditorHost, HostNotice } from "../host/types";
import BlockPicker from "./BlockPicker";
import EditorPane from "./EditorPane";
import EmptyState from "./EmptyState";
import ExportBar, { type PreparedExport } from "./ExportBar";
import ExportMenu from "./ExportMenu";
import { LayoutSwitcher, PaneTabs } from "./LayoutControls";
import Preview from "./Preview";
import SplitHandle from "./SplitHandle";
import Toasts from "./Toasts";
import Toolbar from "./Toolbar";

type Props = {
  host: EditorHost;
  kind: FileKind;
  /** Read once when the editor opened; changes made in Orca's settings apply the next time a tab opens. */
  settings: Settings;
  typography: Typography | null;
};

export const CONFLICT_TEXT = "The file changed outside the editor, so part of your last edit was not applied.";

type Cursor = { line: number; column: number };

/** The open block: its file snapshot (every edit is rebuilt from it) and the editor generation. */
type OpenBlock = { view: BlockView; editorKey: number; cursor?: Cursor };

function noticeText(notice: Exclude<HostNotice, { kind: "conflict" }>): string {
  return notice.kind === "blocked"
    ? `Orca refused the edit (${notice.code}), so the editor is now read-only.`
    : `Orca could not apply the edit (${notice.code}).`;
}

export default function EditorApp({ host, kind, settings: initialSettings, typography: initialTypography }: Props) {
  const [blocks, setBlocks] = useState<DiagramBlock[]>(() => extractBlocks(kind, host.initial));
  const [open, setOpen] = useState<OpenBlock | null>(() => {
    const first = blocks[0];
    return first ? { view: openBlockView(kind, host.initial, first), editorKey: 0 } : null;
  });
  const [code, setCode] = useState(() => open?.view.block.content ?? "");
  const [readOnly, setReadOnly] = useState(host.readOnly);
  const [settings, setSettings] = useState(initialSettings);
  const [typography, setTypography] = useState(initialTypography);
  const [fitKey, setFitKey] = useState(0);
  const [exportOpen, setExportOpen] = useState(false);
  const [prepared, setPrepared] = useState<PreparedExport | null>(null);
  const { toasts, show, dismiss } = useToasts();
  const splitRef = useRef<HTMLElement>(null);
  const exportRun = useRef(0);

  // The latest file text and editor state, for host callbacks that outlive a render.
  const fileText = useRef(host.initial);
  const live = useRef<{ open: OpenBlock | null; code: string; cursor: Cursor }>({ open, code, cursor: { line: 1, column: 1 } });
  useLayoutEffect(() => {
    live.current.open = open;
    live.current.code = code;
  }, [open, code]);

  const block = open?.view.block ?? null;
  const syntax = block ? syntaxById(block.syntaxId) : null;
  const scheme = useDiagramScheme();
  const render = useDiagramRender(code, syntax ?? syntaxById("mermaid"), scheme, open?.view.block.index);
  const hasError = render.diagnostics.some((d) => d.severity === "error");
  const svg = block ? render.svg : null;

  const report: ExportReport = {
    success: (text) => show({ kind: "success", text }),
    error: (text, cause) => {
      console.error(`[diagrampad] ${text}`, cause);
      show({ kind: "error", text });
    },
  };

  const cancelExport = () => {
    exportRun.current++;
    setPrepared(null);
  };

  /** Opens block `index` of `text` in a fresh editor; the preview fits it. */
  const openAt = (text: string, list: DiagramBlock[], index: number) => {
    const target = list[index];
    if (!target) {
      setOpen(null);
      setCode("");
      return;
    }
    setOpen((prev) => ({ view: openBlockView(kind, text, target), editorKey: (prev?.editorKey ?? 0) + 1 }));
    setCode(target.content);
    setFitKey((k) => k + 1);
    cancelExport();
  };

  // A theme switch is a reset: it drops a prepared export (the user prepares it again).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cancelExport();
  }, [scheme]);

  useEffect(() => {
    const offReplace = host.onReplace((text) => {
      fileText.current = text;
      const list = extractBlocks(kind, text);
      setBlocks(list);
      const { open: current, code: currentCode, cursor } = live.current;
      if (!current) {
        // A block appeared in a file that had none: open the first one.
        openAt(text, list, 0);
        return;
      }
      const target = locateBlock(list, current.view.block.index, currentCode);
      if (!target) {
        openAt(text, list, -1);
        return;
      }
      const changed = target.content !== currentCode;
      // Another block took its place: open it fresh. Same text at a new index (a block was added
      // or removed above it) is still the same block.
      if (target.index !== current.view.block.index && changed) {
        openAt(text, list, target.index);
        return;
      }
      // Same block: rebase the snapshot; a changed text restarts the editor at the same cursor.
      setOpen({ view: openBlockView(kind, text, target), editorKey: current.editorKey + (changed ? 1 : 0), cursor: changed ? cursor : current.cursor });
      if (changed) {
        setCode(target.content);
        cancelExport();
      }
    });
    const offNotice = host.onNotice((notice) => {
      if (notice.kind === "conflict") {
        show({ kind: "info", text: CONFLICT_TEXT });
        return;
      }
      if (notice.kind === "blocked") setReadOnly(true);
      show({ kind: "error", text: noticeText(notice) });
    });
    const offTypography = host.onTypography(setTypography);
    return () => {
      offReplace();
      offNotice();
      offTypography();
    };
    // Subscribes once per host; the callbacks read the latest state through `live`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host, kind]);

  const onChange = (next: string) => {
    setCode(next);
    if (!open || readOnly) return;
    const text = composeBlockView(open.view, next);
    fileText.current = text;
    // Later blocks may have moved: keep the picker's line numbers current.
    if (kind === "markdown" || kind === "plantuml") setBlocks(extractBlocks(kind, text));
    host.change(text);
  };

  const selectBlock = (index: number) => {
    // Re-read the blocks from the latest text: local edits may have moved later blocks.
    const list = extractBlocks(kind, fileText.current);
    setBlocks(list);
    openAt(fileText.current, list, index);
  };

  const persist = (key: keyof Settings, value: string | number | boolean) => {
    host.writeSetting(key, value).catch((cause: unknown) => {
      console.error(`[diagrampad] Failed to save the ${key} setting`, cause);
      show({ kind: "error", text: "Couldn't save the setting." });
    });
  };
  const update = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
    persist(key, value);
  };

  const fileName = (ext: "svg" | "png") => exportFileName(syntax?.typeName(code) ?? null, (block?.index ?? 0) + 1, blocks.length, ext);

  /**
   * Exports are always light. A light render is saved as it is; a dark one is drawn light again first, which is async, so
   * the save moves to the bar's Save click. A new request cancels the one in progress: its result is ignored.
   */
  const prepare = (format: ExportFormat) => {
    const source = render.source;
    if (!svg || !syntax || source === null) return;
    const run = ++exportRun.current;
    const name = fileName(format);
    setPrepared({ status: "preparing", format });
    const light = render.scheme === "light" ? Promise.resolve(svg) : renderLightSvg(syntax, source);
    light
      .then((lightSvg): Promise<PreparedExport> =>
        format === "svg"
          ? Promise.resolve({ status: "ready", format: "svg", name, source, svg: lightSvg })
          : preparePng(lightSvg).then((png) => ({ status: "ready", format: "png", name, source, ...png })),
      )
      .then(
        (ready) => {
          if (run === exportRun.current) setPrepared(ready);
        },
        (cause: unknown) => {
          if (run !== exportRun.current) return;
          setPrepared(null);
          const label = format.toUpperCase();
          report.error(cause instanceof LightRenderError ? `Couldn't draw the ${label} in the light theme. ${cause.message}` : `Failed to export ${label}.`, cause);
        },
      );
  };

  const onSaveSvg = () => {
    if (!svg) return;
    if (render.scheme === "light") void saveSvg(svg, fileName("svg"), host.saveAs, report);
    else prepare("svg");
  };

  const onSavePrepared = () => {
    if (prepared?.status !== "ready") return;
    const run = exportRun.current;
    const saving = prepared.format === "svg" ? saveSvg(prepared.svg, prepared.name, host.saveAs, report) : savePng(prepared, prepared.name, host.saveAs, report);
    void saving.then((status) => {
      // Cancelled keeps the bar so the person can save again.
      if (status === "saved" && run === exportRun.current) setPrepared(null);
    });
  };

  const { layout, singlePane, wordWrap } = settings;
  const single = layout === "single";
  const ratioKey = layout === "rows" ? "rowsRatio" : "columnsRatio";
  const ratio = settings[ratioKey];
  const paneTabs = single ? (
    <PaneTabs pane={singlePane} onSelect={(pane: Pane) => update("singlePane", pane)} sourceError={hasError} />
  ) : undefined;

  return (
    <div className="app" style={codeFontVars(typography)}>
      <Toolbar
        picker={block && <BlockPicker blocks={blocks} current={block.index} currentContent={code} onSelect={selectBlock} />}
        syntaxLabel={syntax?.label ?? null}
        chip={syntax?.chipText(code) ?? null}
        readOnly={readOnly}
        exportBar={
          prepared && <ExportBar prepared={prepared} stale={prepared.status === "ready" && prepared.source !== render.source} onSave={onSavePrepared} onCancel={cancelExport} />
        }
        layout={<LayoutSwitcher layout={layout} onChange={(next: Layout) => update("layout", next)} />}
        exportMenu={
          <ExportMenu
            open={exportOpen}
            onOpenChange={setExportOpen}
            svg={svg}
            onSaveSvg={onSaveSvg}
            onPreparePng={() => prepare("png")}
          />
        }
      />
      {open && syntax ? (
        <main className={`workspace workspace-${layout}`} ref={splitRef}>
          <EditorPane
            code={code}
            syntax={syntax}
            readOnly={readOnly}
            editorKey={open.editorKey}
            initialCursor={open.cursor}
            onCursor={(line, column) => {
              live.current.cursor = { line, column };
            }}
            onChange={onChange}
            status={render.status}
            ms={render.ms}
            diagnostics={render.diagnostics}
            wordWrap={wordWrap}
            onToggleWordWrap={() => update("wordWrap", !wordWrap)}
            style={{ flexGrow: single ? 1 : ratio }}
            title={paneTabs}
            hidden={single && singlePane !== "source"}
          />
          <Preview
            svg={svg}
            scheme={render.scheme ?? "light"}
            hasError={hasError}
            loading={render.status === "rendering"}
            fitKey={fitKey}
            style={{ flexGrow: single ? 1 : 1 - ratio }}
            layout={layout}
            title={paneTabs}
            hidden={single && singlePane !== "preview"}
            before={
              !single && (
                <SplitHandle
                  key={layout}
                  orientation={layout === "rows" ? "horizontal" : "vertical"}
                  ratio={ratio}
                  onChange={(next) => setSettings((prev) => ({ ...prev, [ratioKey]: clampStoredRatio(next) }))}
                  onCommit={(next) => persist(ratioKey, clampStoredRatio(next))}
                  containerRef={splitRef}
                />
              )
            }
          />
        </main>
      ) : (
        <EmptyState kind={kind} />
      )}
      <Toasts toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}
