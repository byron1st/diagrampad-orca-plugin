// @vitest-environment node
import { expect, test } from "vitest";
import { parseCnc } from "./index";
import type { CncComponent, CncConnector, CncModel, CncNode } from "./model";

/** docs/DSL.md chapter 2, verbatim. */
const EXAMPLE = `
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

function parseExample(): CncModel {
  const { model, diagnostics } = parseCnc(EXAMPLE);
  expect(diagnostics).toEqual([]);
  if (!model) throw new Error("expected a model");
  return model;
}

function component(nodes: readonly CncNode[], name: string): CncComponent {
  const n = nodes.find((c) => c.name === name);
  if (n?.kind !== "component") throw new Error(`no component ${name}`);
  return n;
}
function connector(nodes: readonly CncNode[], name: string): CncConnector {
  const n = nodes.find((c) => c.name === name);
  if (n?.kind !== "connector") throw new Error(`no connector ${name}`);
  return n;
}

test("the DSL example parses without diagnostics and has the expected shape", () => {
  const model = parseExample();
  const components = model.children.filter((c) => c.kind === "component").map((c) => c.name);
  expect(components).toEqual(["WebClient", "Gateway", "AuthSvc", "OrderSvc", "OrderDB", "PaymentSvc", "NotificationSvc", "InventorySvc", "Admin"]);
  const connectors = model.children.filter((c) => c.kind === "connector").map((c) => c.name);
  expect(connectors).toEqual(["C1", "C2", "C3", "C4", "C5", "C6", "C7", "audit"]);
  expect(connector(model.children, "audit").inline).toBe(true);
  expect(connector(model.children, "C6").inline).toBe(false);

  const order = component(model.children, "OrderSvc");
  expect(order.children.map((c) => c.id)).toEqual(["OrderSvc/OrderAPI", "OrderSvc/OrderCore", "OrderSvc/OutboxRelay", "OrderSvc/C8", "OrderSvc/C9"]);
  expect(order.attachments).toEqual([
    { port: "OrderSvc/OrderAPI.cmd", role: "OrderSvc/C8.caller" },
    { port: "OrderSvc/OrderCore.cmd", role: "OrderSvc/C8.callee" },
    { port: "OrderSvc/OrderCore.outbox", role: "OrderSvc/C9.producer" },
    { port: "OrderSvc/OutboxRelay.outbox", role: "OrderSvc/C9.consumer" },
  ]);
  expect(order.bindings).toEqual([
    { outer: "OrderSvc.api", inner: "OrderSvc/OrderAPI.api" },
    { outer: "OrderSvc.db", inner: "OrderSvc/OrderCore.db" },
    { outer: "OrderSvc.pay", inner: "OrderSvc/OrderCore.pay" },
    { outer: "OrderSvc.events", inner: "OrderSvc/OutboxRelay.events" },
  ]);
});

test("C6 has two publisher attachments and a substituted caption", () => {
  const model = parseExample();
  const c6 = connector(model.children, "C6");
  expect(c6.caption).toBe("pub/sub · Kafka");
  expect(c6.header).toBe("C6 · Event Bus");
  expect(c6.style).toEqual({ dash: "dashed" });
  expect(model.attachments.filter((a) => a.role === "C6.publisher")).toEqual([
    { port: "OrderSvc.events", role: "C6.publisher" },
    { port: "PaymentSvc.events", role: "C6.publisher" },
  ]);
  const publisher = c6.roles.find((r) => r.name === "publisher");
  expect(publisher).toMatchObject({ id: "C6.publisher", direction: "initiator", multiplicity: { min: 1, max: null }, attachmentCount: 2 });
  expect(c6.roles.find((r) => r.name === "subscriber")).toMatchObject({ direction: "responder", multiplicity: { min: 0, max: null }, attachmentCount: 2 });
  expect(c6.props).toEqual([
    { key: "broker", value: "Kafka" },
    { key: "qos", value: 1 },
  ]);
});

test("C1 shows the header and caption of its type", () => {
  const c1 = connector(parseExample().children, "C1");
  expect(c1.header).toBe("C1 · HTTPS");
  expect(c1.title).toBe("C1");
  expect(c1.caption).toBe("req/reply");
  expect(c1.typeName).toBe("Https");
});

test("an instance port override changes a prop and keeps the type's label", () => {
  const db = component(parseExample().children, "OrderDB");
  expect(db.ports).toHaveLength(1);
  expect(db.ports[0]).toMatchObject({ id: "OrderDB.sql", title: "SQL", props: [{ key: "pool_size", value: 50 }] });
  expect(db.style).toEqual({ fill: "#E8F0FE", stroke: "#1A73E8" });
  expect(db.stereotype).toBe("datastore");
  expect(db.props).toEqual([{ key: "engine", value: "postgres" }]);
});

test("OrderSvc resolves declared and ad-hoc props in order", () => {
  const order = component(parseExample().children, "OrderSvc");
  expect(order.props).toEqual([
    { key: "runtime", value: "Go" },
    { key: "replicas", value: 3 },
    { key: "slack", value: "#commerce" },
  ]);
  expect(order.title).toBe("Order Service");
  expect(order.stereotype).toBe("service");
  expect(order.desc).toBe("주문 생성과 상태 전이를 담당한다.");
  expect(order.ports.map((p) => p.id)).toEqual(["OrderSvc.api", "OrderSvc.pay", "OrderSvc.db", "OrderSvc.events"]);
  const core = component(order.children, "OrderCore");
  expect(core.id).toBe("OrderSvc/OrderCore");
  expect(core.ports.map((p) => p.id)).toContain("OrderSvc/OrderCore.db");
  expect(connector(order.children, "C9").id).toBe("OrderSvc/C9");
});

test("an untyped component has no stereotype; the untyped inline connector has writer and log roles", () => {
  const model = parseExample();
  const admin = component(model.children, "Admin");
  expect(admin.stereotype).toBeNull();
  expect(admin.typeName).toBeNull();
  expect(admin.title).toBe("Admin Console");
  const audit = connector(model.children, "audit");
  expect(audit.roles.map((r) => [r.name, r.direction])).toEqual([
    ["writer", "initiator"],
    ["log", "responder"],
  ]);
  expect(audit.header).toBe("Audit");
  expect(audit.typeLabel).toBeNull();
  expect(model.attachments).toContainEqual({ port: "Admin.api", role: "audit.writer" });
  expect(model.attachments).toContainEqual({ port: "AuthSvc.verify", role: "audit.log" });
});

test("an untyped composite reads 'composite'", () => {
  const { model } = parseCnc("P : component { C : component }");
  expect(model?.children[0]).toMatchObject({ kind: "component", stereotype: "composite" });
});

test("a type's desc is inherited unless the instance has its own", () => {
  const { model } = parseCnc('component T { desc "type" }\nA : T\nB : T { desc "own" desc "more" }');
  expect(model?.children.map((c) => c.desc)).toEqual(["type", "own\nmore"]);
});
