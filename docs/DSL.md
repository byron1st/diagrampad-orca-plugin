# CC Diagram DSL 문법

C&C(Component-and-Connector) 뷰의 구조를 정의하는 텍스트 DSL의 문법 레퍼런스다. DSL은 구조의 유일한 원본(source of truth)이다. 전제는 다음과 같다.

- 표기법은 current(박스, pill, 경계 밖의 ■ 포트와 ○ 롤)와 schematic(사각형, 모서리 깎인 다각형, 핀과 net) 두 가지다. 표기법 선택은 View 레이어의 몫이며 DSL에는 표기법 정보가 없다.
- 레이아웃은 ELK `layered`의 결과를 그대로 쓴다. DSL에는 방향, 위치, 포트 면, 순서 같은 레이아웃 힌트가 없다. 흐름 방향은 렌더러가 결과의 가로세로 비율로 고른다(7장).
- 타입 상속은 없다.
- 롤의 방향(`initiator` / `responder`)은 항상 명시해야 한다.

## 1. 개념 모델

`component`와 `connector`는 언어의 class/struct에 해당하는 종류(kind)다. 사용자는 이 두 종류로 **컴포넌트 타입**과 **커넥터 타입**을 정의하고, 다이어그램에 그려지는 박스는 모두 그 타입의 **인스턴스**다. 타입 없이 종류만 지정한 인스턴스도 만들 수 있다.

타입이 정하는 것은 네 가지다.

- **prop 스키마**: 가질 수 있는 custom property의 키, 값 타입(string, number, enum(int), enum(string)), 기본값.
- **포트 / 롤**: 미리 정의된 인터페이스. 각자 레이블, `desc`, prop을 가질 수 있다. 커넥터 타입의 롤은 방향과 multiplicity도 정한다.
- **styles**: 배경색, 선 색, 선 굵기, 선 종류.
- **표시 정보**: 타입 레이블(stereotype과 커넥터 헤더에 쓰인다)과 `caption`.

인스턴스는 타입이 정한 것을 모두 받은 뒤 prop 값을 정하고, 타입에 없는 prop과 포트/롤을 스스로 추가할 수 있다.

## 2. 예시

```
// ── 컴포넌트 타입 ──
component Spa "spa"
component Edge "edge"
component Service "service" {
  prop runtime: string = "Go"
  prop replicas: number = 1
}
component Worker "worker"
component Handler "handler"
component Domain "domain"
component Datastore "datastore" {
  styles { fill: "#E8F0FE"  stroke: "#1A73E8" }
  prop engine: enum("postgres", "mysql") = "postgres"
  port sql "SQL" {
    prop pool_size: number = 20
  }
}

// ── 커넥터 타입 ──
connector Https "HTTPS" {
  caption "req/reply"
  role client initiator
  role server responder
}
connector Grpc "gRPC" {
  caption "rpc"
  prop service: string
  role caller initiator
  role callee responder
}
connector Sql "SQL" {
  caption "data"
  role accessor initiator
  role store responder
}
connector EventBus "Event Bus" {
  caption "pub/sub · {broker}"
  styles { dash: dashed }
  prop broker: enum("Kafka", "NATS") = "Kafka"
  prop qos: enum(0, 1, 2) = 1
  role publisher initiator [1..*]
  role subscriber responder [*]
}
connector Oidc "OIDC" {
  caption "3-party"
  role client initiator
  role auth_server responder
  role resource_server responder
}
connector Call "call" { caption "in-proc"  role caller initiator    role callee responder }
connector Chan "chan" {
  caption "queue"
  styles { dash: dashed }
  role producer initiator
  role consumer responder
}

// ── 인스턴스 ──
WebClient : Spa "Web Client" { port login  port api }
Gateway   : Edge "API Gateway" { port tokens  port public  port orders  port auth }
AuthSvc   : Service "Auth Service" { port oidc  port verify }

OrderSvc : Service "Order Service" {
  desc "주문 생성과 상태 전이를 담당한다."
  prop replicas = 3
  prop slack = "#commerce"                 // 타입에 없는 ad-hoc prop
  port api  port pay  port db  port events

  OrderAPI    : Handler "Order API" { port api  port cmd }
  OrderCore   : Domain "Order Core" { port cmd  port db  port pay  port outbox }
  OutboxRelay : Worker "Outbox Relay" { port outbox  port events }

  OrderAPI.cmd     -[C8 : Call]-> OrderCore.cmd
  OrderCore.outbox -[C9 : Chan]-> OutboxRelay.outbox

  bind api    -> OrderAPI.api
  bind db     -> OrderCore.db
  bind pay    -> OrderCore.pay
  bind events -> OutboxRelay.events
}

OrderDB : Datastore "Order DB" {
  prop engine = "postgres"
  port sql { prop pool_size = 50 }         // 타입 포트 override
}
PaymentSvc      : Service "Payment Service" { port charge  port events }
NotificationSvc : Worker "Notification Service" { port events }
InventorySvc    : Worker "Inventory Service" { port events }

WebClient.api  -[C1 : Https]-> Gateway.public
Gateway.orders -[C2 : Grpc]->  OrderSvc.api { prop service = "orders.v1" }
Gateway.auth   -[C3 : Grpc]->  AuthSvc.verify
OrderSvc.pay   -[C4 : Grpc]->  PaymentSvc.charge
OrderSvc.db    -[C5 : Sql]->   OrderDB.sql

C6 : EventBus
attach OrderSvc.events, PaymentSvc.events          -- C6.publisher
attach NotificationSvc.events, InventorySvc.events -- C6.subscriber

C7 : Oidc
attach WebClient.login -- C7.client
attach AuthSvc.oidc    -- C7.auth_server
attach Gateway.tokens  -- C7.resource_server

// 타입 없는 인스턴스
Admin : component "Admin Console" { port api }
Admin.api -[audit "Audit" (writer, log)]-> AuthSvc.verify
```

