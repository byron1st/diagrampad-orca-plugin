# DiagramPad for Orca

DiagramPad의 Mermaid·PlantUML·C&C 편집 경험(코드 에디터 + 실시간 preview, 렌더 오류 표시, SVG/PNG 내보내기)을 Orca의 custom editor 플러그인으로 옮긴 것이다. 다이어그램의 원본은 Orca가 연 파일이며, 저장과 dirty 상태는 Orca에 맡긴다. 외부 변경(에이전트, git)과의 충돌은 Orca 기본 동작(머지 없음)을 따른다. `.md` 파일 안의 다이어그램 펜스는 블록 단위로 뽑아서 편집한다(mermaid-studio-orca 방식). C&C(Component-and-Connector) 뷰는 텍스트 DSL(`docs/DSL.md`)로 쓰고 `.cnc` 파일이나 md의 `cnc` 펜스로 연다. 캔버스 편집과 수동 레이아웃은 범위 밖이고, 새 문법은 문법 어댑터 하나로 추가할 수 있어야 한다.

## Tech Stack

- Language: TypeScript (strict), Node.js 26, pnpm 12.30.1 (`packageManager`로 고정)
- Framework: React 19 + Vite 8 (multi-entry 빌드, 결과물 `editor/`를 커밋)
- Editor: CodeMirror 6 (`@uiw/react-codemirror`)
- Diagram rendering: `mermaid` `13.0.0`과 `@mermaid-js/plugin-hand-drawn`, `@mermaid-js/plugin-math` `13.0.0`(정확히 고정, 손그림 roughjs와 수식 MathJax는 lazy-load), `@plantuml/core` `1.2026.10`(정확히 고정, TeaVM 빌드, lazy-load), `elkjs` `0.12.2`(정확히 고정, C&C 레이아웃, lazy-load)
- Zoom/pan: `react-zoom-pan-pinch` `4.2.0`
- Plugin platform: Orca plugin manifest format 2, `pluginApi: 1`, `execution: "sandboxed-ui"`, `engines.orca`는 사용하는 manifest 필드·host API의 "Since" 중 최댓값으로 맞춘다(`>=1.4.248`, `frame: "isolated"` 기준. host API 1.6의 `editor.readTypography`는 `host.has()`로 확인하고, 없으면 기본 코드 글꼴로 대체한다)
- License: MIT (레포 루트 `LICENSE`, manifest `license: "MIT"`). 지금은 private이고, 적당한 시점에 public으로 바꾼다.
- Database: 없음 (파일이 원본, 설정은 Orca plugin settings)
- Testing: Vitest + Testing Library(단위/컴포넌트, Orca 쪽은 `orca/testing`의 `mockEditorHost`), Playwright(Chromium, dev host 대상 E2E)
- Mocking: Vitest `vi`, `mockEditorHost`
- CI: 없음 (개인 도구, 로컬에서 검증)

## Architecture

### Context

```
 ┌──────┐  편집, 줌/팬, 내보내기   ┌──────────────────────────────────────────┐
 │ 사용자 │ ─────────────────────▶ │ Orca desktop app                         │
 └──────┘                        │  ├─ 파일 버퍼·저장·dirty·외부 변경 배너     │
                                 │  ├─ 테마(light/dark), --orca-* 변수 주입   │
 ┌──────────────┐  파일 쓰기       │  ├─ 저장 다이얼로그(files.saveAs)          │
 │ 에이전트 / git │ ──────────────▶ │  └─ isolated frame                        │
 └──────────────┘                 │      └─ DiagramPad custom editor (이 플러그인)│
 (.mmd/.puml/.cnc/.md)           └──────────────────────────────────────────┘
```

- 외부 네트워크 호출은 없다. 프레임은 세션 단위로 네트워크가 막혀 있고, 플러그인도 시도하지 않는다.
- 다른 앱과의 연결은 Orca 저장 다이얼로그로 만든 SVG/PNG 파일뿐이다. 클립보드는 쓰지 않는다.
- 에이전트는 Orca와 무관하게 파일을 직접 고친다. 플러그인은 document session의 `onReplace`로 그 변경을 받는다. 충돌은 Orca 기본 동작을 따른다(FR-3).

### Runtime

- 배포 단위: Git 레포 하나 = 플러그인 하나. 레포 루트에 `orca-plugin.json`이 있고, 설치는 `orca plugin install byron1st/diagrampad-orca-plugin`, 개발은 `orca plugin dev load <repo>`로 한다. 설치 시 빌드 단계가 없으므로 `editor/` 빌드 결과물을 커밋한다.
- 실행 위치: Orca 데스크톱 앱의 isolated frame(`frame: "isolated"`). 브라우저 클라이언트나 isolated frame을 끈 데스크톱에서는 Orca가 Source로 연다. 프레임은 opaque origin, CSP `default-src 'self'`, 네트워크 차단, `navigator.clipboard` 거부, 다운로드 취소 환경이다. 워커(`worker-src 'self' blob:`)와 `wasm-unsafe-eval`은 허용된다.
- Custom editor 4개(manifest `contributes.customEditors`):

  | id | 확장자 | priority | entry | 문법 결정 |
  |---|---|---|---|---|
  | `mermaid` | `.mmd`, `.mermaid` | `default` | `editor/mermaid.html` | 확장자로 Mermaid 고정 |
  | `plantuml` | `.puml`, `.plantuml`, `.pu`, `.iuml`, `.wsd` | `default` | `editor/plantuml.html` | 확장자로 PlantUML 고정 |
  | `cnc` | `.cnc` | `default` | `editor/cnc.html` | 확장자로 C&C 고정 |
  | `markdown` | `.md` | `option` | `editor/markdown.html` | 블록의 펜스 info string |

  모두 `contentKind: "text"`, `frame: "isolated"`. `newFiles`는 등록하지 않는다. 플러그인 식별자는 `id: "diagrampad"`, `name: "DiagramPad"`(설치 키 `byron1st.diagrampad`)이고, 아이콘은 DiagramPad 전용 정사각 PNG(`icon.png`, 192×192)다. 원본은 `icon.svg`이고 `rsvg-convert -w 192 -h 192 icon.svg -o icon.png`로 다시 만든다. Orca 규격(PNG/WEBP, 128px 이상, 256KB 이하)을 따른다. mermaid-studio와 같은 확장자를 함께 `default`로 잡으면 먼저 설치한 쪽이 이기므로, mermaid-studio는 쓰지 않는 것을 전제로 한다.
