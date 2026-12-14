# Deployment

DiagramPad를 (1) 개발 중에 내 Orca에 올려 보는 법과 (2) 공개 레포로 바꿔 Orca 커뮤니티 플러그인 목록에 등재하는 법을 정리한다. 내용은 2026-12-11에 읽은 Orca 공식 문서(맨 아래 출처)를 기준으로 한다. Orca 플러그인 시스템은 Alpha이고 `settings:own` 등 일부는 experimental이라서, 명령이나 규칙이 바뀌었으면 출처 문서를 먼저 다시 확인한다.

## 0. 공통 준비

- `orca` CLI가 필요하다. Orca 문서는 CLI 설치 방법을 따로 적지 않는다. Orca 데스크톱 앱이 제공하는 CLI를 PATH에 두었다고 가정한다(`orca --help`로 확인).
- 플러그인 폴더는 이 레포 루트다. `orca-plugin.json`이 루트에 있고, 빌드 결과 `editor/`가 커밋되어 있다. Orca는 빌드 단계를 돌리지 않으므로 소스를 바꿨으면 항상 `pnpm build` 후 `editor/`를 함께 커밋한다.
- 먼저 검증한다.

  ```sh
  pnpm build
  pnpm plugin-validate        # = orca plugin validate .
  ```

  `orca plugin validate`는 manifest, 파일 수·크기 제한, 파일 존재, host 메서드 호출을 검사한다. 이 레포는 이 환경에 Orca CLI가 없어서 아직 한 번도 validate를 통과시킨 적이 없다. 특히 `contributes.settings`와 `capabilities`의 형식은 이 명령으로 처음 확인된다.

## 1. 개발 버전을 내 Orca에 올리기

플러그인 id는 manifest의 `diagrampad`이고, 개발 폴더로 올리면 `local.diagrampad`라는 키로 로드된다.

### 1-1. 권장: `dev watch`

```sh
cd /path/to/diagrampad-orca
orca plugin dev watch .
```

- 폴더를 개발 플러그인으로 로드하고, 로그를 출력하며 계속 실행된다. 파일이 바뀌면 다시 로드하고 `↻ reloaded`를 찍는다.
- 처음 로드할 때 이 플러그인이 받을 권한(`sandboxed-ui`, `settings:own`)을 보여 주고 `Approve and load? [y/N]`을 묻는다. Orca는 스스로 승인하지 않는다.
- Ctrl-C를 누르면 (watch 전에 이미 로드돼 있던 경우가 아니면) 폴더를 내리고 끝난다.
- 옵션: `--check`는 로드할 때마다 `orca plugin check`를 돌리고, `--shot ./.orca/shots`는 화면 스크린샷을 저장한다.
- `.orca/` 폴더에 타입 정의와 스크린샷이 생긴다. 커밋하지 않도록 필요하면 `.gitignore`에 추가한다.

개발 루프는 이렇다.

```sh
# 터미널 1
orca plugin dev watch .
# 터미널 2: 소스 수정 후
pnpm build          # editor/가 바뀌면 watch가 다시 로드한다
```

`pnpm dev`(Vite dev 서버 + in-memory devHost)는 Orca 없이 브라우저에서 확인하는 용도다. Orca 안에서 보려면 반드시 `pnpm build`로 `editor/`를 새로 만들어야 한다.

### 1-2. 한 번만 로드: `dev load`

```sh
pnpm plugin-load                 # = orca plugin dev load .
```

- 코드를 실행하는 플러그인(이 플러그인처럼 `sandboxed-ui`)은 처음에 `approval_required`(종료 코드 3)로 실패하고 다시 실행할 명령을 출력한다. 그 명령은 `--approve <fingerprint>`를 붙인 형태다. 출력된 권한을 확인한 뒤 그대로 다시 실행한다.
- Orca가 개발 폴더를 감시하므로 파일이 바뀌면 다시 로드된다. 감시가 놓치는 경우(네트워크 폴더 등)에는 `orca plugin dev reload .`을 쓴다.
- 내리기: `orca plugin dev unload .`
- capability를 추가하거나 execution 단계를 올리면 다시 승인해야 한다. 그냥 다시 빌드한 것은 재승인이 필요 없다.

### 1-3. 터미널 없이: Settings

Settings → Plugins에서 "Turn on plugins"를 누른 뒤 "Development folders…"에서 이 레포 폴더를 추가한다. `local.diagrampad`로 로드되며, 검토하고 켜기 전에는 아무것도 실행되지 않는다.

### 1-4. 확인

- 로그: `orca plugin logs local.diagrampad`. 프레임의 `console.error`, `console.warn`, 잡히지 않은 오류가 `[frame] <file>:<line> <message>`로 나온다.
  - `package.json`의 `pnpm plugin-logs`는 등재 후의 키인 `byron1st.diagrampad`를 쓴다. 개발 폴더로 올렸을 때는 위처럼 `local.diagrampad`로 직접 실행한다.