## 3. 어휘 규칙

### 공백과 문장 구분

공백 문자는 스페이스, 탭, `\r`, `\n`, BOM(`U+FEFF`)이다. 문장 구분자(`;`)는 없고 개행에도 의미가 없다. 토큰은 공백으로만 구분하므로 `Handler : component { port req  port db }`처럼 한 줄에 여러 선언을 써도 된다.

### 주석

- `// ...`: 줄 끝까지.
- `/* ... */`: 여러 줄 블록 주석. 중첩되지 않는다. 닫히지 않으면 `E_UNTERMINATED_COMMENT`.

### 식별자

`[A-Za-z_][A-Za-z0-9_]*` 형태의 ASCII 식별자만 쓸 수 있다. 한글이나 공백이 들어간 표시 이름은 이름 뒤의 레이블 문자열로 지정한다(`Repo : Datastore "주문 DB"`).

### 예약어

```
component  connector  port  role  attach  bind
styles     desc       prop  caption
```

예약어는 타입, 인스턴스, 포트, 롤의 이름이나 맨 식별자 `prop` 키로 쓸 수 없다(`E_RESERVED_NAME`). 문자열 키로는 쓸 수 있다(`prop "caption" = "x"`).

다음 단어는 정해진 자리에서만 키워드로 읽는 **문맥 키워드**이며, 그 밖의 자리에서는 일반 식별자다.

| 문맥 키워드 | 키워드가 되는 자리 |
|---|---|
| `initiator`, `responder` | `role` 이름 바로 뒤 |
| `string`, `number`, `enum` | `prop` 선언의 `:` 뒤 |

### 문자열

| 형태 | 설명 |
|---|---|
| `"..."` | 한 줄 문자열. 개행이 나오기 전에 닫혀야 한다. 이스케이프 `\"` `\\` `\'` `\/` `\n` `\t` `\r` `\b` `\f`를 지원하고, 그 밖의 이스케이프는 `E_BAD_ESCAPE`. |
| `"""..."""` | 여러 줄 문자열. `desc`에서만 쓸 수 있다. 이스케이프를 처리하지 않는다. |

삼중 따옴표 문자열은 다음 순서로 정리된다.

1. 줄바꿈을 `\n`으로 통일한다.
2. 여는 `"""` 바로 뒤의 줄바꿈 하나를 제거한다.
3. 닫는 `"""` 앞의 마지막 줄이 공백뿐이면 그 줄을 제거한다.
4. 비어 있지 않은 줄들의 공통 들여쓰기(스페이스/탭)를 제거하고, 공백뿐인 줄은 빈 줄로 만든다.

닫히지 않은 문자열은 `E_UNTERMINATED_STRING`이다. 이때 문자열은 다음 `}` 바로 앞에서 끊기므로, 따옴표 하나가 빠져도 바깥 블록의 닫는 괄호는 살아남는다.

### 숫자

- `NUMBER`: `-?[0-9]+(\.[0-9]+)?`. 지수 표기(`1e3`), `+` 부호, `.5`나 `1.` 같은 형태는 지원하지 않는다.
- `INT`: 부호와 소수점이 없는 `NUMBER`. multiplicity에서만 쓴다.

불리언 리터럴은 없다.

### 기호

| 기호 | 용도 |
|---|---|
| `{` `}` | 블록 |
| `.` | 앵커 참조 (`Owner.anchor`) |
| `:` | 인스턴스의 타입, `prop`의 값 타입, 스타일 속성 키와 값 |
| `=` | `prop` 값 |
| `--` | `attach` |
| `,` | `attach`의 여러 포트, `enum` 멤버, 인라인 커넥터의 롤 이름 |
| `->` | `bind` |
| `-[` `]->` | 인라인 커넥터 |
| `(` `)` | `enum` 멤버, 인라인 커넥터의 롤 이름 |
| `[` `]` `..` `*` | 롤 multiplicity |

