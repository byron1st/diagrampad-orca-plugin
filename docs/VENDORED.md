# Vendored code

이 레포는 공통 모듈을 패키지로 분리하지 않고 다른 레포에서 **복사**해서 쓴다. 이 문서는 복사한 파일마다 어디서, 어느 커밋에서 왔는지와 이 레포에서 **의도적으로 다르게 한 점**을 기록한다. 에이전트가 원본 레포의 변경을 이 레포로 옮길 때 이 문서를 기준으로 한다.

## 원본

| 키 | 레포 | 라이선스 | 기준 커밋 |
|---|---|---|---|
| `ms` | `dungnt95/mermaid-studio-orca` | MIT (Copyright dungnt95) | `01faabfa204e98ff59e64042e4cf0141c27048a7` (2026-11-27) |

## 동기화 규칙

1. 원본의 변경을 가져올 때는 아래 표의 **원본 커밋**부터 원본 레포의 현재 커밋까지 해당 경로의 diff를 뜨고, **의도된 차이**에 적힌 부분은 건드리지 않은 채 나머지만 적용한다.
2. 적용한 뒤 그 행의 **원본 커밋**을 새 커밋으로 바꾼다. 일부만 가져왔으면 의도된 차이에 "X는 가져오지 않음"을 적는다.
3. 이 레포에서 복사한 파일을 고치면, 같은 커밋에서 그 행의 **의도된 차이**를 갱신한다. 의도된 차이에 없는 수정은 다음 동기화 때 덮어써질 수 있다고 본다.
4. 원본 쪽으로 되돌려 줄 가치가 있는 수정(버그 수정 등)은 의도된 차이에 `↩ upstream 후보`로 표시한다.
5. `ms` 파일은 MIT 고지를 `THIRD_PARTY_NOTICES.md`에 유지한다.

## 파일 목록

상태: `planned`(복사 예정) → `copied`(복사 완료, 차이 없음) → `modified`(의도된 차이 있음). 테스트 파일은 `(+test)`로 함께 적고, 테스트에만 차이가 있으면 의도된 차이에 따로 적는다.

### Orca 연동·문서 블록·빌드 (`ms`)

| 이 레포 경로 | 원본 경로 | 원본 커밋 | 상태 | 의도된 차이 |
|---|---|---|---|---|
| `src/doc/fence.ts` (+test) | `src/core/fence.ts` | `01faabf` | modified | info string 매칭을 `mermaid` 고정에서 `syntaxForFence`(`mermaid`, `plantuml`, `puml`, `cnc`)로 일반화. 블록에 `syntaxId`, `startLine` 추가. `hash`는 `makeBlock`의 지연 getter. 1 MB 성능 기준(SPEC QA)을 위해 `findBlocks`를 줄 배열 없이 도는 루프로 다시 쓰고 `splitLinesWithOffsets` 제거, `hashContent` 버퍼 재사용. 테스트에 plantuml·puml·대소문자·`startLine` 케이스 추가 ↩ upstream 후보(성능) |
| `src/doc/blockView.ts` (+test) | `src/renderer/src/blockView.ts` | `01faabf` | modified | `kind`를 받아 md·puml·mmd 공용으로 일반화. 테스트에 puml·mmd 케이스 추가 |
| `src/doc/locate.ts` (+test) | `src/renderer/src/PluginApp.tsx`의 `locateBlock` | `01faabf` | modified | 함수만 추출, 순서는 index+hash → hash → index → 마지막 블록 |
| `src/host/orcaHost.ts` (+test) | `src/host/createHost.ts` | `01faabf` | modified | `DocValue`(text+layout) 대신 순수 문자열, layout sidecar와 `merge` 제거(Orca 기본 충돌 동작). 충돌은 `flush` 거부와 "미확인 편집 중 onReplace" 두 경로로 감지해 notice로. `too_large`/`not_permitted`는 읽기 전용 전환, 모르는 코드는 `action_failed`. `settings`, `files.saveAs`, `editor.readTypography`(`host.has`로 확인) 추가 |
| `src/host/devHost.ts` | `src/host/devHost.ts` | `01faabf` | modified | layout 제거. `window.__diagramPadDev` 훅(외부 변경 시뮬레이션, 저장 기록, 설정, 타이포그래피) 추가. 샘플 파일은 `FileKind`별로 mermaid, plantuml, markdown, cnc(`docs/DSL.md` 2장 예시) 넷 |
| `vite.config.ts` 일부 | `vite.config.ts` | `01faabf` | modified | `stripCrossorigin`, `thirdPartyNotices` 플러그인만 가져옴. entry는 `mermaid`/`plantuml`/`markdown`/`cnc`, 고지에 `ms` MIT 전문 포함. 패키지가 `THIRD_PARTY_NOTICES` 파일을 실으면 라이선스 전문 뒤에 붙인다 |
| `src/styles/search.css` | `src/renderer/src/assets/main.css`의 `.cm-panels`, `.cm-searchMatch`, `.cm-searchMatch-selected`, `.cm-selectionMatch` 규칙 | `01faabf` | modified | `--app-*` → `--orca-*`, `--warning` → `--dp-warning` |
| `src/components/CodeEditor.tsx`의 검색 확장 구성 | `src/renderer/src/components/EditorPane.tsx`의 `search({ top: true })`, `searchKeymap`, `highlightSelectionMatches()` | `01faabf` | modified | 구성만 가져옴(`CodeEditor.tsx`에 결합) |
| `scripts/check-plugin-size.mjs` | `scripts/check-plugin-size.mjs` | `01faabf` | copied | |

### 가져오지 않는 것 (참고)

- `ms`: `core/flow`, `core/sequence`, `core/state`, `core/mindmap`, `core/ops`, `core/layout`, `renderer/src/canvas/*`, `layout/*`, `embeddedLayout.ts`, `layoutComment.ts`, `legacyFrontmatter.ts`, `ThemePanel`, `LayoutPicker`, `host/merge.ts`. 캔버스 편집, 수동 레이아웃, 테마 패널, 3-way 머지는 범위 밖이다(충돌은 Orca 기본 동작, SPEC FR-3).
