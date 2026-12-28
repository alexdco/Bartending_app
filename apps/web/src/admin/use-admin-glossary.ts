"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchAdminGlossaryList,
  fetchAdminGlossaryTerm,
  fetchAdminLearnArticleOptions,
  fetchGlossaryOtherForms,
  type AdminGlossaryTermResult,
} from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";
import {
  deleteGlossaryTerm,
  saveGlossaryTerm,
  setGlossaryTermLinked,
  type SaveGlossaryTermInput,
} from "./glossary-actions";

// Spec 0088: the Glossary list, one term, and the Read more picker's articles.
// Every write invalidates ["admin-glossary"].
export const ADMIN_GLOSSARY_KEY = ["admin-glossary"] as const;
const listKey = [...ADMIN_GLOSSARY_KEY, "list"] as const;
const termKey = (id: string) => [...ADMIN_GLOSSARY_KEY, "term", id] as const;
const articlesKey = [...ADMIN_GLOSSARY_KEY, "articles"] as const;

/** Every term in one request (AC-2). */
export function useAdminGlossaryList() {
  return useQuery({ queryKey: listKey, queryFn: () => fetchAdminGlossaryList(supabase) });
}

/**
 * One term for the editor (AC-4). Never refetched behind the editor's back:
 * the editor reloads it only after its own save or the Reload button, so a
 * refetch never discards unsaved edits.
 */
export function useAdminGlossaryTerm(id: string, initialData: AdminGlossaryTermResult) {
  return useQuery({
    queryKey: termKey(id),
    queryFn: () => fetchAdminGlossaryTerm(supabase, id),
    initialData,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

/** Every Learn article for the Read more picker, cached for 5 minutes. */
export function useAdminLearnArticleOptions() {
  return useQuery({
    queryKey: articlesKey,
    queryFn: () => fetchAdminLearnArticleOptions(supabase),
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * Every other term's stored forms, for the live "Already a form of" check
 * (AC-9). The server action checks again with a fresh read on save.
 */
export function useGlossaryOtherForms(termId: string | null) {
  return useQuery({
    queryKey: [...ADMIN_GLOSSARY_KEY, "other-forms", termId],
    queryFn: () => fetchGlossaryOtherForms(supabase, termId),
  });
}

/** Save (AC-6); the caller reloads the term itself afterwards. */
export function useSaveGlossaryTerm() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SaveGlossaryTermInput) => saveGlossaryTerm(input),
    onSuccess: async (result) => {
      if (result.ok) await queryClient.invalidateQueries({ queryKey: listKey });
    },
  });
}

/** Hide or Show from the list (AC-3). */
export function useSetGlossaryTermLinked() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: setGlossaryTermLinked,
    onSettled: () => queryClient.invalidateQueries({ queryKey: ADMIN_GLOSSARY_KEY }),
  });
}

/** Delete term (AC-12). */
export function useDeleteGlossaryTerm() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteGlossaryTerm,
    onSuccess: (result) => {
      if (result.ok) void queryClient.invalidateQueries({ queryKey: listKey });
    },
  });
}

/** Refetches one term from the database, for after a save and for Reload (AC-6, AC-11). */
export function useReloadGlossaryTerm(id: string) {
  const queryClient = useQueryClient();
  return () =>
    queryClient.fetchQuery({
      queryKey: termKey(id),
      queryFn: () => fetchAdminGlossaryTerm(supabase, id),
      staleTime: 0,
      // fetchQuery doesn't retry by default, and the Supabase client no
      // longer retries reads itself (spec 0038 AC-6).
      retry: 3,
    });
}
