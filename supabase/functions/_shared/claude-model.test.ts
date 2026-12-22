import { describe, expect, it } from "vitest";
import { CLAUDE_HAIKU_MODEL as SHARED_CLAUDE_HAIKU_MODEL } from "../../../packages/shared/src/claudeModel";
import { CLAUDE_HAIKU_MODEL } from "./claude-model";

describe("CLAUDE_HAIKU_MODEL", () => {
  it("keeps the Edge Function hand copy in step with packages/shared", () => {
    expect(CLAUDE_HAIKU_MODEL).toBe(SHARED_CLAUDE_HAIKU_MODEL);
  });
});