## 4. 문법 (EBNF)

```ebnf
file          = { topStmt } ;
topStmt       = typeDecl | stmt ;

(* 타입: 최상위 전용 *)
typeDecl      = ( "component" | "connector" ) IDENT [ STRING ] [ "{" { typeBody } "}" ] ;
typeBody      = commonAttr | stylesBlock | propDecl | portDecl | roleDecl ;
stylesBlock   = "styles" "{" { IDENT ":" styleValue } "}" ;

(* 인스턴스 *)
stmt          = instanceDecl | attachStmt | inlineConn ;
instanceDecl  = IDENT ":" typeRef [ STRING ] [ "{" { instanceBody } "}" ] ;
typeRef       = IDENT | "component" | "connector" ;
instanceBody  = commonAttr | propDecl | portDecl | roleDecl | bindStmt | stmt ;

commonAttr    = "desc" text | "caption" STRING ;

(* prop *)
propDecl      = "prop" key ( ":" propType [ "=" value ] | "=" value ) ;
propType      = "string" | "number" | "enum" "(" value { "," value } ")" ;

(* 포트 / 롤 *)
portDecl      = "port" IDENT [ STRING ] [ "{" { anchorBody } "}" ] ;
roleDecl      = "role" IDENT [ direction ] [ mult ] [ STRING ] [ "{" { anchorBody } "}" ] ;
direction     = "initiator" | "responder" ;
mult          = "[" ( INT [ ".." ( INT | "*" ) ] | "*" ) "]" ;
anchorBody    = "desc" text | propDecl ;

(* 연결 *)
attachStmt    = "attach" anchorRef { "," anchorRef } "--" anchorRef ;
bindStmt      = "bind" IDENT "->" anchorRef ;
inlineConn    = anchorRef "-[" IDENT [ ":" IDENT ] [ STRING ] [ "(" IDENT "," IDENT ")" ] "]->" anchorRef
                [ "{" { commonAttr | propDecl } "}" ] ;

anchorRef     = IDENT "." IDENT ;
key           = IDENT | STRING ;
value         = STRING | NUMBER ;
styleValue    = value | IDENT ;
text          = STRING | TRIPLE_STRING ;
```

- 블록 안의 항목은 순서와 상관없이 섞어 쓸 수 있다.
- 레이블(`[ STRING ]`)에는 한 줄 문자열만 쓸 수 있다.
- 파서는 문법을 하나로 받고, 어느 자리에서 무엇이 허용되는지는 모델 단계에서 검사한다(5장, 8장). 다만 다음 두 가지는 파서가 직접 오류로 처리한다.
  - `roleDecl`에서 `direction`이 빠지면 `E_ROLE_DIR_MISSING`. 문법상으로는 선택 항목이지만, 누락을 일반 문법 오류 대신 전용 코드로 보고하려고 이렇게 둔다.
  - 컴포넌트 본문 안에 `component` / `connector`로 시작하는 타입 선언이 나오면 `E_NESTED_TYPE`.
- 컴포넌트 중첩은 64단계까지다. 더 깊으면 `E_MAX_DEPTH`를 내고 그 아래는 분석하지 않는다.

## 5. 구문별 설명

### 5.1 컴포넌트 타입

```
component Datastore "datastore" {
  desc "영속 저장소"
  caption "{engine}"
  styles { fill: "#E8F0FE"  stroke: "#1A73E8" }
  prop engine: enum("postgres", "mysql") = "postgres"
  port sql "SQL" { prop pool_size: number = 20 }
}
```

최상위에서만 선언한다. 본문에는 `desc`, `caption`, `styles`, `prop` 선언, `port`를 둘 수 있다. `role`을 두면 `E_ELEMENT_KIND`이다. 블록은 생략할 수 있다(`component Worker "worker"`). 레이블은 stereotype으로 표시되며, 생략하면 타입 이름을 쓴다.

### 5.2 커넥터 타입

```
connector EventBus "Event Bus" {
  caption "pub/sub · {broker}"
  styles { dash: dashed }
  prop broker: enum("Kafka", "NATS") = "Kafka"
  role publisher initiator [1..*]
  role subscriber responder [*]
}
```

최상위에서만 선언한다. 본문에는 `desc`, `caption`, `styles`, `prop` 선언, `role`을 둘 수 있다. `port`를 두면 `E_ELEMENT_KIND`이다. 레이블은 커넥터 헤더(`C6 · Event Bus`)에 표시되며, 생략하면 타입 이름을 쓴다.

인스턴스의 종류를 타입이 결정하므로, 컴포넌트 타입과 커넥터 타입은 하나의 이름 공간을 공유한다. 타입은 인스턴스보다 먼저 수집하므로 파일 어디에 선언해도 된다.

