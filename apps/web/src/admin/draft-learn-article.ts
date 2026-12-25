import type { LearnCategory } from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";

export interface LearnArticleDraft {
  readonly bodyMarkdown: string;
  readonly summary: string;
}

export type DraftLearnArticleResult =
  | { data: LearnArticleDraft; error: null }
  | { data: null; error: { reason: "failed"; message: string } };

/**
 * Calls the admin only draft-learn-article Edge Function with the browser's
 * admin session (spec 0069 AC-10). Saves nothing; the form fills the body and
 * summary from the reply.
 */
export async function draftLearnArticle(input: {
  readonly title: string;
  readonly category: LearnCategory;
  readonly topic: string;
}): Promise<DraftLearnArticleResult> {
  const { data, error } = await supabase.functions.invoke<unknown>("draft-learn-article", {
    body: input,
  });

  if (error) return { data: null, error: { reason: "failed", message: error.message } };

  const reply = data as { bodyMarkdown?: unknown; summary?: unknown } | null;
  if (typeof reply?.bodyMarkdown !== "string" || typeof reply.summary !== "string") {
    return { data: null, error: { reason: "failed", message: "malformed reply" } };
  }

  return { data: { bodyMarkdown: reply.bodyMarkdown, summary: reply.summary }, error: null };
}
