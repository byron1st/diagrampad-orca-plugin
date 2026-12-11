import { expect, test } from "vitest";
import { plantumlChipText, plantumlIcon, plantumlKind, plantumlTypeName } from "./plantumlType";

const uml = (...body: string[]) => ["@startuml", ...body, "@enduml"].join("\n");

test("reads the @start keyword after comments and blank lines", () => {
  expect(plantumlKind("' title\n\n@startMindmap\n* a\n@endmindmap")).toBe("mindmap");
  expect(plantumlKind("graph TD")).toBeNull();
  // Many diagrams in a row (a long saved list) are all answered, and again from the cache.
  const many = Array.from({ length: 400 }, (_, i) => uml(`class C${i}`));
  expect(many.map(plantumlKind).every((kind) => kind === "class")).toBe(true);
  expect(many.map(plantumlKind).every((kind) => kind === "class")).toBe(true);
  expect(plantumlKind("/'\n@startmindmap in a comment\n'/\n@startuml\nA -> B\n@enduml")).toBe("sequence");
});

test("names @startuml diagrams from their first distinctive line", () => {
  expect(plantumlKind(uml("skinparam x y", "' c", "Alice -> Bob : hi"))).toBe("sequence");
  expect(plantumlKind(uml("actor User", "User -> System"))).toBe("sequence");
  expect(plantumlKind(uml("class A {", "}", "A --> B"))).toBe("class");
  expect(plantumlKind(uml("object o"))).toBe("object");
  expect(plantumlKind(uml("(Login) as UC1"))).toBe("usecase");
  expect(plantumlKind(uml(":User: --> (Login)"))).toBe("usecase");
  expect(plantumlKind(uml("User -> (Login)"))).toBe("usecase");
  expect(plantumlKind(uml("Alice -> Bob : call (x)"))).toBe("sequence");
  expect(plantumlKind(uml("actor User", "User --> (Login)"))).toBe("usecase");
  expect(plantumlKind(uml("database DB", "[API] --> DB"))).toBe("component");
  expect(plantumlKind(uml("entity User {", "}"))).toBe("class");
  expect(plantumlKind(uml("(*) --> \"Step\""))).toBe("activity");
  expect(plantumlKind(uml("Alice -> Bob", "alt ok", "Bob -> Alice", "end"))).toBe("sequence");
  expect(plantumlKind(uml("actor Guest", "package Professional {", "  actor Chef", "}", "usecase Eat"))).toBe("usecase");
  expect(plantumlKind(uml("package model {", "  class User", "}"))).toBe("class");
  expect(plantumlKind(uml("Alice -> Bob : hi", "note right", "  stop", "  (optional)", "end note"))).toBe("sequence");
  expect(plantumlKind(uml("legend", "  start", "endlegend", "title", "  class", "end title", "Alice -> Bob"))).toBe("sequence");
  expect(plantumlKind(uml("note left: stop here", "start", ":a;"))).toBe("activity");
  expect(plantumlKind(uml('note "Shared" as N1', "class Account", "N1 .. Account"))).toBe("class");
  expect(plantumlKind(uml("A -> B", "rnote over A", "  stop", "endrnote"))).toBe("sequence");
  expect(plantumlKind(uml("note as N1", "  interface details here", "end note", "[API] --> [DB]"))).toBe("component");
  expect(plantumlKind(uml("Class Foo", "Participant A"))).toBe("class");
  expect(plantumlKind(uml("Animal <|-- Dog", "Dog --> Owner"))).toBe("class");
  expect(plantumlKind(uml("Car *-- Wheel"))).toBe("class");
  expect(plantumlKind(uml("Shape ..|> Drawable"))).toBe("class");
  expect(plantumlKind(uml("[-> Bob : call [x]"))).toBe("sequence");
  expect(plantumlKind(uml("Participant A", "A -> B"))).toBe("sequence");
  expect(plantumlKind(uml("Title class overview", "Alice -> Bob"))).toBe("sequence");
  expect(plantumlKind(uml("[API] --> [DB]"))).toBe("component");
  expect(plantumlKind(uml("start", ":step;", "stop"))).toBe("activity");
  expect(plantumlKind(uml("[*] --> Idle"))).toBe("state");
  expect(plantumlKind(uml("robust \"Web\" as W"))).toBe("timing");
  expect(plantumlKind(uml("title only"))).toBeNull();
  expect(plantumlKind(uml("/'", "class diagram later", "'/", "/' x '/", "Alice -> Bob"))).toBe("sequence");
  expect(plantumlKind(uml("<style>", "node { BackgroundColor #EEE }", "</style>", "Alice -> Bob"))).toBe("sequence");
});

test("other @start blocks are named by their keyword", () => {
  expect(plantumlKind("@startgantt\n[T] lasts 1 day\n@endgantt")).toBe("gantt");
  expect(plantumlKind("@startjson\n{}\n@endjson")).toBe("json");
  expect(plantumlKind("@startfoo\n@endfoo")).toBeNull();
});

test("chip text, type name and icon", () => {
  const seq = uml("Alice -> Bob");
  expect(plantumlChipText(seq)).toBe("PlantUML · sequence");
  expect(plantumlTypeName(seq)).toBe("PlantUML sequence");
  expect(plantumlIcon(seq)).toBe("sequence");
  expect(plantumlIcon(uml("start"))).toBe("flowchart");
  expect(plantumlIcon("@startmindmap\n* a\n@endmindmap")).toBe("mindmap");
  expect(plantumlChipText(uml())).toBe("PlantUML");
  expect(plantumlTypeName(uml())).toBe("PlantUML");
  expect(plantumlIcon("@startsalt\n{}\n@endsalt")).toBe("unknown");
});
