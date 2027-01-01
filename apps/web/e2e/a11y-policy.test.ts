import { describe, expect, it } from "vitest";
import type { A11yException } from "./a11y-exceptions";
import { A11Y_PAGES } from "./a11y-pages";
import {
  BLOCKING_IMPACTS,
  formatViolations,
  nodeSelector,
  partitionViolations,
  type AxeViolation,
} from "./a11y-policy";

const violation = (
  id: string,
  impact: AxeViolation["impact"],
  targets: readonly (readonly (string | string[])[])[],
): AxeViolation =>
  ({
    id,
    impact,
    help: `${id} help`,
    helpUrl: `https://dequeuniversity.com/rules/axe/${id}`,
    description: "",
    tags: [],
    nodes: targets.map((target) => ({
      target: [...target],
      html: "",
      impact,
      any: [],
      all: [],
      none: [],
    })),
  }) as AxeViolation;

const exception = (overrides: Partial<A11yException> = {}): A11yException => ({
  ruleId: "color-contrast",
  selector: ".a",
  pageId: "home-en",
  reason: "judged false positive",
  ...overrides,
});

describe("nodeSelector", () => {
  it("joins a plain target", () => {
    expect(nodeSelector([".a"])).toBe(".a");
  });

  it("flattens shadow DOM and iframe targets with a space", () => {
    expect(nodeSelector(["iframe", ["my-el", ".inner"]])).toBe("iframe my-el .inner");
  });
});

describe("partitionViolations", () => {
  it("blocks exactly serious and critical", () => {
    expect([...BLOCKING_IMPACTS].sort()).toEqual(["critical", "serious"]);
    const result = partitionViolations(
      [
        violation("a", "critical", [[".a"]]),
        violation("b", "serious", [[".b"]]),
        violation("c", "moderate", [[".c"]]),
        violation("d", "minor", [[".d"]]),
      ],
      [],
      "home-en",
    );
    expect(result.blocking.map((v) => v.id)).toEqual(["a", "b"]);
    expect(result.nonBlocking.map((v) => v.id)).toEqual(["c", "d"]);
    expect(result.excepted).toEqual([]);
  });

  it("excepts a node only when rule, selector, and page all match", () => {
    const scan = [violation("color-contrast", "serious", [[".a"], [".b"]])];
    const result = partitionViolations(scan, [exception()], "home-en");
    expect(result.blocking[0]?.nodes.map((n) => n.target)).toEqual([[".b"]]);
    expect(result.excepted[0]?.nodes.map((n) => n.target)).toEqual([[".a"]]);
  });

  it.each([
    ["another rule", { ruleId: "button-name" }],
    ["another selector", { selector: ".z" }],
    ["another page", { pageId: "recipe-en" as const }],
  ])("keeps the node blocking for %s", (_label, overrides) => {
    const scan = [violation("color-contrast", "serious", [[".a"]])];
    const result = partitionViolations(scan, [exception(overrides)], "home-en");
    expect(result.blocking).toHaveLength(1);
    expect(result.excepted).toEqual([]);
  });

  it("drops a violation from blocking once every node is excepted", () => {
    const scan = [violation("color-contrast", "serious", [[".a"]])];
    const result = partitionViolations(scan, [exception()], "home-en");
    expect(result.blocking).toEqual([]);
    expect(result.excepted).toHaveLength(1);
  });

  it("treats a missing impact as non blocking", () => {
    const result = partitionViolations([violation("x", null, [[".x"]])], [], "home-en");
    expect(result.blocking).toEqual([]);
    expect(result.nonBlocking).toHaveLength(1);
  });
});

describe("formatViolations", () => {
  it("names rule, impact, help, every selector, help URL, path, and variant", () => {
    const message = formatViolations(
      [violation("button-name", "critical", [["header button"], ["nav button"]])],
      "/en",
      "phone-dark",
    );
    expect(message).toContain("/en [phone-dark]");
    expect(message).toContain("button-name (critical): button-name help");
    expect(message).toContain("header button");
    expect(message).toContain("nav button");
    expect(message).toContain("https://dequeuniversity.com/rules/axe/button-name");
  });
});

describe("A11Y_PAGES", () => {
  it("has 15 entries with unique ids", () => {
    const ids = A11Y_PAGES.map((p) => p.id);
    expect(ids).toHaveLength(15);
    expect(new Set(ids).size).toBe(15);
  });

  it("only uses text ready signals on en pages", () => {
    const offenders = A11Y_PAGES.filter((p) => "ready" in p && p.ready.kind === "text").filter(
      (p) => p.locale !== "en",
    );
    expect(offenders).toEqual([]);
  });
});