- 문서 동기화: `window.orca.document.session<string>({ debounceMs: 250 })` 하나로 파일 전체 텍스트를 다룬다. `merge`는 넘기지 않는다(Orca 기본 동작, FR-3). `orca.on('editor.flush')`에서 `session.flush()`를 부른다. 저장 시점(수동 저장, autosave)은 Orca 설정을 따른다. 플러그인은 저장 버튼, 저장 단축키, unsaved 표시를 두지 않는다.
- undo: Orca는 custom editor의 undo 기록을 갖지 않는다. `⌘Z`는 프레임으로 오고 CodeMirror가 처리한다. undo 기록은 현재 블록 단위이며, 블록을 바꾸거나 외부 변경을 받아들이면 초기화된다.
- 렌더링: 프레임의 메인 스레드에서 한다. 입력 후 200ms debounce, 단조 증가 render id로 늦게 도착한 결과를 버린다(`useDiagramRender`). PlantUML 엔진(엔진, Viz.js, `themes.js`, `openiconic.js`)은 처음 PlantUML 블록을 렌더할 때, ELK(`elkjs`)는 처음 C&C 블록을 렌더할 때 동적 `import()`로 불러온다. 둘 다 메인 스레드에서 돌고, 파일은 플러그인 origin(`'self'`)에서 서빙된다. C&C의 글자 폭은 canvas 2D로 재서 레이아웃에 넘긴다.
- 테마: Orca가 프레임에 주입하는 `--orca-*` 변수와 `<html>`의 `light`/`dark` 클래스를 그대로 쓴다. 테마가 바뀌어도 프레임은 다시 로드되지 않고 변수가 그 자리에서 갱신되므로, CSS가 변수를 참조하기만 하면 자동으로 전환된다. CodeMirror처럼 JS로 색을 정하는 부분만 `orca.on('theme')`를 구독한다. 다이어그램은 `<html>` 클래스의 `dark` 여부를 `MutationObserver`로 읽어(`useDiagramScheme`) 그 scheme의 팔레트로 다시 그린다(FR-4, FR-8). 내보내기는 항상 라이트다(FR-5).
- 설정: `contributes.settings`에 선언하고 `settings:own` capability로 읽고 쓴다. Orca 설정 화면에서도 바꿀 수 있다. 플러그인이 요청하는 capability는 이것 하나다.
- 저장소 상태: 프레임 storage(`localStorage` 등)는 쓰지 않는다.

### Code / Module

```
orca-plugin.json            # manifest (custom editors, settings, capabilities)
editor/                     # 빌드 결과물 (커밋). mermaid.html, plantuml.html, markdown.html, cnc.html, assets/
docs/
  SPEC.md                   # 이 문서
  VENDORED.md               # 다른 레포에서 복사한 파일의 출처·원본 커밋·의도된 차이
scripts/
  check-plugin-size.mjs     # Orca 설치 한도 검사 (mermaid-studio에서 복사)
src/
  entries/
    mermaid.tsx             # FileKind = "mermaid"로 EditorApp 시작
    plantuml.tsx            # FileKind = "plantuml"
    markdown.tsx            # FileKind = "markdown"
    cnc.tsx                 # FileKind = "cnc"
  host/                     # Orca API를 만지는 유일한 계층
    types.ts                # EditorHost 인터페이스 (initial, readOnly, change, flush, onReplace, saveAs, settings, typography, colorScheme)
    orcaHost.ts             # document.session(merge 없음)·editor.flush, settings, files.saveAs, editor.readTypography, theme 이벤트 래핑
    devHost.ts              # in-memory 구현 (vite dev server, Playwright E2E용, 외부 변경 시뮬레이션 포함)
  doc/                      # 파일 텍스트 ↔ 다이어그램 블록
    blocks.ts               # FileKind별 블록 추출 진입점: DiagramBlock { index, start, end, content, prefix, hash, syntaxId, startLine }
    fence.ts                # md 펜스 탐색·치환 (mermaid-studio, info string을 SYNTAXES의 fence 목록으로 일반화)
    pumlBlocks.ts           # .puml의 @start…/@end… 블록 분리·치환 (신규)
    blockView.ts            # 블록을 연 시점의 파일 스냅샷으로 편집 결과를 다시 조립 (mermaid-studio)
    locate.ts               # 외부 변경 후 현재 블록 다시 찾기 (index+hash → hash → index → 마지막)
  lib/                      # 렌더러와 문법
    syntax.ts               # DiagramSyntax 인터페이스와 SYNTAXES 레지스트리, syntaxById
    mermaidSyntax.ts, render.ts, diagramTheme.ts, diagramType.ts, mermaidHighlight.ts
    plantumlSyntax.ts, plantumlEngine.ts, plantumlRender.ts, plantumlType.ts, plantumlHighlight.ts
    cncSyntax.ts, cncHighlight.ts
    cnc/                    # C&C DSL: 렉서·파서·모델 빌드(parse.ts), ELK 레이아웃과 SVG 렌더(render/renderCnc.ts)
    sanitizeSvg.ts, diagramFont.ts, useDiagramRender.ts, useDiagramScheme.ts, useToasts.ts
    export.ts               # SVG→PNG(canvas), 기본 파일명 (클립보드·다운로드·글꼴 임베드 코드 제거)
    exportActions.ts        # 내보내기 동작 → host.saveAs
    settings.ts             # 설정 키·기본값·검증
  components/
    EditorApp.tsx           # 최상위: host 연결, 블록 상태, 레이아웃, 빈 상태
    Toolbar.tsx             # 블록 선택기 | 문법·유형 chip | 레이아웃 컨트롤 | Export 메뉴
    BlockPicker.tsx         # 블록 드롭다운 (2개 이상일 때만)
    EmptyState.tsx          # 블록 없음 / 읽기 전용 안내
    ExportBar.tsx           # 준비가 필요한 내보내기(PNG, 다크일 때 SVG)의 "준비됨 — 저장" 버튼
    EditorPane.tsx, CodeEditor.tsx, Preview.tsx, SplitHandle.tsx, LayoutControls.tsx,
    ExportMenu.tsx, Toasts.tsx, Menu.tsx, Popover.tsx, Controls.tsx, Icons.tsx
  styles/
    theme.css               # 크롬 색·글꼴: --orca-* 변수 매핑 (light/dark 공통)
    workbench.css           # Orca가 주지 않는 값만: 간격, 컨트롤 크기, 문법 하이라이트 색(다이어그램 paper는 팔레트 값)
```

의존 방향: `components → lib, doc, host(types만)`, `doc → lib/syntax`, `lib`은 `host`를 모른다. Orca API(`window.orca`)를 직접 부르는 곳은 `host/orcaHost.ts`뿐이다.

새 문법(C&C가 이렇게 들어왔다)은 `lib/`에 `DiagramSyntax` 어댑터 하나를 추가하고, `SYNTAXES`에 등록하고, 필요하면 manifest에 확장자 editor 하나와 `src/entries/` 진입점 하나를 추가하는 것으로 끝나야 한다.

## Conventions

