import type AxeBuilder from "@axe-core/playwright";
import type { A11yException } from "./a11y-exceptions";

// Spec 0058: the pass or fail rules for one axe scan, kept pure (no I/O, and
// axe types through `import type` only) so vitest can test them beside this
// file.

type AxeResults = Awaited<ReturnType<AxeBuilder["analyze"]>>;
export type AxeViolation = AxeResults["violations"][number];
type AxeNode = AxeViolation["nodes"][number];

/** WCAG 2.0, 2.1, and 2.2 level A and AA rules only (AC-4). */
export const A11Y_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] as const;

/** Only these impacts fail a scan; moderate and minor are reported (AC-4). */
export const BLOCKING_IMPACTS: ReadonlySet<string> = new Set(["serious", "critical"]);

export interface PartitionedViolations {
  readonly blocking: readonly AxeViolation[];
  readonly nonBlocking: readonly AxeViolation[];
  readonly excepted: readonly AxeViolation[];
}

/**
 * axe's `node.target` nests arrays for shadow DOM and iframes; flattened and
 * joined with a space it is the selector an exception names.
 */
export const nodeSelector = (target: AxeNode["target"]): string => target.flat(Infinity).join(" ");

const isExcepted = (
  exceptions: readonly A11yException[],
  pageId: string,
  ruleId: string,
  node: AxeNode,
): boolean =>
  exceptions.some(
    (e) => e.pageId === pageId && e.ruleId === ruleId && e.selector === nodeSelector(node.target),
  );

const withNodes = (violation: AxeViolation, nodes: readonly AxeNode[]): AxeViolation => ({
  ...violation,
  nodes: [...nodes],
});

/**
 * Splits a scan's violations. An exception removes only the nodes matching its
 * rule id, selector, and page id all at once (AC-7), so a rule is never turned
 * off for a whole page or every element.
 */
export function partitionViolations(
  violations: readonly AxeViolation[],
  exceptions: readonly A11yException[],
  pageId: string,
): PartitionedViolations {
  const split = violations.map((violation) => {
    const excepted = violation.nodes.filter((n) => isExcepted(exceptions, pageId, violation.id, n));
    const kept = violation.nodes.filter((n) => !isExcepted(exceptions, pageId, violation.id, n));
    return {
      kept: kept.length > 0 ? withNodes(violation, kept) : null,
      excepted: excepted.length > 0 ? withNodes(violation, excepted) : null,
    };
  });
  const kept = split.flatMap((s) => (s.kept ? [s.kept] : []));
  return {
    blocking: kept.filter((v) => BLOCKING_IMPACTS.has(v.impact ?? "")),
    nonBlocking: kept.filter((v) => !BLOCKING_IMPACTS.has(v.impact ?? "")),
    excepted: split.flatMap((s) => (s.excepted ? [s.excepted] : [])),
  };
}

const formatOne = (v: AxeViolation): string =>
  [
    `- ${v.id} (${v.impact ?? "unknown impact"}): ${v.help}`,
    ...v.nodes.map((n) => `    ${nodeSelector(n.target)}`),
    `    ${v.helpUrl}`,
  ].join("\n");

/** The failure message: rule, impact, help, every selector, help URL, page, variant (AC-5). */
export function formatViolations(
  violations: readonly AxeViolation[],
  path: string,
  variant: string,
): string {
  const heading = `${violations.length} serious or critical accessibility violation(s) on ${path} [${variant}]:`;
  return [heading, ...violations.map(formatOne)].join("\n");
}