- 스크린샷: `orca plugin shot <plugin-key>`가 `.orca/shots/<plugin-key>-<panel>.png`에 저장한다(`--out <file>`로 경로 지정). 데스크톱 앱에 workspace가 열려 있어야 한다. 이 레포 규칙대로 라이트·다크 두 테마에서 확인한다.
- 직접 확인: `.mmd`, `.puml`, 다이어그램 펜스가 있는 `.md`를 열어 편집, 미리보기, 블록 선택, SVG/PNG 내보내기, 설정 저장을 확인한다.

## 2. 공개 레포로 바꾸고 커뮤니티 목록에 등재하기

### 2-1. 공개 전에 확인할 것

- **`ms` 코드:** `dungnt95/mermaid-studio-orca`(MIT)에서 복사한 파일의 고지는 `THIRD_PARTY_NOTICES.md`와 `docs/licenses/`에 있다. 그대로 둔다.
- **히스토리:** 공개하면 커밋 히스토리 전체가 보인다. 비밀값이나 개인 정보가 커밋된 적이 없는지 확인한다(`git log -p`로 훑거나 secret scanner를 돌린다).
- **등재 정책(Orca listing policy):**
  - 유료 기능, 사용자 추적·분석은 허용되지 않는다. 다른 사람·회사·제품의 이름이나 로고를 흉내 내도 안 된다.
  - 숨기려고 난독화한 코드는 거부된다. 번들된 출력(`editor/`)은 소스가 같은 레포에 있으면 괜찮다.
  - 이 플러그인은 네트워크 요청도 데이터 수집도 하지 않으므로 해당 사항이 없다.
  - 예약된 publisher(`stablyai`, `official`, `orca…` 등)와 `orca-`로 시작하는 id는 거부된다. `byron1st` / `diagrampad`는 해당하지 않는다.
- **크기 제한:**
  - 플러그인 폴더는 2,000개 파일, 50 MiB 이하여야 한다. `pnpm build`의 postbuild가 검사하며, 현재 233개 파일, 11.06 MiB다.
  - editor `entry`는 10 MiB 이하, `.ts`/`.tsx` 파일은 각각 1 MiB 이하여야 한다.
  - 글꼴은 WOFF/WOFF2만 되고, 파일 하나당 2 MB 이하, 합계 8 MB 이하다. 이 플러그인은 글꼴 파일을 번들하지 않는다(다이어그램은 Orca UI 글꼴을 쓴다).

### 2-2. manifest 점검

현재 `orca-plugin.json`은 manifest format 2의 필수 필드(`manifestVersion`, `execution`, `id`, `name`, `version`, `engines.orca`)를 모두 갖고 있다.

- **`id`:** `"diagrampad"`는 publisher가 붙지 않은 kebab-case여야 한다는 규칙에 맞다. publisher는 레포 소유자(소문자)로 정해지므로 설치 키는 `byron1st.diagrampad`가 된다. manifest의 `publisher` 필드는 deprecated라 쓰지 않는다. `publisher`를 생략하려면 `engines.orca`가 `>=1.4.246` 이상이어야 하는데, 현재 `>=1.4.248`이라 충족한다.
- **`license`:** SPDX `"MIT"`이고 루트에 `LICENSE`가 있다.
- **`icon`:** 정사각형 정적 PNG/WEBP, 128×128 이상, 256 KB 이하여야 한다. 현재 `icon.png`는 192×192다.
- **선택 항목: 카드 이미지**
  - `cover`는 `{ "path", "alt" }`다. 정적 PNG/JPEG/WEBP, 800×500 이상, 1024 KB 이하이고 16:10(1600×1000)을 권장한다.
  - `screenshots`는 최대 6개이고 각각 `{ "path", "alt", "caption"?, "theme"? }`다. 1280×800 이상, 1536 KB 이하이고 2560×1600까지 권장한다.
  - 이미지 전체 합계는 8 MB 이하다.
  - 실제 플러그인 화면이어야 하고 Orca의 신뢰 배지를 흉내 내면 안 된다. `orca plugin shot`으로 찍은 라이트·다크 화면을 쓰면 된다.

### 2-3. 레포를 공개로 전환

GitHub 웹에서 Settings → General → Danger Zone → Change repository visibility → Public을 고른다. CLI로는 다음과 같다.

```sh
gh repo edit byron1st/diagrampad-orca-plugin --visibility public --accept-visibility-change-consequences
```

되돌리기 어려운 작업이다. 한 번 공개된 코드는 다른 사람이 이미 복제했을 수 있다.

### 2-4. 등재

공식 플러그인 레포(`stablyai/orca-plugins`)에 PR을 보내지 않는다. 그 레포는 Stably가 관리하는 공식 플러그인 전용이다. 커뮤니티 플러그인은 자기 레포에 topic과 tag만 달면 자동으로 목록에 오른다.

