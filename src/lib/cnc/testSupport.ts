import type { SourcePosition } from "../syntax";
import type { CncParseResult } from "./model";

/** Test support only; no entry imports this. `parseCnc` always fills every field that `Diagnostic` leaves optional. */
export type Pos = { line: number; column: number };
export type Placed = { code: string; severity: "error" | "warning"; message: string; from: Pos; to: Pos };

function pos(p: SourcePosition | undefined, what: string): Pos {
  if (p?.column === undefined) throw new Error(`diagnostic without ${what}`);
  return { line: p.line, column: p.column };
}

/** The result's diagnostics with `code`, `from` and `to` guaranteed, so a test can read them without narrowing. */
export function placed(result: CncParseResult): Placed[] {
  return result.diagnostics.map((d) => {
    if (d.code === undefined) throw new Error("diagnostic without a code");
    return { code: d.code, severity: d.severity, message: d.message, from: pos(d.from, "from"), to: pos(d.to, "to") };
  });
}

/** docs/DSL.md chapter 2, verbatim. */
export const EXAMPLE = `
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
`;