### 5.3 인스턴스

```
OrderDB : Datastore "Order DB" {
  prop engine = "postgres"
  port sql { prop pool_size = 50 }
}
Admin : component "Admin Console" { port api }
bus : connector { role pub initiator [*]  role sub responder [*] }
```

`이름 : 타입 [레이블] [블록]` 형태다. 타입 자리에 `component`나 `connector`를 쓰면 타입 없는 인스턴스가 된다. 블록은 생략할 수 있다(`C6 : EventBus`). 레이블을 생략하면 이름을 표시 이름으로 쓴다.

인스턴스는 타입의 prop 스키마와 포트/롤을 모두 받는다. 본문에 쓸 수 있는 항목은 종류에 따라 다르다.

| 항목 | 컴포넌트 인스턴스 | 커넥터 인스턴스 |
|---|---|---|
| `desc`, `caption` | O | O |
| `prop key = value` | O | O |
| `port` 추가 / override | O | X |
| `role` 추가 / override | X | O |
| `bind` | O | X |
| 하위 인스턴스, `attach`, 인라인 커넥터 | O | X |

허용되지 않는 항목은 `E_ELEMENT_KIND`이다. `desc`를 여러 번 쓰면 개행으로 이어 붙인다. 인스턴스에는 `styles`를 둘 수 없다. 스타일은 타입이 정하고, 범례도 타입을 기준으로 만든다.

### 5.4 port / role

```
port api "Public API" {
  desc "외부에 노출되는 REST 엔드포인트"
  prop version = "v2"
}
role publisher initiator [1..*] "Publisher" {
  prop topic: string = "order-events"
}
```

포트는 컴포넌트의 인터페이스이고 롤은 커넥터의 인터페이스다. 둘 다 레이블, `desc`, `prop`을 가질 수 있다.

**방향.** 모든 롤은 `initiator`나 `responder` 중 하나를 반드시 가지며, 빠지면 `E_ROLE_DIR_MISSING`이다. `initiator`는 상호작용을 시작하는 쪽(caller, publisher, producer, client)이고, `responder`는 받는 쪽(callee, subscriber, consumer, server)이다. 포트에는 방향이 없다. 포트가 어느 쪽으로 흐르는지는 그 포트에 붙은 롤이 정한다.

**multiplicity.** 롤에 붙을 수 있는 포트 수를 정한다. 생략하면 `[0..1]`이다.

| 표기 | 의미 |
|---|---|
| `[n]` | 정확히 n개 |
| `[n..m]` | n개 이상 m개 이하 |
| `[n..*]` | n개 이상 |
| `[*]` | `[0..*]` |

`n > m`이거나 상한이 0이면 `E_MULT_INVALID`이다. 롤 하나에 둘 이상의 포트가 붙으면 하나의 롤로 그리고, attachment 선은 junction에서 모인 뒤 롤로 들어간다(7장).

**override.** 인스턴스가 타입에 있는 이름으로 포트나 롤을 다시 선언하면, 새로 만드는 것이 아니라 상속받은 것을 고친다. 레이블과 `desc`는 교체되고 `prop` 값은 합쳐진다. 롤을 override할 때는 방향과 multiplicity를 생략할 수 있으며(타입의 값을 따른다), 쓴다면 타입과 같아야 한다(`E_ROLE_OVERRIDE`). 방향과 multiplicity는 타입이 정하는 계약이기 때문이다. 포트/롤을 제거하는 문법은 없다.

인스턴스가 새로 추가하는 롤은 타입 유무와 상관없이 방향을 반드시 써야 한다.

### 5.5 prop

```
prop runtime: string = "Go"         // 값 타입 선언 + 기본값
prop owner: string                  // 기본값 없음 = 미설정
prop replicas = 1                   // 값 타입 생략: 리터럴로 추론 (number)
prop tier: enum("gold", "silver")   // enum(string)
prop qos: enum(0, 1, 2) = 1         // enum(int)
```

**타입(컴포넌트 타입, 커넥터 타입, 그 안의 포트/롤)에서**는 `prop`이 스키마 선언이다. `: 값타입`을 쓰면 그 타입으로 선언하고, `= 값`만 쓰면 리터럴로 값 타입을 추론하며 그 값이 기본값이 된다. 한 소유자 안에서 같은 키를 두 번 선언하면 `E_DUP_NAME`이다.

**인스턴스(와 그 안의 포트/롤, 인라인 커넥터 블록)에서**는 `prop key = value`만 쓸 수 있다. 타입에 선언된 키면 값을 지정하고, 없는 키면 ad-hoc prop을 추가한다. ad-hoc prop의 값 타입은 리터럴로 추론하므로 string과 number만 가능하다. 인스턴스에서 `prop key: 값타입`을 쓰면 `E_PROP_DECL_IN_INSTANCE`이다. 같은 키를 여러 번 지정하면 마지막 값을 쓴다.