1. `orca plugin validate .`이 통과하고 모든 변경(`editor/` 포함)이 레포 소유자 `byron1st`의 GitHub 레포에 push되어 있는지 확인한다.
   - 카탈로그는 tag가 가리키는 Git 트리를 검사한다. 트리에 심볼릭 링크, 서브모듈, 알 수 없는 항목이 하나라도 있으면 "no catalog release entry"로 거부된다. `orca plugin validate .`은 이를 잡지 못하므로 `git ls-tree -r HEAD | grep -E '^(120000|160000)'`이 비어 있는지 확인한다. `CLAUDE.md`는 그래서 심볼릭 링크가 아니라 `@AGENTS.md` 한 줄짜리 일반 파일이다.
2. `orca-plugin.json`의 `version`을 올려 커밋하고, 같은 버전으로 tag를 달아 push한다. 첫 공개라면 현재 `0.1.0` 그대로 쓸 수 있다.

   ```sh
   git tag -a v0.1.0 -m v0.1.0
   git push origin v0.1.0
   ```

3. 레포에 `orca-plugin` topic을 단다.

   ```sh
   gh repo edit byron1st/diagrampad-orca-plugin --add-topic orca-plugin
   ```

4. 등재 상태를 확인한다: `https://onorca.dev/plugins/byron1st/diagrampad-orca-plugin`. 아직 검사 전이면 "Waiting for the indexer"가, 거부되면 그 이유가 나온다.
   - 커뮤니티 플러그인은 사람이 리뷰하지 않고 자동 검사만 거친다. 최신 Orca에 없는 host 메서드를 쓰면 그 메서드가 출시될 때까지 등재가 보류된다.
   - 등재까지는 보통 1시간 안이다. 인덱서가 30분마다 돌고, GitHub 검색에 새 topic이 반영되기까지 몇 분이 더 걸릴 수 있다(`onorca.dev/plugins/add`, 2026-12-11 확인).

### 2-5. 버전 올리기

- 공개된 버전은 영구적이다. 카탈로그 히스토리는 append-only이고 "first seen wins"라서, 같은 tag를 옮기거나 같은 버전을 다른 내용으로 다시 내면 거부된다. 고칠 것이 있으면 항상 새 버전과 새 tag(`vX.Y.Z`)를 낸다. tag와 manifest `version`이 같아야 한다는 문장은 문서에 없지만, 문서의 절차가 그렇게 하므로 항상 맞춘다.
- `engines.orca`를 올릴 때는 이전 릴리스도 목록에 남겨 두라고 문서가 권한다. 오래된 Orca 사용자도 설치할 수 있게 하기 위해서다.
- 사용자 쪽 업데이트:
  - "Update plugins automatically"(기본 켜짐)이면 시작할 때와 6시간마다 확인한다. 등재된 지 12시간이 지난 릴리스를 설치한다.
  - 업데이트가 capability를 추가하거나 execution 단계를 올리면 자동 설치되지 않는다. 사용자에게 "Update needs review"로 보인다. 다른 레포에서 온 업데이트도 마찬가지다.
- 레포 이름을 바꾸거나 소유자를 옮기면 메인테이너가 확인할 때까지 새 버전이 보류된다. 레포를 지웠다가 같은 이름으로 다시 만들면 거부된다.

### 2-6. 사용자가 설치하는 법

- Settings → Plugins에서 카탈로그 `community`를 고르고 DiagramPad를 찾아 Install을 누른다. 오래된 Orca에서는 Settings → Plugins → Add marketplace(또는 ⋯ → "Catalog sources…")에 `https://github.com/stablyai/orca-community-plugins.git`, ref `main`을 추가한다.
- 링크: `orca://plugins/byron1st.diagrampad?catalog=community` 또는 `https://orca.dev/plugins/byron1st.diagrampad?catalog=community`
- Git으로 직접 설치: `orca plugin install byron1st/diagrampad-orca-plugin`, 이후 `orca plugin update`
- 문제 신고: 플러그인 페이지의 "Report this plugin"

## 확인하지 못한 것

- `orca` CLI 설치 방법은 문서에 없다.

## 출처

- [Orca plugin authoring guide](https://github.com/stablyai/orca/blob/main/docs/reference/plugin-authoring.md)
- [Orca plugin manifest reference](https://github.com/stablyai/orca/blob/main/docs/reference/plugin-manifest.md)
- [Orca plugin listing policy](https://github.com/stablyai/orca/blob/main/docs/reference/plugin-listing-policy.md)
- [Orca plugin catalog reference](https://github.com/stablyai/orca/blob/main/docs/reference/plugin-catalog.md)
- [stablyai/orca-plugins CONTRIBUTING](https://github.com/stablyai/orca-plugins/blob/main/CONTRIBUTING.md), [PR #51](https://github.com/stablyai/orca-plugins/pull/51)
- [stablyai/orca-community-plugins](https://github.com/stablyai/orca-community-plugins)
