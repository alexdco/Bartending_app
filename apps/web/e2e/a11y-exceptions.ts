import type { A11yPageId } from "./a11y-pages";

// Spec 0058 AC-7: the only way to skip an axe finding. Each entry names one
// rule, one selector (axe's node target joined with a space), and one fixture
// page, with a written reason. It must stay empty while every finding can be
// fixed instead (AC-11).

export interface A11yException {
  readonly ruleId: string;
  readonly selector: string;
  readonly pageId: A11yPageId;
  readonly reason: string;
}

export const A11Y_EXCEPTIONS: readonly A11yException[] = [];