**값 검사.**

- `string`에는 문자열, `number`에는 숫자만 쓸 수 있다. 어긋나면 `E_PROP_TYPE`.
- `enum`은 멤버가 하나 이상이어야 하고, 전부 문자열이거나 전부 정수여야 하며, 중복이 없어야 한다. 어기면 `E_ENUM_INVALID`.
- `enum` 값과 기본값은 멤버 중 하나여야 한다. 아니면 `E_ENUM_VALUE`.

**해석 순서.** prop 값은 인스턴스가 지정한 값 → 타입의 기본값 → 미설정 순으로 정한다. 미설정 prop은 화면에 표시하지 않는다.

키는 식별자나 문자열이다. 맨 식별자는 값으로 쓸 수 없다(`prop runtime = Go`는 오류이므로 `"Go"`로 쓴다).

### 5.6 caption

```
caption "pub/sub · {broker}"
```

박스에 붙는 한 줄짜리 보조 텍스트다. 툴팁이나 인스펙터에 보이는 긴 설명인 `desc`와는 역할이 다르다. 타입에 쓰면 기본값이 되고, 인스턴스(인라인 커넥터 블록 포함)에 쓰면 그 값으로 덮어쓴다. 여러 번 쓰면 마지막 값을 쓴다.

`{key}`는 같은 요소에서 해석이 끝난 prop 값으로 치환한다. 값이 없으면 `{key}`를 그대로 두고 `W_CAPTION_PROP` 경고를 낸다. 중괄호 자체는 `{{`, `}}`로 쓴다.

`desc`, 레이블, `caption`은 항상 텍스트로 렌더링되며 HTML로 해석되지 않는다.

### 5.7 styles

```
styles { fill: "#E8F0FE"  stroke: "#1A73E8"  strokeWidth: 1.5  dash: dashed }
```

타입에서만 쓸 수 있다. 여러 번 쓰면 합치고, 같은 속성은 뒤의 값이 이긴다.

| 속성 | 값 | 적용 대상 |
|---|---|---|
| `fill` | CSS 색상 문자열 | 박스 배경 |
| `stroke` | CSS 색상 문자열 | 박스 테두리. 커넥터는 attachment 선 포함 |
| `strokeWidth` | 숫자 | 위와 같음 |
| `dash` | `solid`(기본), `dashed`, `dotted` | 위와 같음 |

모양은 표기법이 정하므로 스타일 속성이 아니다(current는 사각형과 pill, schematic은 사각형과 모서리 깎인 다각형). 커넥터 타입의 `stroke`, `strokeWidth`, `dash`는 커넥터 테두리뿐 아니라 그 커넥터의 attachment 선에도 적용된다. 그래서 schematic에서 비동기 커넥터의 net이 점선이 된다. 포트와 롤 기호의 색은 표기법이 정한다.

