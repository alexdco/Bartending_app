"use server";

// Admin Learn article writes (spec 0069). These run as server actions, not
// browser calls, because only the server can throw away the cached Learn
// pages (revalidatePath, AC-6). Each action checks the session is a non
// anonymous admin first; RLS is still the real boundary. Expected failures
// come back as { data: null, error }, never thrown.

import { revalidatePath } from "next/cache";
import {
  archiveLearnArticleRow,
  deleteLearnArticleRow,
  insertLearnArticle,
  isAdmin,
  isUuid,
  updateLearnArticle,
  validateLearnArticleInput,
  type AdminLearnArticleError,
  type LearnArticleFormValues,
  type SavedLearnArticle,
} from "@bartendingapp/shared";
import { createSupabaseServerClient } from "@/lib/supabase-server";

type ActionResult<T> = { data: T; error: null } | { data: null; error: AdminLearnArticleError };

const FORBIDDEN = { data: null, error: { reason: "forbidden" } } as const;

async function adminClient() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.is_anonymous) return null;
  return (await isAdmin(supabase, user.id)) ? supabase : null;
}

// One call covers every locale, category, and article page under the Learn
// layout, plus the sitemap (built once at deploy otherwise).
function revalidateLearn(): void {
  revalidatePath("/[locale]/learn", "layout");
  revalidatePath("/sitemap.xml");
}

export interface SaveLearnArticleInput extends LearnArticleFormValues {
  readonly id?: string;
  /** Required with id: the exact updated_at string loaded with the form. */
  readonly expectedUpdatedAt?: string;
  /** Sent only when Draft with AI ran in this form session. */
  readonly sourceTopic?: string;
}

export async function saveLearnArticle(
  input: SaveLearnArticleInput,
): Promise<ActionResult<SavedLearnArticle>> {
  const validated = validateLearnArticleInput(input);
  if (validated.error) return { data: null, error: validated.error };

  const supabase = await adminClient();
  if (!supabase) return FORBIDDEN;

  const sourceTopic = input.sourceTopic?.trim() || undefined;

  if (input.id !== undefined) {
    if (!isUuid(input.id) || !input.expectedUpdatedAt) {
      return {
        data: null,
        error: { reason: "unknown", message: "missing id or expectedUpdatedAt" },
      };
    }
    const result = await updateLearnArticle(
      supabase,
      input.id,
      input.expectedUpdatedAt,
      validated.data,
      sourceTopic,
    );
    if (result.data) revalidateLearn();
    return result;
  }

  const result = await insertLearnArticle(supabase, validated.data, sourceTopic);
  if (result.data) revalidateLearn();
  return result;
}

export async function archiveLearnArticle(
  id: string,
  expectedUpdatedAt: string,
): Promise<ActionResult<SavedLearnArticle>> {
  const supabase = await adminClient();
  if (!supabase) return FORBIDDEN;
  if (!isUuid(id)) return { data: null, error: { reason: "unknown", message: "invalid id" } };

  const result = await archiveLearnArticleRow(supabase, id, expectedUpdatedAt);
  if (result.data) revalidateLearn();
  return result;
}

export async function deleteLearnArticle(id: string): Promise<ActionResult<{ id: string }>> {
  const supabase = await adminClient();
  if (!supabase) return FORBIDDEN;
  if (!isUuid(id)) return { data: null, error: { reason: "unknown", message: "invalid id" } };

  const result = await deleteLearnArticleRow(supabase, id);
  if (result.data) revalidateLearn();
  return result;
}