- TypeScript `strict`, `any` 금지(테스트 포함). 모르는 값은 `unknown`으로 받아 좁힌다.
- Error handling: 예외를 삼키지 않는다. 렌더 실패는 에디터 오류 배너로, 내보내기·설정·세션 실패는 토스트로 보여주고, 원인은 `console.error`로 남긴다(Orca가 `[frame] file:line message`로 `orca plugin logs`에 모은다). Orca host 호출의 에러 코드(`not_permitted`, `invalid_params`, `action_failed` 등)는 그대로 로그에 남기고, 모르는 코드는 `action_failed`로 취급한다.
- Logging: `console.error`만 쓴다. 로깅 라이브러리는 없다.
- API error response: 해당 없음.
- Auth: 해당 없음. capability는 `settings:own` 하나만 요청한다. 늘릴 때는 SPEC부터 바꾼다.
- Orca API 경계: `window.orca`는 `src/host/orcaHost.ts`에서만 쓴다. 컴포넌트와 `lib`은 `EditorHost` 인터페이스만 본다.
- 금지 API: `navigator.clipboard`, `document.execCommand('copy')`, `<a download>`, `window.open`, 원격 URL `fetch`, `localStorage`/`sessionStorage`/IndexedDB.
- `host.saveAs`(Orca `files.saveAs`)는 클릭 핸들러에서 시작한 흐름 안에서만 호출한다.
- 문법 경계: 컴포넌트와 export 코드는 `DiagramSyntax`를 거쳐서만 렌더·하이라이트·유형 정보를 얻는다. 특정 문법 모듈을 직접 import하지 않는다.
- Mermaid: `diagramTheme.ts`의 `diagramPadConfig`로 초기화하고 `output.cssVariables: false`(색을 SVG에 직접 담는다)와 `sequence.mirrorActors: true`만 덮어쓴다. 손그림(`look: handDrawn`)과 수식(`$$…$$`)은 공식 플러그인을 첫 렌더 때 `registerPlugins`로 등록해 지원한다. `securityLevel: 'strict'`, `suppressErrorRendering: true` 유지, `themeCSS`와 전역 `layout` 금지, Mermaid SVG를 겨냥한 CSS 금지. `diagramPadConfig(scheme)`가 팔레트(`PALETTES`)에서 모든 색을 명시해, Mermaid가 라이트 paper를 전제로 색을 파생하지 못하게 한다. 블록이 자기 `theme`/`themeVariables`를 정하면(front matter, `%%{init}%%`) 다크에서도 라이트로 그리고 결과에 `scheme: "light"`를 담는다.
- PlantUML: `renderPlantuml`로만 렌더한다. `@start…` 줄 바로 뒤에 `themeStyle(fontName, palette)`가 만든 줄을 넣되(스타일 블록 `uml`, `mindmap`, `wbs`, `gantt`, `json`, `yaml`만), 파일에 쓰이는 소스는 절대 바꾸지 않는다. raw 본문과 `!theme` 블록은 다크에서도 라이트로 그린다. 모든 SVG는 `sanitizeSvg`를 통과시킨다. 엔진은 `plantumlEngine.ts`의 동적 `import()` 뒤에 두고, stdlib loader는 `themes.js`, `openiconic.js` 외에는 거절한다.
- 색과 글꼴: Orca가 주는 값(`--orca-background`, `--orca-foreground`, `--orca-card`, `--orca-popover`, `--orca-primary`, `--orca-secondary`, `--orca-muted`, `--orca-accent`, `--orca-destructive`, `--orca-border`, `--orca-input`, `--orca-ring`, `--orca-radius`, `--orca-font-sans`, `--orca-font-mono`)은 반드시 그 변수를 쓴다. Workbench 토큰은 Orca가 주지 않는 값(간격, 컨트롤 높이, 문법 하이라이트 색)에만 쓴다. 다이어그램 색과 paper는 scheme별 팔레트(`diagramTheme.ts`의 `PALETTES`, Workbench `dg-*` 값)에서 온다. 그 밖에는 색을 하드코딩하지 않는다.
- 단축키: 플러그인 고유 단축키를 두지 않는다. CodeMirror 기본 키(편집, undo, 검색 `searchKeymap`)만 동작한다.
- 복사한 코드(vendored): `docs/VENDORED.md`에 파일마다 원본 레포·경로·커밋·의도된 차이를 적는다. 복사한 파일을 고칠 때는 같은 변경에서 그 파일의 "의도된 차이"를 갱신한다. mermaid-studio에서 온 파일은 MIT 고지를 `THIRD_PARTY_NOTICES.md`에 유지한다.
- 파일 naming: 컴포넌트는 `PascalCase.tsx`, 그 외는 `camelCase.ts`. 테스트는 원본 옆의 `*.test.ts(x)`, E2E는 `e2e/`.
- 빌드 결과물: 소스를 바꾸면 `pnpm build`로 `editor/`와 `THIRD_PARTY_NOTICES.md`를 다시 만들어 같은 커밋에 넣는다.

## Functional Requirements

### FR-1: 파일 종류별 열기와 블록 추출

파일을 열면 파일 종류에 맞게 다이어그램 블록을 뽑아서, 첫 블록을 에디터와 preview로 연다.

- Input: Orca가 넘긴 파일 텍스트, 그 파일이 열린 editor id(`mermaid` / `plantuml` / `cnc` / `markdown`)
- Output: `DiagramBlock[]`과 현재 블록
- Business rules:
  - `.mmd`/`.mermaid`: 파일 전체가 블록 하나이고 문법은 Mermaid다. 내용으로 문법을 추측하지 않는다(빈 파일도 Mermaid 에디터로 연다).
  - `.cnc`: 파일 전체가 블록 하나이고 문법은 C&C다(빈 파일도 C&C 에디터로 연다, 빈 상태 화면 없음). 편집은 파일의 줄바꿈(LF/CRLF)을 유지하고, 블록 계산은 `.mmd`와 같은 경로를 쓴다.
  - `.puml` 계열: `@start<kind>` 줄부터 짝이 맞는 `@end<kind>` 줄까지를 블록 하나로 본다. 블록 밖의 텍스트(주석, 빈 줄)는 보존하고 편집 대상에서 뺀다. `@start…` 줄이 하나도 없으면 FR-6의 빈 상태를 보인다. 닫히지 않은 마지막 블록은 파일 끝까지를 블록으로 본다.
  - `.md`: CommonMark 펜스(백틱·틸드, 인용문·리스트 prefix, CRLF)에서 info string의 첫 단어가 `mermaid`, `plantuml`, `puml`, `cnc`인 것만 블록이다. 대소문자는 무시한다. 펜스 밖에 쓴 `@startuml … @enduml`은 인식하지 않는다. 닫히지 않은 펜스는 무시한다.
  - md 블록의 문법은 info string으로 정한다(`mermaid` → Mermaid, `plantuml`/`puml` → PlantUML, `cnc` → C&C).
  - 블록마다 `hash`(내용 SHA-256)와 `startLine`(파일 기준 1-based)을 계산한다.
  - 처음 열 때는 첫 번째 블록을 연다. 마지막으로 보던 블록을 파일별로 기억하지 않는다(파일 경로를 알 수 없음).
- Edge cases:
  - 블록 안에서 펜스 줄이나 `@end…` 줄을 타이핑해도 주변 텍스트가 깨지면 안 된다. 블록을 연 시점의 파일 스냅샷(`blockView`)에서 다시 조립하는 방식으로 막는다.
  - 1MB 이상 파일도 열 수 있어야 하며, 블록 추출과 치환은 몇십 ms 안에 끝나야 한다.

### FR-2: 블록 선택기

한 파일에 블록이 2개 이상이면 툴바의 드롭다운으로 편집할 블록을 고른다.