속성 값은 문자열, 숫자, 또는 맨 식별자(`dash: dashed`)다. 맨 식별자는 문자열로 저장된다. `#`은 토큰이 아니므로 색상 코드는 따옴표로 감싼다. 색상은 `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, CSS 이름 색상(`transparent`, `currentcolor` 포함), 쉼표 형식의 `rgb()`/`rgba()`, `hsl()`/`hsla()`를 받는다. 알 수 없는 속성은 `W_UNKNOWN_STYLE_PROP`, 잘못된 값은 `W_INVALID_STYLE_VALUE` 경고를 내고 무시한다.

### 5.8 attach

```
attach Owner.port -- conn.role
attach A.p, B.q -- bus.publisher
```

포트와 롤을 연결한다. `--` 왼쪽은 컴포넌트의 포트(쉼표로 여러 개를 쓸 수 있다)이고, 오른쪽은 커넥터의 롤이다. 여러 포트를 쓴 문장은 포트마다 `attach`를 하나씩 쓴 것과 같다. 양쪽 소유자는 모두 현재 스코프의 **직계 자식**이어야 한다. 최상위의 `attach`는 최상위 인스턴스를, 컴포넌트 본문의 `attach`는 그 컴포넌트의 직계 자식을 가리킨다.

- 한 포트에는 여러 롤을 붙일 수 있다. initiator 롤과 responder 롤에 동시에 붙어도 된다.
- 한 롤에 붙은 포트 수가 multiplicity 상한을 넘으면, 넘게 만든 `attach`에 `E_MULT_MAX`를 낸다.
- 모든 연결을 해석한 뒤 하한에 못 미치는 롤에는 `W_MULT_MIN`을 낸다.
- 똑같은 포트-롤 쌍을 다시 쓰면 `W_DUP_ATTACH`를 내고 하나로 합친다.

### 5.9 bind

```
OrderSvc : Service {
  port api
  OrderAPI : Handler { port api }
  bind api -> OrderAPI.api
}
```

composite 컴포넌트의 포트를 하위 컴포넌트의 포트에 위임한다. 왼쪽은 `bind`를 쓴 컴포넌트 자신의 포트 이름이고, 오른쪽은 그 컴포넌트의 직계 자식 컴포넌트의 포트다. 계층 경계를 넘는 연결은 `bind`로만 표현한다. 한 포트를 여러 내부 포트에 위임할 수 있다. 똑같은 바인딩을 다시 쓰면 `W_DUP_BIND`를 내고 하나로 합친다.

### 5.10 인라인 커넥터

```
A.p -[name : Type "Label" (r1, r2)]-> B.q { caption "..."  prop k = v }
```

롤이 2개인 커넥터를 한 줄로 만들고 연결하는 축약 문법이다. `-[ ... ]->`의 화살표가 방향을 나타낸다. **왼쪽 포트는 initiator 롤, 오른쪽 포트는 responder 롤에 붙는다.**

**타입 없는 인라인**(`-[name]->`)은 다음과 같다.

```
name : connector "Label" {
  role r1 initiator
  role r2 responder
}
attach A.p -- name.r1
attach B.q -- name.r2
```

롤 이름을 생략하면 `a`, `b`를 쓴다.

**타입 있는 인라인**(`-[name : Type]->`)은 타입의 롤을 쓴다. 타입은 롤을 정확히 2개 가져야 하고(아니면 `E_INLINE_ARITY`), 그중 하나는 initiator, 하나는 responder여야 한다. initiator 롤이 왼쪽, responder 롤이 오른쪽에 붙는다. 괄호로 롤 이름을 쓸 수도 있는데, 그 경우 타입에 있는 이름이어야 하고 순서가 (initiator, responder)여야 한다. 하나라도 맞지 않으면 `E_INLINE_ROLES`이다. 두 롤의 방향이 같은 커넥터(peer 형태)는 인라인으로 쓸 수 없으므로 인스턴스 선언과 `attach`로 쓴다.

- 커넥터는 현재 스코프에 만들어지고, 양 끝은 현재 스코프의 직계 자식 컴포넌트여야 한다.
- 같은 스코프에 이미 있는 이름이면 `E_DUP_NAME`이다. 기존 커넥터에 연결하려면 `attach`를 쓴다.
- 뒤의 `{ ... }` 블록에는 `desc`, `caption`, `prop`만 쓸 수 있다.

## 6. 이름, 스코프, 경로 ID

- **타입 이름 공간**: 최상위 하나다. 컴포넌트 타입과 커넥터 타입이 공유하며, 중복되면 `E_DUP_NAME`이다. 타입은 어느 깊이에서든 이름으로 참조할 수 있다. 정의되지 않은 타입을 참조하면 `E_UNKNOWN_TYPE`이다.
- **인스턴스 이름 공간**: 같은 부모 아래의 컴포넌트 인스턴스, 커넥터 인스턴스, 인라인 커넥터가 하나의 이름 공간을 공유하며, 중복되면 `E_DUP_NAME`이다. 타입 이름 공간과는 분리되어 있어서, 타입과 인스턴스가 같은 이름을 가져도 된다.
- 한 소유자 안에서 포트/롤 이름이 중복되면 `E_DUP_NAME`이다. 인라인 커넥터의 `(x, x)`도 마찬가지다. 단, 상속받은 이름으로 선언하는 것은 override다(5.4).
- 참조는 모든 요소를 등록한 뒤에 해석하므로 선언 순서와 무관하다. 아래쪽에서 선언한 요소를 위쪽의 `attach`에서 참조해도 된다.
- 참조 대상 이름이 다른 스코프에는 있지만 현재 스코프의 직계 자식이 아니면 `E_SCOPE`, 어디에도 없으면 `E_UNRESOLVED_REF`이다. 포트 자리에 롤을 쓰거나 롤 자리에 포트를 쓴 경우도 `E_UNRESOLVED_REF`이다.

View는 구조 요소를 계층 경로 ID로 참조한다. 경로 ID는 인스턴스 이름으로 만들고, 타입은 View에 나타나지 않으므로 ID가 없다. 인스턴스 이름을 바꾸면 ID가 바뀌어 기존 View 엔트리가 orphan이 되지만, 인스턴스의 타입을 바꾸는 것은 ID에 영향을 주지 않는다.

| 대상 | 형태 | 예 |
|---|---|---|
| 컴포넌트 / 커넥터 인스턴스 | 조상 컴포넌트 이름을 `/`로 연결 | `OrderSvc`, `OrderSvc/OrderCore`, `OrderSvc/C9` |
| 포트 / 롤 | 소유자 경로 + `.` + 이름 | `OrderSvc.api`, `OrderSvc/OrderCore.db`, `C6.publisher` |

## 7. 렌더링과 ELK 변환

### 표시 규칙

| 화면 요소 | 원천 |
|---|---|
| 컴포넌트 제목 | 인스턴스 레이블. 없으면 이름 |
| stereotype (current `«service»`, schematic `SERVICE`) | 타입 레이블. 없으면 타입 이름. 타입 없는 composite는 `composite`, 그 밖의 타입 없는 인스턴스는 생략 |
| 커넥터 헤더 `C1 · HTTPS` | 인스턴스 레이블이나 이름 · 타입 레이블. 타입이 없으면 앞부분만 |
| schematic 커넥터 태그 (`PUB/SUB · KAFKA`) | `caption`. 대문자 변환은 렌더러가 한다 |
| current의 `caption` | 툴팁 |
| 포트 / 롤 이름 | 레이블. 없으면 이름 |
| 롤 이름 옆 `×N` | 그 롤에 실제로 붙은 attachment 수(N ≥ 2일 때) |
| junction 점 | ELK가 돌려준 `junctionPoints` |
| 색, 선 | 타입 `styles` |

### ELK 입력

옵션은 DSL로 정하지 않는다. `elk.direction`만 아래 규칙으로 고르고 나머지는 고정값이다.

| 옵션 | 값 |
|---|---|
| `elk.algorithm` | `layered` |
| `elk.direction` | `RIGHT`. 그 결과가 2:1보다 넓으면 `DOWN` |
| `elk.edgeRouting` | `ORTHOGONAL` |
| `elk.hierarchyHandling` | `INCLUDE_CHILDREN` |
| `elk.portConstraints` | `FREE` |
| `elk.layered.cycleBreaking.strategy` | `DEPTH_FIRST`. root와 각 composite 노드에 준다 |
| `elk.layered.nodePlacement.bk.fixedAlignment` | `BALANCED`. root와 각 composite 노드에 준다 |
| `elk.padding` (root) | 네 면 모두 24 (SVG 여백과 같은 값) |

방향은 다음과 같이 고른다. 먼저 `RIGHT`로 배치해 root의 width·height(패딩 포함)를 본다. width > height × 2면 `DOWN`(위에서 아래로)으로 다시 배치한 결과를 쓰고, `DOWN` 결과의 비율은 따지지 않는다. 그 밖에는(정확히 2:1 포함) `RIGHT` 결과를 그대로 쓴다. 방향은 테마와 무관해 라이트, 다크, 내보내기의 배치가 같다.

바깥에서 들어오는 연결이 없는 순환은 그 안에서 먼저 선언한 노드에서 시작한다. 엣지로 배치하는 커넥터는 시작점이 되지 않고, 순환을 닫는 커넥터는 흐름을 거슬러 두 컴포넌트 사이에 놓인다. composite 안의 순환도 같다.

노드는 연결된 노드들의 가운데에 오도록 놓는다(`BALANCED`). ELK 기본값은 선을 곧게 펴는 쪽을 우선해서 부모가 한쪽 자식 위로 쏠린다. 대신 선이 꺾이는 곳은 늘어난다.

그래프는 다음과 같이 만든다.

- 컴포넌트 인스턴스는 노드다. composite는 하위 인스턴스를 자식으로 가진 노드다.
- 두 포트를 잇는 커넥터는 노드가 아니라 포트 → 포트 엣지 하나다. 롤이 정확히 2개이고, 롤마다 attachment가 1개이며, 양 끝이 서로 다른 컴포넌트인 경우다. 엣지는 initiator 쪽에서 responder 쪽으로 향하고, 두 롤의 방향이 같으면 롤 선언 순서를 따른다. pill과 두 롤이 들어갈 자리는 엣지 가운데의 inline 라벨로 잡는다. 배치가 끝나면 라벨 자리에 pill과 롤을 놓고 엣지를 attachment 선 두 개로 나누므로, 그림의 표기는 노드일 때와 같다.
- 그 밖의 커넥터(롤이 3개 이상, 한 롤에 attachment가 여럿, 연결이 덜 된 것, 한 컴포넌트에 양 끝이 붙은 것)는 노드다.
- 포트와 노드인 커넥터의 롤은 소유 노드의 ELK 포트다.
- 노드인 커넥터의 attachment는 엣지이고 방향은 롤이 정한다. **initiator 롤이면 포트 → 롤, responder 롤이면 롤 → 포트**다. 그래서 그래프는 initiator 컴포넌트 → 커넥터 → responder 컴포넌트 방향으로 흐른다.
- `bind`는 composite의 hierarchical port와 내부 포트 사이의 엣지다. 바깥 포트의 바깥쪽 attachment가 모두 responder 롤이면 바깥 → 안쪽, 모두 initiator 롤이면 안쪽 → 바깥이다. 바깥 포트에 attachment가 없거나 두 방향이 섞여 있으면 내부 포트의 attachment로 같은 판단을 하고, 그래도 정해지지 않으면 바깥 → 안쪽으로 둔다.

`portConstraints`를 `FREE`로 두면 ELK가 엣지 방향을 보고 포트 면을 고른다. 들어오는 엣지만 있는 포트는 `RIGHT`에서 WEST, `DOWN`에서 NORTH에 붙고, 나가는 엣지만 있는 포트는 `RIGHT`에서 EAST, `DOWN`에서 SOUTH에 붙는다. `FIXED_SIDE`나 `FIXED_ORDER`는 모든 포트에 `port.side`(와 `port.index`)를 지정해야 하므로 쓰지 않는다.

## 8. 진단 코드

진단은 `{ severity, code, message, from, to }` 형태이며 메시지는 영어다. 오류가 하나라도 있으면 모델을 만들지 않고, 화면에는 마지막으로 성공한 결과가 남는다. 경고만 있으면 모델을 정상적으로 만든다.

| 코드 | 심각도 | 단계 | 의미 |
|---|---|---|---|
| `E_UNKNOWN_CHAR` | error | 렉서 | 알 수 없는 문자 |
| `E_UNTERMINATED_STRING` | error | 렉서 | 닫히지 않은 문자열 |
| `E_UNTERMINATED_COMMENT` | error | 렉서 | 닫히지 않은 블록 주석 |
| `E_BAD_ESCAPE` | error | 렉서 | 지원하지 않는 이스케이프 |
| `E_SYNTAX` | error | 파서 | 문법 오류 |
| `E_RESERVED_NAME` | error | 파서 | 예약어를 이름이나 키로 사용 |
| `E_MAX_DEPTH` | error | 파서 | 중첩이 너무 깊음 |
| `E_NESTED_TYPE` | error | 파서 | 최상위가 아닌 곳에서 타입 선언 |
| `E_ROLE_DIR_MISSING` | error | 파서 | 롤 방향 누락 |
| `E_DUP_NAME` | error | 모델 | 타입, 인스턴스, 포트/롤, prop 선언의 이름 중복 |
| `E_UNKNOWN_TYPE` | error | 모델 | 정의되지 않은 타입 참조 |
| `E_ELEMENT_KIND` | error | 모델 | 종류에 맞지 않는 항목. 예: 컴포넌트 타입/인스턴스의 role, 커넥터 타입/인스턴스의 port·bind·하위 요소, 인라인에 컴포넌트 타입 사용 |
| `E_UNRESOLVED_REF` | error | 모델 | 참조를 찾을 수 없거나 종류가 맞지 않음 |
| `E_SCOPE` | error | 모델 | 현재 스코프의 직계 자식이 아닌 요소 참조 |
| `E_ROLE_OVERRIDE` | error | 모델 | override한 롤의 방향이나 multiplicity가 타입과 다름 |
| `E_PROP_DECL_IN_INSTANCE` | error | 모델 | 인스턴스 쪽에서 `prop key: 값타입` 사용 |
| `E_PROP_TYPE` | error | 모델 | 값이나 기본값이 선언된 값 타입과 다름 |
| `E_ENUM_INVALID` | error | 모델 | 빈 enum, 문자열/정수 혼합, 정수가 아닌 숫자, 중복 멤버 |
| `E_ENUM_VALUE` | error | 모델 | enum 멤버가 아닌 값이나 기본값 |
| `E_MULT_INVALID` | error | 모델 | 하한이 상한보다 크거나 상한이 0 |
| `E_MULT_MAX` | error | 모델 | 롤에 붙은 포트 수가 상한 초과 |
| `E_INLINE_ARITY` | error | 모델 | 타입 있는 인라인의 타입이 롤을 정확히 2개 갖지 않음 |
| `E_INLINE_ROLES` | error | 모델 | 타입의 두 롤이 initiator 하나·responder 하나가 아니거나, 괄호의 롤 이름이 타입에 없거나 순서가 맞지 않음 |
| `W_MULT_MIN` | warning | 모델 | 롤에 붙은 포트 수가 하한 미달 |
| `W_CAPTION_PROP` | warning | 모델 | `caption`의 `{key}`에 해당하는 prop 값이 없음 |
| `W_UNKNOWN_STYLE_PROP` | warning | 모델 | 알 수 없는 스타일 속성 |
| `W_INVALID_STYLE_VALUE` | warning | 모델 | 잘못된 스타일 속성 값 |
| `W_DUP_ATTACH` | warning | 모델 | 중복된 포트-롤 연결 |
| `W_DUP_BIND` | warning | 모델 | 중복된 바인딩 |

파서는 오류가 난 문장을 건너뛰고 다음 문장 시작이나 블록의 `}`에서 다시 시작한다. 그래서 문장 하나에는 오류 하나만 보고하고 나머지 문장은 계속 분석한다. 문법 오류가 있어도 복구된 부분으로 이름 해석까지 진행하므로, 문법 오류와 참조 오류를 한 번에 볼 수 있다.
