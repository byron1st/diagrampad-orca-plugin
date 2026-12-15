# DiagramPad for Orca

[English](README.md)

DiagramPad는 다이어그램을 텍스트로 작성하는 Orca 커스텀 에디터 플러그인입니다. 다이어그램 파일과 Markdown 파일 안의 다이어그램 블록을 코드 에디터와 실시간 미리보기를 나란히 놓고 편집할 수 있습니다.

## 지원하는 다이어그램

| 다이어그램 | 파일 | Markdown 펜스 | 문법 참고 |
|---|---|---|---|
| Mermaid | `.mmd`, `.mermaid` | `mermaid` | [Mermaid 문서](https://mermaid.js.org/intro/) |
| PlantUML | `.puml`, `.plantuml`, `.pu`, `.iuml`, `.wsd` | `plantuml`, `puml` | [PlantUML 문서](https://plantuml.com/) |
| C&C 뷰 다이어그램 | `.cnc` | `cnc` | [docs/DSL.md](docs/DSL.md) |

### C&C 뷰 다이어그램

C&C(Component-and-Connector) 뷰는 Paul Clements 등이 쓴 *Documenting Software Architectures: Views and Beyond*에 나오는 아키텍처 뷰입니다. 시스템이 실행될 때 존재하는 요소를 보여 줍니다. **컴포넌트**는 프로세스, 서비스, 클라이언트, 서버, 데이터베이스처럼 계산을 맡는 주요 단위와 데이터 저장소입니다. **커넥터**는 호출, 프로토콜, 파이프, 공유 데이터 접근처럼 컴포넌트 사이를 잇는 상호작용 경로입니다.

아키텍트는 C&C 뷰로 시스템이 실행 중에 어떻게 동작하는지 설명합니다. 어떤 요소가 있고 서로 어떻게 통신하며 데이터가 어디로 흐르는지를 보여 줍니다. 성능, 가용성, 신뢰성, 보안 같은 실행 시점 품질을 따져 볼 때도 C&C 뷰가 출발점이 됩니다.

DiagramPad는 C&C 뷰를 작은 텍스트 DSL로 기술하고 ELK로 자동 배치합니다. 문법은 [docs/DSL.md](docs/DSL.md)에 있습니다.

## 기능

- 문법 강조와 찾기/바꾸기를 지원하는 CodeMirror 에디터.
- 줌과 팬이 되는 실시간 미리보기. 렌더링 오류는 배너로 표시합니다.
- SVG, PNG 파일로 내보내기.
- Markdown 파일과 블록이 여러 개인 `.puml` 파일에서는 블록 선택기로 편집할 다이어그램을 고릅니다.
- 좌우 배치, 상하 배치, 한 화면씩 보기 중 하나를 플러그인 설정에서 고릅니다.
- Orca의 라이트/다크 테마를 따릅니다. 다이어그램도 현재 테마로 그리고, 내보내기는 항상 라이트입니다.
- 모든 자원을 번들에 포함하므로 오프라인에서도 동작하고 네트워크 요청을 하지 않습니다.

`.mmd`, `.puml`, `.cnc` 파일은 DiagramPad가 기본 에디터입니다. `.md` 파일은 선택 사항이라 Orca의 "다른 에디터로 열기"에서 **DiagramPad**를 고르면 됩니다.

## 설치

```sh
orca plugin install byron1st/diagrampad-orca-plugin
```

처음 설치할 때 Orca가 승인을 요청합니다. 출력된 명령을 `--approve <fingerprint>`와 함께 다시 실행하세요. 이 플러그인은 자기 설정에 대한 접근 권한만 요청합니다.

## 개발

Node 26과 pnpm이 필요합니다.

```sh
pnpm install
pnpm dev            # 메모리 호스트로 브라우저에서 에디터 실행, Orca 불필요
pnpm check          # 포맷, 린트, 타입 검사
pnpm test           # 단위·컴포넌트 테스트
pnpm build          # editor/ 빌드와 플러그인 크기 제한 검사
```

작업 중인 코드를 Orca에서 실행하려면:

```sh
pnpm build
orca plugin dev load .              # 개발 플러그인(local.diagrampad)으로 로드
orca plugin logs local.diagrampad   # 로그 보기
orca plugin dev unload .            # 다시 제거
```

Orca는 `editor/`가 바뀔 때마다 개발 플러그인을 다시 불러옵니다. 소스를 고친 뒤에는 `pnpm build`를 다시 실행하세요.

아키텍처와 규칙은 [AGENTS.md](AGENTS.md)(영문), 요구사항은 [docs/SPEC.md](docs/SPEC.md)에 있습니다.

## 감사의 말

DiagramPad는 dungnt95의 [mermaid-studio-orca](https://github.com/dungnt95/mermaid-studio-orca)에서 영감을 받았고 그 프로젝트의 UI와 Orca 연동 코드 일부를 가져왔습니다. 어떤 파일을 가져왔는지는 [docs/VENDORED.md](docs/VENDORED.md)에 정리해 두었습니다. Orca에서 Mermaid를 쓴다면 mermaid-studio를 꼭 한번 써 보세요. 훌륭한 프로젝트이고 시각적 캔버스 편집처럼 DiagramPad에는 없는 기능도 많습니다.

## 라이선스

[MIT](LICENSE). 서드파티 라이선스는 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)에 있습니다.

<!-- HUMANIZE-SUMMARY v1.6.1
run_id: 2026-12-15-001-c494
metrics:
  char_in: 2641
  char_out: 2637
  change_rate: 0.2%
  self_check: 6/6
  grade: B
categories:  # before → after
  C-11 연결어미 뒤 쉼표: 4 → 0
  A-15 무정물 주어 + "보여 줍니다": 2 → 2 (조건부 — 3회 미만이라 보존)
  A-1 "~에 대해": 0 → 0 ("~에 대한" 1회, 밀집 아님)
  J-1 볼드 강조: 3 → 3 (용어 정의·UI 항목명이라 보존)
  C-2 불릿 블록: 기능 목록 7개 → 유지 (기능 나열, 산문화 금지 지시)
self_check:
  - 고유명사·수치·인용·내용 앵커 100% 보존: ✅
  - 변경률 30% 이하: ✅
  - 장르 이탈 없음: ✅
  - register 보존 (합니다체): ✅
  - S1 잔존 0건: ✅
  - 인공 표현 추가 없음: ✅
highlights:
  - id: C-11
    before: "어떤 요소가 있고, 서로 어떻게 통신하며, 데이터가 어디로 흐르는지를 보여 줍니다."
    after: "어떤 요소가 있고 서로 어떻게 통신하며 데이터가 어디로 흐르는지를 보여 줍니다."
  - id: C-11
    before: "mermaid-studio-orca에서 영감을 받았고, 그 프로젝트의 UI와"
    after: "mermaid-studio-orca에서 영감을 받았고 그 프로젝트의 UI와"
  - id: C-11
    before: "훌륭한 프로젝트이고, 시각적 캔버스 편집처럼"
    after: "훌륭한 프로젝트이고 시각적 캔버스 편집처럼"
residual_findings:
  - 문장 "다이어그램 파일과 Markdown 파일 안의 다이어그램 블록을 코드 에디터와 실시간 미리보기를 나란히 놓고 편집할 수 있습니다."는 목적어 '~을/를'이 두 번 겹쳐 조금 무겁다. AI 티 패턴이 아니라 보수 강도 지시에 따라 보존.
grade_reason: "B — S1 0건, 자체검증 6항 통과. 원문이 이미 깨끗해(라우터 risk 0) 변경률 0.2%로 A 기준(10~25%) 하한 미달일 뿐, 추가 손질 필요 없음. 합니다체·Markdown 구조 그대로."
-->
