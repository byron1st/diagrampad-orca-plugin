import type { FileKind } from "../doc/blocks";
import type { SaveRequest, SaveResult } from "../lib/exportActions";
import "./devTheme.css";
import { DEBOUNCE_MS, type EditorHost, type HostNotice, type Typography } from "./types";

/** Test and manual-check hooks of the in-memory host (vite dev server, Playwright). */
export type DevHooks = {
  getFileText(): string;
  /** An outside write (agent, git). Drops a pending edit as Orca does, reporting the conflict. */
  replaceFromOutside(text: string): void;
  /** Every save dialog request, in order. */
  saved: SaveRequest[];
  /** What the next save dialogs answer; default `saved`. */
  saveResult: SaveResult;
  settings: Record<string, unknown>;
  setTypography(typography: Typography): void;
  /** Number of host.change calls so far. */
  changeCount(): number;
};

declare global {
  interface Window {
    /** Dev host: initial file text (set before the page script runs). */
    __diagramPadDevInitial?: string;
    __diagramPadDevReadOnly?: boolean;
    __diagramPadDevSettings?: Record<string, unknown>;
    __diagramPadDev?: DevHooks;
  }
}

const SAMPLES: Record<FileKind, string> = {
  mermaid: `flowchart TD
  A[Start] --> B{Check}
  B -->|yes| C[Done]
  B -->|no| D[Retry]
  D --> B
`,
  plantuml: `' Sample PlantUML file
@startuml
Alice -> Bob: Hello
Bob --> Alice: Hi
@enduml
`,
  cnc: `// ── 컴포넌트 타입 ──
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
`,
  markdown: `# DiagramPad

\`\`\`mermaid
flowchart LR
  A --> B --> C
\`\`\`

Some text between diagrams.

\`\`\`mermaid
sequenceDiagram
  Alice->>Bob: Hello
  Bob-->>Alice: Hi
\`\`\`

\`\`\`plantuml
@startuml
Alice -> Bob: Hello
@enduml
\`\`\`
`,
};

function applyScheme(dark: boolean): void {
  const classes = document.documentElement.classList;
  classes.toggle("dark", dark);
  classes.toggle("light", !dark);
}

/** In-memory stand-in for Orca: one file, a debounced session without merge, recorded saves, settings in memory. */
export function createDevHost(kind: FileKind): EditorHost {
  const initial = window.__diagramPadDevInitial ?? SAMPLES[kind];
  let fileText = initial;
  let draft: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let changes = 0;
  const replaceHandlers = new Set<(text: string) => void>();
  const noticeHandlers = new Set<(notice: HostNotice) => void>();
  const typographyHandlers = new Set<(typography: Typography) => void>();
  const readOnly = window.__diagramPadDevReadOnly === true;

  const media = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  applyScheme(media?.matches ?? false);
  media?.addEventListener("change", (event) => applyScheme(event.matches));

  const commit = () => {
    clearTimeout(timer);
    if (draft !== null) fileText = draft;
    draft = null;
  };

  const hooks: DevHooks = {
    getFileText: () => fileText,
    replaceFromOutside(text) {
      const conflicted = draft !== null;
      clearTimeout(timer);
      draft = null;
      fileText = text;
      if (conflicted) noticeHandlers.forEach((handler) => handler({ kind: "conflict" }));
      replaceHandlers.forEach((handler) => handler(text));
    },
    saved: [],
    saveResult: "saved",
    settings: { ...window.__diagramPadDevSettings },
    setTypography: (typography) => typographyHandlers.forEach((handler) => handler(typography)),
    changeCount: () => changes,
  };
  window.__diagramPadDev = hooks;

  return {
    initial,
    readOnly,
    change(text) {
      if (readOnly) return;
      changes++;
      draft = text;
      clearTimeout(timer);
      timer = setTimeout(commit, DEBOUNCE_MS);
    },
    flush: async () => commit(),
    onReplace(handler) {
      replaceHandlers.add(handler);
      return () => replaceHandlers.delete(handler);
    },
    onNotice(handler) {
      noticeHandlers.add(handler);
      return () => noticeHandlers.delete(handler);
    },
    async saveAs(request) {
      hooks.saved.push(request);
      return hooks.saveResult;
    },
    readSettings: async () => ({ ...hooks.settings }),
    async writeSetting(key, value) {
      hooks.settings[key] = value;
    },
    readTypography: async () => null,
    onTypography(handler) {
      typographyHandlers.add(handler);
      return () => typographyHandlers.delete(handler);
    },
  };
}