- Input: 드롭다운 선택
- Output: 에디터와 preview가 선택한 블록으로 바뀜
- Business rules:
  - 블록이 1개면 선택기를 숨긴다.
  - 항목 표시: `{순번} / {전체} · {유형 이름} · L{startLine}` (예: `2 / 5 · sequence · L42`). 유형 이름은 해당 문법의 `typeName`이고, 모르면 문법 이름(`Mermaid`, `PlantUML`, `C&C`)을 쓴다. C&C의 유형 이름은 항상 `cnc`다.
  - 블록을 바꾸면 preview는 "맞춤" 상태로 시작한다(FR-4).
  - 블록 추가·삭제·순서 변경 기능은 없다(Source나 에이전트로 한다).
- Edge cases:
  - 선택기를 연 상태에서 외부 변경으로 블록 수가 바뀌면 목록을 새로 만들고, 현재 블록은 FR-3의 규칙으로 다시 찾는다.

### FR-3: 편집과 외부 변경 반영

에디터에서 고친 블록 내용을 파일에 반영하고, 파일이 밖에서 바뀌면 화면에 반영한다. 충돌은 Orca document session의 기본 동작(`merge` 없음)을 따르고, 플러그인이 내용을 합치지 않는다.

- Input: CodeMirror 편집, document session의 `onReplace(value)`
- Output: `session.change(파일 전체 텍스트)`, 갱신된 에디터·preview
- Business rules:
  - 편집할 때마다 현재 블록의 `blockView`로 파일 전체를 다시 조립해서 `session.change`에 넘긴다(세션의 250ms debounce, 전송 중 편집 하나). md 펜스의 prefix와 줄바꿈(LF/CRLF)은 원본을 유지한다.
  - 외부 변경(에이전트, git, Source 탭 편집)이 `onReplace`로 오면 블록을 다시 추출하고, 현재 블록을 `index+hash` 일치 → `hash` 일치 → 같은 `index` → 마지막 블록 순서로 다시 찾는다. 커서 위치는 가능하면 유지한다.
  - 충돌 처리는 Orca 기본 동작이다.
    - 보내는 중이거나 debounce 중인 편집이 외부 변경과 충돌하면 외부 문서가 이긴다. Orca가 내 초안을 버리고 `onReplace`로 외부 값을 준다. 이때 "파일이 밖에서 바뀌어서 마지막 편집 일부가 반영되지 않았어" 토스트를 띄운다. 판별은 두 경로다: `flush()`가 `conflict`로 거부되거나, 확인되지 않은 편집이 있는 동안 `onReplace`가 온다(세션 자신의 debounce 전송이 `conflict`를 삼키는 경우). 토스트는 편집 하나에 한 번만 띄운다.
    - 탭에 저장 안 된 변경이 있을 때 디스크 파일이 바뀌면 Orca가 탭의 Reload / Overwrite 배너로 사용자에게 묻는다. 플러그인은 관여하지 않고 결과를 `onReplace`로 받는다.
  - `session.readOnly`이면(에이전트 transcript 등) 에디터를 읽기 전용으로 두고 툴바에 "Read-only" 표시를 한다. preview와 내보내기는 그대로 동작한다.
  - 저장과 dirty 표시는 Orca가 한다. 플러그인은 Save 버튼, 저장 단축키, unsaved 표시, `beforeunload`를 두지 않는다.
- Edge cases:
  - 외부 변경 후 블록이 0개가 되면 FR-6의 빈 상태로 바꾼다.
  - 세션 생성과 첫 `onReplace` 구독 사이의 외부 쓰기를 놓치지 않는다(mermaid-studio `createHost`의 startup 체크).
  - `session.flush()`가 `too_large` / `not_permitted`로 거부되면 토스트로 알리고 에디터를 읽기 전용으로 바꾼다.

### FR-4: 실시간 preview, 오류 표시, 줌/팬

에디터 내용을 실시간으로 렌더하고, preview를 마우스로 확대·이동한다.

