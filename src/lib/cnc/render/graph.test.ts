import type { ElkExtendedEdge, ElkNode } from "elkjs/lib/elk-api";
import { expect, test } from "vitest";
import { ROOT_OPTIONS, buildElkGraph, isBindEdge } from "./graph";
import { allNodes, bindFlows, findNode, flows, measure, modelOf } from "./testSupport";
import { SIZES } from "./theme";
import { EXAMPLE } from "../testSupport";

// AC-2: the ELK graph of DSL chapter 7 for the chapter 2 example (built only; no layout runs here).
const graph = buildElkGraph(modelOf(EXAMPLE), measure);

const find = findNode;
const attachments = (edges: ElkExtendedEdge[] | undefined): ElkExtendedEdge[] => (edges ?? []).filter((e) => !isBindEdge(e));
/** The minimum size ELK is asked to keep: leaves are sized by ELK from their ports, never below this. */
const minimum = (node: ElkNode): number[] => (node.layoutOptions?.["elk.nodeSize.minimum"]?.match(/[\d.]+/g) ?? []).map(Number);

test("the root carries the five fixed options of DSL 7 (plus absolute coordinates)", () => {
  expect(graph.layoutOptions).toMatchObject({
    "elk.algorithm": "layered",
    "elk.direction": "RIGHT",
    "elk.edgeRouting": "ORTHOGONAL",
    "elk.hierarchyHandling": "INCLUDE_CHILDREN",
    "elk.portConstraints": "FREE",
  });
  expect(graph.layoutOptions).toEqual(ROOT_OPTIONS);
});

test("nodes, ports and composite children", () => {
  const nodes = allNodes(graph).slice(1);
  expect(nodes.map((n) => n.id).sort()).toEqual(
    [
      "WebClient", "Gateway", "AuthSvc", "OrderSvc", "OrderSvc/OrderAPI", "OrderSvc/OrderCore", "OrderSvc/OutboxRelay", "OrderSvc/C8", "OrderSvc/C9",
      "OrderDB", "PaymentSvc", "NotificationSvc", "InventorySvc", "Admin", "C1", "C2", "C3", "C4", "C5", "C6", "C7", "audit",
    ].sort(),
  );
  expect(find(graph, "OrderSvc").children?.map((n) => n.id)).toEqual(["OrderSvc/OrderAPI", "OrderSvc/OrderCore", "OrderSvc/OutboxRelay", "OrderSvc/C8", "OrderSvc/C9"]);
  expect(find(graph, "OrderSvc").width).toBeUndefined();
  expect(find(graph, "Gateway").ports?.map((p) => p.id)).toEqual(["Gateway.tokens", "Gateway.public", "Gateway.orders", "Gateway.auth"]);
  expect(find(graph, "OrderDB").ports?.map((p) => p.id)).toEqual(["OrderDB.sql"]);
  expect(find(graph, "C7").ports?.map((p) => p.id)).toEqual(["C7.client", "C7.auth_server", "C7.resource_server"]);
  const ids = nodes.flatMap((n) => [n.id, ...(n.ports ?? []).map((p) => p.id)]);
  expect(new Set(ids).size).toBe(ids.length);
});

test("23 attachment edges (17 in the original chart + the 2 of audit at the top level, 4 in OrderSvc), directed by the role", () => {
  const order = find(graph, "OrderSvc");
  expect(attachments(graph.edges)).toHaveLength(17 + 2);
  expect(attachments(order.edges)).toHaveLength(4);
  expect(attachments(graph.edges).length + attachments(order.edges).length).toBe(23);
  const top = flows(graph.edges);
  expect(top).toContain("Gateway.orders -> C2.caller");
  expect(top).toContain("C2.callee -> OrderSvc.api");
  expect(top).toContain("C6.subscriber -> NotificationSvc.events");
  expect(top).toContain("OrderSvc.events -> C6.publisher");
  expect(top).toContain("Admin.api -> audit.writer");
  expect(top).toContain("audit.log -> AuthSvc.verify");
  expect(flows(attachments(order.edges))).toEqual([
    "OrderSvc/OrderAPI.cmd -> OrderSvc/C8.caller",
    "OrderSvc/C8.callee -> OrderSvc/OrderCore.cmd",
    "OrderSvc/OrderCore.outbox -> OrderSvc/C9.producer",
    "OrderSvc/C9.consumer -> OrderSvc/OutboxRelay.outbox",
  ]);
});

test("four bind edges in the composite's own edge list, directed by DSL 7", () => {
  expect(bindFlows(graph, "OrderSvc")).toEqual([
    "OrderSvc.api -> OrderSvc/OrderAPI.api",
    "OrderSvc/OrderCore.db -> OrderSvc.db",
    "OrderSvc/OrderCore.pay -> OrderSvc.pay",
    "OrderSvc/OutboxRelay.events -> OrderSvc.events",
  ]);
  expect(graph.edges?.some(isBindEdge)).toBe(false);
});

test("a role shared by two attachments is labelled with ×N, and boxes are measured to fit their text", () => {
  const c6 = find(graph, "C6");
  expect(c6.ports?.map((p) => p.labels?.[0]?.text)).toEqual(["publisher ×2", "subscriber ×2"]);
  expect(minimum(c6)[0]).toBeGreaterThanOrEqual(Math.ceil(measure("C6 · Event Bus", { font: "mono", size: 11, weight: 600, italic: false })));
  expect(minimum(c6)[1]).toBe(SIZES.connectorHeight);
  const wide = buildElkGraph(modelOf('component T\nA : T "A very long component title that cannot fit in 150px"'), measure);
  expect(minimum(find(wide, "A"))[0]).toBeGreaterThan(SIZES.componentWidth);
  expect(minimum(find(graph, "Gateway"))).toEqual([SIZES.componentWidth, SIZES.componentHeight]);
});