- Input: 현재 블록 소스, 마우스 휠/핀치, 드래그, 툴바의 −/+/%/Fit
- Output: 그 scheme의 paper 위의 SVG, 오류 배너
- Business rules:
  - 렌더 규칙은 DiagramPad FR-1을 따른다. 200ms debounce, 문법 오류 시 마지막 성공 렌더를 흐리게(opacity .4, grayscale) 유지하고 "Showing last valid render" pill을 표시한다. 오류 줄 정보가 있으면 해당 줄 배경, gutter 점, wavy underline, "Go to line"을 보인다. 오류 줄 번호는 블록 기준이다(에디터가 블록만 보여주므로).
  - 진단은 목록이다. 한 번의 렌더가 오류와 경고를 여러 개 돌려줄 수 있고(`RenderOutcome.diagnostics`), 에디터는 그 전부를 표시한다(오류는 줄 배경·gutter·밑줄, 경고는 밑줄만). 오류 배너는 첫 오류의 메시지와 코드(C&C는 `E_*`)를 보이고 오류가 더 있으면 "+N more"를 붙인다. 상태줄은 `N errors`/`N warnings`를 보이며, 렌더가 성공해도 경고가 있으면 "Rendered in N ms"와 함께 `N warnings`를 보인다. 경고 메시지는 그 수의 `title`로 보인다.
  - C&C 렌더 규칙: 오류가 하나라도 있으면 모델을 만들지 않고 마지막 성공 렌더를 흐리게 남긴다. 경고만 있으면 정상 렌더와 함께 경고 수를 보인다. 진단 메시지는 영어이고 코드(`E_*`/`W_*`)는 `docs/DSL.md` 8장을 따른다. `desc`, `caption`, prop 값은 SVG `<title>` 툴팁으로만 보인다(인스펙터와 범례는 없다). 표기법은 current(박스, pill, 경계 밖의 ■ 포트와 ○ 롤) 하나다.
  - PlantUML 렌더 규칙(한 번에 하나, 최신 소스만, 20초 timeout, stdlib·include·emoji 미지원 안내)은 DiagramPad와 같다.
  - 다이어그램은 프레임 테마(`<html>`의 `dark` 클래스, 없으면 라이트)에 맞는 DiagramPad 팔레트로 그리고, 그린 scheme의 paper(라이트 #FFFFFF, 다크 #18181B) 카드 위에 놓는다. 별도 설정은 없다. paper 바깥의 preview 배경과 테두리는 Orca 변수를 따른다.
  - Mermaid flowchart, classDiagram, stateDiagram에는 `classDef` 없이 쓸 수 있는 내장 클래스 다섯 개(`accent`, `success`, `warning`, `danger`, `muted`; `:::name` 또는 `class X name`)가 있다. 소스가 이 이름을 단어로 쓰면 그린 scheme의 팔레트 톤(fill/stroke/text, `muted`는 `stroke-dasharray:4 3` 점선)으로 `classDef`를 렌더 입력 끝에만 붙인다. 파일 소스는 바뀌지 않고 오류 줄 번호도 그대로다(`parse()`는 원본으로 먼저 돈다). 작성자가 같은 이름의 `classDef`를 두면 그 이름은 붙이지 않는다. 붙인 렌더가 실패하면 `console.error`를 남기고 붙이지 않고 다시 그린다. 다른 Mermaid 유형, PlantUML, C&C에는 적용하지 않는다.
  - 테마를 입힐 수 없는 블록(Mermaid `theme`/`themeVariables`를 직접 정한 블록, PlantUML raw·`!theme` 블록)은 다크에서도 라이트로 그리고 흰 paper에 놓는다. paper는 요청한 scheme이 아니라 실제로 그려진 scheme을 따른다.
  - 테마가 바뀌면 프레임을 다시 열지 않고 현재 소스를 새 scheme으로 다시 그린다. 현재 소스에 오류가 있으면 마지막 성공 소스를 새 scheme으로 다시 그리고 오류 표시는 그대로 둔다. 커서, undo, 줌/팬은 유지된다.
  - 줌: modifier 없는 휠과 트랙패드 핀치로 포인터 위치 기준 확대/축소한다. 범위 25–400%, 휠 한 번당 변화량은 DiagramPad `wheelZoom`과 같다.
  - 팬: 왼쪽 버튼 드래그나 가운데 버튼 드래그로 상하좌우 이동한다. modifier는 필요 없다. 커서는 평소 `grab`, 드래그 중 `grabbing`이고, 드래그 중에는 pointer capture로 프레임 밖까지 추적한다.
  - 툴바 버튼: −/+(10%), % 표시 클릭 시 100%, Fit.
  - 블록을 열거나 바꿀 때, 처음 성공 렌더할 때, 다이어그램 유형이 바뀔 때 Fit 상태로 시작한다. 코드 수정으로 다시 렌더할 때는 줌/팬을 유지한다.
  - 줌/팬은 화면 표시에만 영향을 주고 내보내기에는 영향을 주지 않는다.
- Edge cases:
  - 소스가 비었으면 빈 preview를 보이고 내보내기를 비활성화한다.
  - 한 번도 성공한 적 없이 오류가 나면 오류 메시지만 보인다.

### FR-5: SVG / PNG 파일 내보내기

마지막 성공 렌더를 Orca 저장 다이얼로그로 파일에 저장한다.

- Input: 툴바 Export 메뉴의 "SVG file", "PNG image…", 저장 바(ExportBar)의 "Save" 버튼
- Output: Orca 저장 다이얼로그(`files.saveAs`), 결과 `saved` / `cancelled` / `unavailable`
- Business rules:
  - 내보내기는 화면 테마와 상관없이 항상 라이트이고, 마지막 성공 렌더의 소스를 반영한다. 보이는 렌더가 다크이면 같은 소스를 라이트로 다시 그린 SVG를 쓴다.
  - SVG: 라이트 SVG를 저장한다. 글꼴은 임베드하지 않고 이름(Orca UI 글꼴 목록)만 남는다. `mimeType: image/svg+xml`.
  - PNG: 위 SVG를 canvas로 그린 2x PNG이고, 배경은 흰색으로 고정한다. 투명 배경 옵션은 없다. PNG data는 `data:` URL로 만들어 canvas taint를 피한다.
  - 기본 파일명(다이얼로그 제안값): 블록이 하나면 `{유형}.{svg|png}`, 여러 개면 `{유형}-{순번}.{svg|png}`. 유형을 모르면 `diagram`이다(예: `flowchart.svg`, `sequence-2.png`, `cnc.svg`). 최종 이름은 사용자가 다이얼로그에서 정한다.
  - 보이는 렌더가 라이트이면 SVG는 한 단계다. "SVG file" 클릭 핸들러 안에서 동기로 SVG 문자열을 만들고 바로 `saveAs`를 부른다.
  - PNG는 두 단계다. `saveAs`는 사용자 제스처 안에서만 동작하는데, SVG→PNG 변환은 비동기라 제스처가 만료될 수 있기 때문이다. 보이는 렌더가 다크이면 SVG도 같은 이유(라이트 재렌더가 비동기)로 두 단계이고 PNG와 같은 저장 바를 쓴다.
    1. "PNG image…"(또는 다크일 때 "SVG file")를 누르면 메뉴를 닫고 준비를 시작한다. 보이는 렌더가 다크이면 먼저 같은 소스를 라이트로 다시 그린다. 툴바에 "Preparing PNG…"(SVG는 "Preparing SVG…") 진행 표시가 뜬다.
    2. 준비가 끝나면 저장 바에 "PNG ready"(크기 표시 포함, 예: `1840×960`; SVG는 "SVG ready") 버튼과 취소(×) 버튼을 띄운다. "Save"를 누르면 그 클릭 핸들러 안에서 `saveAs`를 부른다.
    3. 준비된 내보내기는 그 시점의 소스로 고정된다. 준비 후 보이는 렌더의 소스가 바뀌어도 바뀐 결과로 다시 만들지 않는다. 바에 "준비한 뒤 다이어그램이 바뀌었어" 표시를 하고, 사용자는 취소한 뒤 다시 준비할 수 있다. 비교는 소스 기준이라 테마 전환만으로는 stale이 아니다.
    4. 바는 저장, 취소, 블록 전환, 외부 변경(블록 교체나 열린 블록의 텍스트 변경), 테마 전환, 에디터 닫기 중 하나가 일어나면 사라진다. 준비 렌더는 1회성 렌더라 화면 렌더와 서로 밀어내지 않는다.
    5. 라이트 렌더가 실패하거나 시간이 지나면 바를 닫고 오류 토스트로 알리며 원인을 `console.error`로 남긴다. PlantUML이 이전의 느린 호출로 바쁘면 준비 중 표시를 유지하다가 기존 BUSY 메시지로 끝난다.
  - `saveAs` 결과가 `saved`면 "Saved" 토스트를 띄우고, `cancelled`면 아무것도 하지 않는다(PNG 바는 남겨서 다시 저장할 수 있게 한다). `unavailable`이면 "이 Orca에서는 내보내기를 쓸 수 없어" 토스트를 띄운다.
  - 클립보드 복사(이미지, SVG markup, 소스, Markdown 블록)는 제공하지 않는다.
  - 내보내기 단축키는 없다.
- Edge cases:
  - 유효한 렌더가 없으면 두 항목을 비활성화한다.
  - canvas 크기 한도로 PNG 생성이 실패하면 진행 표시를 지우고 오류 토스트를 띄운다.
  - PNG 준비 중에 "PNG image…"를 다시 누르면 진행 중인 준비를 취소하고 새로 시작한다.

### FR-6: 빈 상태와 읽기 전용 안내

편집할 블록이 없을 때와 편집할 수 없을 때 안내 화면을 보여준다.

- Input: 블록 0개, `readOnly`
- Output: 안내 화면 또는 표시
- Business rules:
  - md에 대상 펜스가 없으면: "이 파일에는 mermaid / plantuml / cnc 코드 블록이 없어. Source 보기에서 ```` ```mermaid ````, ```` ```plantuml ````(```` ```puml ````) 또는 ```` ```cnc ```` 블록을 추가해." 안내를 띄운다. 화면 문구는 영어이고 SYNTAXES의 fence 목록에서 만든다. 블록을 만드는 버튼은 두지 않는다.
  - `.puml`에 `@start…`가 없으면: "`@startuml` 블록이 없어" 안내를 띄운다.
  - `.mmd`와 `.cnc`는 빈 파일이어도 빈 상태 화면 없이 에디터를 연다(블록 하나).
  - 외부 변경으로 블록이 생기면 자동으로 첫 블록을 연다.
- Edge cases: 없음.

### FR-7: 레이아웃과 설정

에디터와 preview의 배치를 바꾸고 마지막 선택을 기억한다.

- Input: 툴바 레이아웃 컨트롤, split handle 드래그, word wrap 토글, Orca 설정 화면
- Output: 레이아웃 변경, `settings.set`
- Business rules:
  - 레이아웃 3가지: `columns`(좌 에디터 | 우 preview), `rows`(위 에디터 / 아래 preview), `single`(에디터와 preview 중 하나, 토글로 전환).
  - 설정 키(`contributes.settings`, 플러그인 전역):

    | key | type | default | 비고 |
    |---|---|---|---|
    | `layout` | string, enum `columns` / `rows` / `single` | `columns` | |
    | `columnsRatio` | number, 0.2–0.8 | `0.444` | 에디터 비율 (DiagramPad `1 / 2.25`) |
    | `rowsRatio` | number, 0.2–0.8 | `0.444` | |
    | `singlePane` | string, enum `source` / `preview` | `source` | |
    | `wordWrap` | boolean | `false` | |

  - 툴바나 split handle로 바꾸면 `settings.set`으로 저장한다. split 드래그는 드래그가 끝날 때 한 번만 저장한다.
  - Orca 설정 화면에서 바꾼 값은 다음에 에디터를 열 때 반영한다. 열린 탭에 실시간으로 반영하지 않는다(탭을 닫고 다시 열면 된다).
  - 탭 너비에 따른 자동 레이아웃 전환은 없다.
  - 설정 읽기·쓰기가 실패하면 기본값으로 동작하고 오류를 로그에 남긴다(토스트는 쓰기 실패일 때만).
- Edge cases:
  - 저장된 값이 범위 밖이거나 타입이 틀리면 기본값을 쓴다.

### FR-8: 테마 연동

에디터 UI가 Orca의 light/dark와 색·글꼴을 따른다.

- Input: 프레임 CSS 변수, `<html>`의 `light`/`dark` 클래스, `orca.on('theme')`, `editor.readTypography`, `editor.typography.changed`(`events.subscribe`로 구독, capability 불필요)
- Output: 즉시 갱신된 UI
- Business rules:
  - 크롬(툴바, 메뉴, 팝오버, 토스트, 오류 배너, 저장 바, split handle, preview 배경)의 색과 radius는 `--orca-*` 변수만 쓴다. UI 글꼴은 `--orca-font-sans`다.
  - 코드 에디터의 글꼴은 Orca 파일 에디터 설정을 따른다. `editor.readTypography`의 `cssFontFamily`, `fontSize`, `fontWeight`, `lineHeight`, `fontLigatures`를 CodeMirror에 적용하고, `editor.typography.changed`가 오면 바로 다시 적용한다(Orca 에디터 줌 포함). 읽기에 실패하면 `--orca-font-mono`와 Workbench 기본 크기로 대체한다. word wrap은 Orca 값이 아니라 플러그인 설정(FR-7)을 따른다.
  - CodeMirror 테마(배경, 선택, 커서, gutter, active line)는 `--orca-*` 변수를 참조하는 CSS로 만들어서 테마 전환 시 다시 만들 필요가 없게 한다.
  - 문법 하이라이트 색은 Orca가 주지 않으므로 Workbench 값을 쓴다. 라이트 세트는 `:root`, 다크 세트는 `html.dark` 범위에 둔다. 다크 세트는 라이트 세트와 같은 색상(hue)을 밝게 한 값이고, Orca 다크 배경에서 대비 4.5:1 이상이다. 하이라이트 색은 CSS 변수(`--dp-hl-*`)로만 참조한다.
  - 다이어그램과 그 paper는 Orca 테마를 따른다. `<html>`에 `dark` 클래스가 있으면 다크 팔레트, 없으면(또는 `light`) 라이트 팔레트이고 별도 설정은 없다(FR-4). 내보내기는 항상 라이트다(FR-5).
  - 다이어그램 안의 글꼴은 Orca UI 글꼴(`--orca-font-sans`)을 따른다. 렌더러가 처음 시작할 때 읽어 Mermaid `fontFamily`와 PlantUML `defaultFontName`에 넣고, 변수가 없으면 `ui-sans-serif, system-ui, sans-serif`를 쓴다. 글꼴 파일은 번들하지 않는다.
- Edge cases:
  - 테마 전환 중에도 에디터 상태(커서, undo, 줌/팬)는 유지된다. 프레임이 다시 로드되지 않으므로 자연히 유지된다.

### FR-9: 블록 안 찾기·바꾸기

현재 블록의 코드에서 텍스트를 찾고 바꾼다. UI와 동작은 mermaid-studio의 에디터 검색을 그대로 따른다.

- Input: CodeMirror 기본 검색 키(`⌘F` 찾기, `⌥⌘F` 바꾸기, `⌘G` / `⇧⌘G` 다음·이전, `Esc` 닫기), 검색 패널 입력
- Output: 에디터 위쪽에 붙는 검색 패널, 일치 항목 하이라이트, 바꾼 결과는 FR-3 경로로 파일에 반영
- Business rules:
  - `@codemirror/search`의 `search({ top: true })`와 `searchKeymap`, `highlightSelectionMatches()`를 mermaid-studio `EditorPane.tsx`와 같은 구성으로 쓴다. 패널은 에디터 위쪽에 붙는다.
  - 패널의 모양은 mermaid-studio `main.css`의 `.cm-panels`, `.cm-searchMatch`, `.cm-searchMatch-selected`, `.cm-selectionMatch` 규칙을 가져오되, `--app-*` 변수를 `--orca-*` 변수로 바꾼다. 일치 항목 강조에 쓰는 warning 색은 Orca가 주지 않으므로 Workbench 값을 쓴다.
  - 범위는 현재 블록뿐이다. 파일 전체(md의 다른 블록·본문)를 찾거나 바꾸려면 Orca의 Source 보기를 쓴다. 프레임 안의 `⌘F`는 Orca가 가로채지 않으므로(브라우저 찾기 키는 Orca로 넘어가지 않음) CodeMirror 패널이 연다.
  - 읽기 전용이면 찾기만 되고 바꾸기 입력은 비활성화된다(CodeMirror 기본 동작).
  - 이 키들은 CodeMirror 기본 키라서 "플러그인 고유 단축키 없음" 원칙에 해당하지 않는다.
- Edge cases:
  - 블록을 바꾸면 검색 패널은 닫힌다(새 EditorState).

## Quality Attributes

- Performance: 노드 50개 이하 Mermaid는 입력 후(200ms debounce 포함) 1초 안에 preview가 갱신된다. PlantUML 첫 렌더는 엔진 로드를 포함해 3초 안, 이후는 1초 안이다. 테마를 바꾸면 노드 50개 이하 Mermaid는 1초 안에 새 테마로 다시 그려진다. C&C도 `.cnc`를 DSL 예시(`docs/DSL.md` 2장)로 열면 ELK 로드를 포함해 3초 안에 첫 preview가 보이고, 이후 편집은 상태줄 `Rendered in N ms`의 N이 1000 이하다. 블록 추출과 블록 치환은 1MB md에서 50ms 이하다.
- 설치 용량: Orca 한도(파일 2000개, 전체 50 MiB, 스크립트 하나 16 MiB, `.ts/.tsx` 하나 1 MiB) 안이다. `scripts/check-plugin-size.mjs`를 `postbuild`로 돌린다. 예상치는 Mermaid와 앱 코드 약 5.4 MB(수식 엔진 1.8 MB 포함) + PlantUML 약 8.4 MB + ELK 약 1.5 MB다.
- Scalability: 해당 없음(단일 사용자).
- Availability: 해당 없음. 네트워크와 무관하게 동작한다.
- Observability: `console.error`만 쓰고, `orca plugin logs byron1st.diagrampad`로 본다.
- Security: capability는 `settings:own`만 요청한다. 네트워크 요청은 0건이다. Mermaid는 `securityLevel: 'strict'`로 그리고 `img:` 노드의 외부 이미지는 SVG에서 빼고 경고를 보인다(`data:image/`만 그린다). Mermaid, PlantUML, C&C 출력은 모두 `sanitizeSvg`(allowlist)를 통과한다. Mermaid는 작성자가 쓴 링크(http, https, mailto, 상대 경로)를 남기고, 애니메이션은 선의 `stroke-dashoffset`만 남긴다. PlantUML 엔진은 번들 파일 외에는 아무것도 불러오지 않는다.
- Testability:
  - 단위/컴포넌트(Vitest + Testing Library): `doc/`(펜스·puml 블록 추출, 치환, locate), `host/orcaHost.ts`(`mockEditorHost`로 session·readOnly·onReplace·flush·conflict 토스트), `lib/`, 컴포넌트.
  - E2E(Playwright, Chromium): `devHost`로 띄운 vite dev server를 대상으로 편집→preview, 오류 표시, PlantUML lazy-load, 블록 선택, 외부 변경 반영, 줌/팬, SVG 내보내기와 PNG 2단계 내보내기(devHost의 saveAs 기록)를 검증한다. 모든 E2E는 localhost 밖 요청이 0건이어야 한다.
  - Orca 실제 화면: `orca plugin shot <dir> --editor <file>`로 light/dark 스크린샷을 확인한다(수동).
  - 커버리지 수치 목표는 두지 않는다.

## Constraints

- `execution: "sandboxed-ui"`를 유지한다. `trusted-worker`(Node 워커)로 올리지 않는다.
- capability는 `settings:own`만 쓴다.
- 클립보드를 쓰지 않는다(isolated frame이 `navigator.clipboard`를 거부하고, 이미지 클립보드는 불가능함).
- 프레임은 파일 경로를 모른다. 경로 기반 기능(최근 블록 기억, 파일명 기반 내보내기 이름)은 만들지 않는다.
- 네트워크 요청, 런타임 폰트·에셋 fetch를 하지 않는다. 모든 에셋은 번들하고 플러그인 origin에서 서빙한다. Orca 리스팅 정책상 폰트는 WOFF/WOFF2만 쓴다(TTF/OTF 금지).
- PNG 배경은 흰색 고정, 2x 고정이다. 투명 배경 옵션은 없다.
- 내보내기는 라이트로만 렌더한다. 화면은 Orca 테마를 따르지만, 테마를 입힐 수 없는 블록은 다크에서도 라이트로 그린다.
- 캔버스 편집, 수동 레이아웃, 블록 추가·삭제, 새 파일 템플릿(`newFiles`), 플러그인 단축키는 만들지 않는다.
- 설치 시 빌드가 없으므로 `editor/`를 항상 최신 빌드로 커밋한다.
- 대상 환경은 macOS 최신 + Orca 데스크톱 최신이다. 다른 OS 대응 코드는 넣지 않는다.

## Dependencies

- Orca plugin platform: manifest format 2, host API 1(`document.session`, `on('editor.flush')`, `files.saveAs`, `settings.get/set`, `editor.readTypography`, `events.subscribe('editor.typography.changed')`, `on('theme')`), 프레임 CSS 변수, `orca` CLI(`plugin dev load`, `plugin logs`, `plugin validate`, `plugin shot`), 타입 패키지 `orca`, `orca/testing`
- 런타임: `react`, `react-dom`, `mermaid` `13.0.0`, `@mermaid-js/plugin-hand-drawn` `13.0.0`, `@mermaid-js/plugin-math` `13.0.0`(MathJax 4, Apache-2.0), `@plantuml/core` `1.2026.10`(MIT flavor, `viz-global.js`는 Viz.js MIT + Graphviz EPL-1.0 object code), `elkjs` `0.12.2`(C&C 레이아웃. 라이선스는 EPL-2.0 OR GPL-3.0이고 EPL-2.0으로 쓴다. 빌드가 만드는 `THIRD_PARTY_NOTICES.md`의 "Licenses that need attention"에 오르며 라이선스 전문이 함께 실린다. C&C만 쓴다), `@uiw/react-codemirror` + CodeMirror 6 패키지(`@codemirror/search` 포함), `@lezer/highlight`, `react-zoom-pan-pinch` `4.2.0`
- 개발: `vite`, `@vitejs/plugin-react`, `typescript`, `vitest`, `@testing-library/react`, `@testing-library/user-event`, `jsdom`, `@playwright/test`, `eslint` + `typescript-eslint`
- 복사한 코드: `dungnt95/mermaid-studio-orca`(MIT). 상세 목록은 `docs/VENDORED.md`
- 라이선스 처리: 빌드 시 `THIRD_PARTY_NOTICES.md` 생성(mermaid-studio의 vite 플러그인. 번들 패키지가 싣는 `THIRD_PARTY_NOTICES`도 포함), `build.rolldownOptions.output.comments.legal` 유지

## Open Questions

- 없음

## Decision Log

- 2026-12-10: 충돌 처리는 Orca document session 기본 동작을 따른다(`merge` 없음). 전송 중 편집 충돌은 외부 문서 우선, 저장 안 된 탭과 디스크 충돌은 Orca의 Reload/Overwrite 배너. 3-way 머지와 플러그인 자체 충돌 UI는 만들지 않는다.
- 2026-12-10: PNG 내보내기는 2단계(준비 → "Save" 클릭에서 `saveAs`)로 한다.
- 2026-12-10: 코드 에디터 글꼴·크기·줄 높이는 Orca 에디터 설정(`editor.readTypography`)을 따른다. word wrap은 플러그인 설정이다.
- 2026-12-10: 설정 변경은 열린 탭에 실시간 반영하지 않는다.
- 2026-12-10: 이름 `DiagramPad`, id `diagrampad`, 아이콘은 DiagramPad 전용 PNG. 라이선스 MIT, 나중에 public 전환.
- 2026-12-10: 찾기·바꾸기는 mermaid-studio의 CodeMirror 검색 패널 구성과 스타일을 따르고, 색은 `--orca-*` 변수로 맞춘다. 범위는 현재 블록이며, 파일 전체는 Source 보기에서 한다.
- 2026-12-10: 그 외 초안의 가정(`.puml` 블록 규칙, 블록 위치 비기억, 성능 목표, 최소 Orca 버전 기준)은 확정.
- 2026-12-11: Mermaid 설정 덮어쓰기는 `htmlLabels: false`, `sequence.mirrorActors: true` 두 가지만 둔다.
- 2026-12-11: conflict 토스트는 `flush()`의 `conflict` 거부와 "미확인 편집 중 `onReplace`" 두 경로로 판별한다. 편집이 실제로 반영된 경우에도 드물게 토스트가 뜰 수 있음을 받아들인다.
- 2026-12-11: `engines.orca`는 `>=1.4.248`을 유지한다. host API 1.6을 처음 실은 앱 버전을 확인할 수 없어서, `editor.readTypography`는 `host.has()`로 확인해 쓴다.
- 2026-12-11: 다이어그램 글꼴을 Pretendard 고정에서 Orca UI 글꼴(`--orca-font-sans`)로 바꾸고 `pretendard` 의존성과 내보내기 글꼴 임베드를 뺀다. 번들 크기와 Orca 글꼴 크기 제한 문제를 없애는 대신, 내보낸 SVG는 여는 기기의 글꼴로 그려진다.
- 2026-12-14: C&C 뷰를 추가한다(`.cnc` 확장자와 md `cnc` 펜스, 문법은 `docs/DSL.md`). 표기법은 current 하나만 구현하고 schematic은 나중에 렌더러 스위치와 설정으로 붙인다.
- 2026-12-14: `elkjs` `0.12.2`(EPL-2.0 OR GPL-3.0)를 추가한다. 처음 C&C 블록을 렌더할 때 lazy-load하고 메인 스레드에서 돌린다(워커 없음).
- 2026-12-14: 렌더 결과의 진단을 목록으로 넓힌다. 에디터는 오류와 경고를 모두 표시하고, 배너는 첫 오류와 코드, 오류가 더 있으면 "+N more"를 보이며, 상태줄은 성공 렌더에도 경고 수를 보인다.
- 2026-12-14: C&C의 `desc`, `caption`, prop 값은 SVG `<title>` 툴팁으로만 보이고, 인스펙터와 범례는 만들지 않는다.
- 2026-12-14: C&C 진단 메시지는 영어로 쓰고 코드(`E_*`/`W_*`)는 `docs/DSL.md`를 그대로 따른다.
- 2026-12-15: 다크 모드 문법 하이라이트 색은 라이트 세트와 같은 색상(hue)의 밝은 값으로 정한다(comment는 회색 #9a9aa4). Orca 다크 배경 대비는 모두 4.5:1 이상이다. 사용자가 Workbench 세트를 기다리지 않고 바로 고치기를 원했다.
- 2026-12-15: 경고 글자(상태바 경고 수, 내보내기 stale 안내)는 `--dp-warning-ink`를 쓴다. 라이트는 Workbench `warning-ink`(#92400e, 흰 배경 7.1:1), 다크는 #d97706(6.2:1)이다. 검색 일치 강조와 물결 밑줄은 계속 `--dp-warning`(#d97706)을 쓴다.
- 2026-12-15: 다이어그램은 Orca 테마(`<html>`의 `dark` 클래스)를 따라 Workbench `dg-*` 팔레트로 그리고, 내보내기(SVG, PNG)는 항상 라이트로 그린다. 테마를 입힐 수 없는 블록(Mermaid 자체 `theme`/`themeVariables`, PlantUML raw·`!theme`)은 다크에서도 라이트로 그린다. 이전 결정("다이어그램은 항상 라이트, 흰 paper")을 대체한다. 다크 화면에서는 SVG도 라이트로 다시 그리는 준비 단계를 거쳐 저장 바의 Save 클릭에서 저장한다(라이트 화면의 SVG는 지금처럼 메뉴 클릭 한 번). 별도 설정은 두지 않는다.
- 2026-12-15: Mermaid flowchart, classDiagram, stateDiagram에 내장 의미 클래스 다섯 개(`accent`, `success`, `warning`, `danger`, `muted`)를 둔다. Workbench DiagramTheme의 classDef 팔레트와 같은 이름·톤이고, 이름 다섯 개가 사용자 파일에 들어가는 작성 계약이다. 구현은 `mermaid.parse()` 성공 뒤 렌더 입력 끝에 `classDef`를 붙이는 방식이며(`themeCSS`와 SVG 대상 CSS는 쓰지 않는다), 작성자의 같은 이름 `classDef`가 이기고, 붙인 렌더가 실패하면 없이 다시 그린다.
- 2026-12-22: `mermaid`를 `13.0.0`으로 올린다(C4 관계선이 노드를 지나가지 않는다). 오류 위치는 `MermaidError`가 주는 원본 소스의 줄·열을 그대로 쓰고, 렌더 경고는 경고 진단으로 보인다. 손그림과 sequence 수식은 공식 플러그인(지연 로드)으로 유지하고, flowchart의 `$$…$$`도 수식이 된다. 50,000자를 넘는 소스는 안내 그림 대신 렌더 오류다. 간선 한도는 flowchart 계열과 swimlane 레이아웃을 쓰는 블록만 v12처럼 500개로 둔다(v13 기본값 5,000개에서는 swimlane 레이아웃이 메인 스레드를 수십 초 막는다).
- 2026-12-22: Mermaid 설정 덮어쓰기는 `output.cssVariables: false`, `sequence.mirrorActors: true` 두 가지만 둔다. 2026-12-11의 덮어쓰기 결정을 대체한다(v13은 `htmlLabels` 키가 없고 라벨은 항상 SVG `<text>`다).
- 2026-12-22: C&C는 `RIGHT`로 배치하고 결과가 가로:세로 2:1을 넘을 때만 `DOWN`으로 다시 배치한다(설정 없음, 규칙은 `docs/DSL.md` 7장). `DOWN` 기본은 지금 잘 나오는 그림을 유지하려고 기각했다. 순환은 `DEPTH_FIRST`로 끊어 먼저 선언한 인스턴스에서 시작하고, composite 제목은 선 위에 배경색 테두리를 둘러 그린다.
- 2026-12-22: C&C에서 두 포트를 잇는 커넥터는 배치할 때만 라벨 있는 엣지로 다룬다. 노드로 두면 커넥터가 순환과 층 계산에 끼어들어, 응답·콜백 커넥터가 두 컴포넌트 사이를 벗어난다. 셋 이상을 잇는 커넥터는 노드로 둔다(규칙은 `docs/DSL.md` 7장, 구현은 `connectorLines.ts`).
- 2026-12-23: C&C 노드 배치에 `nodePlacement.bk.fixedAlignment: BALANCED`를 쓴다. 부모가 자식들의 가운데에 오는 것을 선이 곧은 것보다 우선한다. `NETWORK_SIMPLEX`는 선이 더 짧지만 부모가 덜 가운데로 와서 쓰지 않는다. 선언 순서 반영(`considerModelOrder`)은 넣지 않는다.
