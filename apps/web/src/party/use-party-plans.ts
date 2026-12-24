"use client";

import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale } from "next-intl";
import {
  addPartyPlanDrink,
  buildPartyListSentEvent,
  buildPartyPlanCreatedEvent,
  buildPartyPlanDrinkAddedEvent,
  buildPartyPlanSharedEvent,
  createPartyPlan,
  deletePartyPlan,
  fetchPartyPlan,
  fetchPartyPlans,
  fetchRecipeDetail,
  fetchSharedPartyPlan,
  removePartyPlanDrink,
  sendPartyList,
  setPartyPlanSharing,
  updatePartyPlan,
  updatePartyPlanDrink,
  type Locale,
  type PartyListSendItem,
  type PartyPlanDrinkAddedSource,
  type PartyPlan,
  type PartyPlanDrinkPatch,
  type PartyPlanHeaderFields,
  type PartyPlanSharingAction,
  type PartyPlanSummary,
  type RecipeDetail,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/auth/use-session";
import { recipeDetailQueryKey } from "@/recipes/use-recipe-detail";
import { shoppingListQueryKeyPrefix } from "@/shopping-list/use-shopping-list";
import { unlockIngredientsQueryKeyPrefix } from "@/pantry/use-unlock-ingredients";

// Spec 0072 Key invariants: the plans list and each plan have their own key,
// every write is optimistic and rolls back on failure, and writes to one plan
// run one at a time (mutation scope = plan id). Sync is within the session
// only, through these caches; there is no Realtime.

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const partyPlansQueryKey = ["party-plans"] as const;

export function partyPlanQueryKey(id: string) {
  return ["party-plan", id] as const;
}

/** The caller's plans, most recently updated first (AC-2). Pass enabled to fetch only on demand. */
export function usePartyPlans({ enabled = true }: { enabled?: boolean } = {}) {
  const { session } = useSession();
  return useQuery({
    queryKey: partyPlansQueryKey,
    queryFn: () => fetchPartyPlans(supabase),
    enabled: session !== null && enabled,
  });
}

/** One plan with its drinks; data is null when it does not exist or is not the caller's. */
export function usePartyPlan(id: string) {
  const { session } = useSession();
  return useQuery({
    queryKey: partyPlanQueryKey(id),
    // A malformed id can never be a plan; skip the request (Postgres would reject it).
    queryFn: () => (UUID_PATTERN.test(id) ? fetchPartyPlan(supabase, id) : Promise.resolve(null)),
    enabled: session !== null,
  });
}

/**
 * Each drink's recipe detail through the recipe page's own cache (Decision:
 * fetch_recipe_detail per drink). Undefined while loading, null when the
 * recipe can no longer be read (AC-13).
 */
export function usePartyDrinkDetails(
  recipeIds: readonly string[],
): ReadonlyMap<string, RecipeDetail | null | undefined> {
  const locale = useLocale() as Locale;
  const results = useQueries({
    queries: recipeIds.map((recipeId) => ({
      queryKey: recipeDetailQueryKey(recipeId, locale),
      queryFn: () => fetchRecipeDetail(supabase, recipeId, locale),
    })),
  });
  return new Map(
    recipeIds.map((recipeId, index) => {
      const result = results[index];
      // A failed request is not "unavailable": keep it loading so nothing is
      // left out of the split by a network blip; the query retries.
      return [recipeId, result?.isSuccess ? result.data : undefined] as const;
    }),
  );
}

export function useCreatePartyPlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (fields: PartyPlanHeaderFields) => createPartyPlan(supabase, fields),
    onSuccess: (created) => {
      const event = buildPartyPlanCreatedEvent();
      track(event.name, event.properties);
      queryClient.setQueryData<PartyPlanSummary[]>(partyPlansQueryKey, (current) =>
        current === undefined ? current : [created, ...current],
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: partyPlansQueryKey }),
  });
}

interface PlanSnapshot {
  previousPlan: PartyPlan | null | undefined;
  previousPlans: PartyPlanSummary[] | undefined;
}

function useSnapshot(planId: string) {
  const queryClient = useQueryClient();
  const planKey = partyPlanQueryKey(planId);

  const take = async (): Promise<PlanSnapshot> => {
    await queryClient.cancelQueries({ queryKey: planKey });
    await queryClient.cancelQueries({ queryKey: partyPlansQueryKey });
    return {
      previousPlan: queryClient.getQueryData<PartyPlan | null>(planKey),
      previousPlans: queryClient.getQueryData<PartyPlanSummary[]>(partyPlansQueryKey),
    };
  };

  const restore = (snapshot: PlanSnapshot | undefined) => {
    if (snapshot === undefined) return;
    queryClient.setQueryData(planKey, snapshot.previousPlan);
    queryClient.setQueryData(partyPlansQueryKey, snapshot.previousPlans);
  };

  const settle = () => {
    queryClient.invalidateQueries({ queryKey: planKey });
    queryClient.invalidateQueries({ queryKey: partyPlansQueryKey });
  };

  const patchPlan = (update: (plan: PartyPlan) => PartyPlan) =>
    queryClient.setQueryData<PartyPlan | null>(planKey, (current) =>
      current == null ? current : update(current),
    );

  const patchSummary = (update: (plan: PartyPlanSummary) => PartyPlanSummary) =>
    queryClient.setQueryData<PartyPlanSummary[]>(partyPlansQueryKey, (current) =>
      current?.map((plan) => (plan.id === planId ? update(plan) : plan)),
    );

  return { take, restore, settle, patchPlan, patchSummary };
}

/** Saves header fields (AC-14): optimistic, serialized per plan, rolled back on failure. */
export function useUpdatePartyPlan(planId: string) {
  const snapshot = useSnapshot(planId);
  return useMutation({
    scope: { id: planId },
    mutationFn: (patch: Partial<PartyPlanHeaderFields>) => updatePartyPlan(supabase, planId, patch),
    onMutate: async (patch) => {
      const taken = await snapshot.take();
      snapshot.patchPlan((plan) => ({ ...plan, ...patch }));
      snapshot.patchSummary((plan) => ({
        ...plan,
        ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
        ...(patch.partyDate !== undefined ? { partyDate: patch.partyDate } : {}),
      }));
      return taken;
    },
    onError: (_error, _patch, context) => snapshot.restore(context),
    onSettled: snapshot.settle,
  });
}

/** Deletes a plan (AC-2); shopping list rows keep their quantity and lose the plan link. */
export function useDeletePartyPlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (planId: string) => deletePartyPlan(supabase, planId),
    onMutate: async (planId) => {
      await queryClient.cancelQueries({ queryKey: partyPlansQueryKey });
      const previousPlans = queryClient.getQueryData<PartyPlanSummary[]>(partyPlansQueryKey);
      queryClient.setQueryData<PartyPlanSummary[]>(partyPlansQueryKey, (current) =>
        current?.filter((plan) => plan.id !== planId),
      );
      return { previousPlans };
    },
    onError: (_error, _planId, context) => {
      queryClient.setQueryData(partyPlansQueryKey, context?.previousPlans);
    },
    onSuccess: (_data, planId) => {
      queryClient.setQueryData(partyPlanQueryKey(planId), null);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: partyPlansQueryKey });
      queryClient.invalidateQueries({ queryKey: shoppingListQueryKeyPrefix });
    },
  });
}

export interface AddDrinkVariables {
  planId: string;
  recipeId: string;
  /** Spec 0097 AC-16: add as the mocktail version (recipe page with the switch on). */
  asMocktail?: boolean;
}

/**
 * Adds a drink (AC-3, AC-4). Resolves to false when it was already in the
 * plan. The plan page passes its id to serialize with its other writes; the
 * recipe page chooser writes to whichever plan was picked.
 */
export function useAddPartyPlanDrink(source: PartyPlanDrinkAddedSource, scopePlanId?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    ...(scopePlanId !== undefined ? { scope: { id: scopePlanId } } : {}),
    mutationFn: ({ planId, recipeId, asMocktail }: AddDrinkVariables) =>
      addPartyPlanDrink(supabase, planId, recipeId, { asMocktail }),
    onMutate: async ({ planId, recipeId, asMocktail }) => {
      const planKey = partyPlanQueryKey(planId);
      await queryClient.cancelQueries({ queryKey: planKey });
      await queryClient.cancelQueries({ queryKey: partyPlansQueryKey });
      const previousPlan = queryClient.getQueryData<PartyPlan | null>(planKey);
      const previousPlans = queryClient.getQueryData<PartyPlanSummary[]>(partyPlansQueryKey);
      queryClient.setQueryData<PartyPlan | null>(planKey, (current) =>
        current == null || current.drinks.some((drink) => drink.recipeId === recipeId)
          ? current
          : {
              ...current,
              drinks: [
                ...current.drinks,
                {
                  recipeId,
                  createdAt: new Date().toISOString(),
                  servingsOverride: null,
                  dilutionLevel: null,
                  customDilutionPercent: null,
                  asMocktail: asMocktail === true,
                },
              ],
            },
      );
      queryClient.setQueryData<PartyPlanSummary[]>(partyPlansQueryKey, (current) =>
        current?.map((plan) =>
          plan.id === planId && !plan.recipeIds.includes(recipeId)
            ? { ...plan, recipeIds: [...plan.recipeIds, recipeId] }
            : plan,
        ),
      );
      return { previousPlan, previousPlans };
    },
    onSuccess: (added) => {
      // AC-18: only a real add counts, not the already in plan no op.
      if (added) {
        const event = buildPartyPlanDrinkAddedEvent({ source });
        track(event.name, event.properties);
      }
    },
    onError: (_error, { planId }, context) => {
      queryClient.setQueryData(partyPlanQueryKey(planId), context?.previousPlan);
      queryClient.setQueryData(partyPlansQueryKey, context?.previousPlans);
    },
    onSettled: (_data, _error, { planId }) => {
      queryClient.invalidateQueries({ queryKey: partyPlanQueryKey(planId) });
      queryClient.invalidateQueries({ queryKey: partyPlansQueryKey });
    },
  });
}

/** Saves a drink's servings override or dilution (AC-5, AC-6, AC-14). */
export function useUpdatePartyPlanDrink(planId: string) {
  const snapshot = useSnapshot(planId);
  return useMutation({
    scope: { id: planId },
    mutationFn: ({ recipeId, patch }: { recipeId: string; patch: PartyPlanDrinkPatch }) =>
      updatePartyPlanDrink(supabase, planId, recipeId, patch),
    onMutate: async ({ recipeId, patch }) => {
      const taken = await snapshot.take();
      snapshot.patchPlan((plan) => ({
        ...plan,
        drinks: plan.drinks.map((drink) =>
          drink.recipeId === recipeId ? { ...drink, ...patch } : drink,
        ),
      }));
      return taken;
    },
    onError: (_error, _variables, context) => snapshot.restore(context),
    onSettled: snapshot.settle,
  });
}

export function useRemovePartyPlanDrink(planId: string) {
  const snapshot = useSnapshot(planId);
  return useMutation({
    scope: { id: planId },
    mutationFn: (recipeId: string) => removePartyPlanDrink(supabase, planId, recipeId),
    onMutate: async (recipeId) => {
      const taken = await snapshot.take();
      snapshot.patchPlan((plan) => ({
        ...plan,
        drinks: plan.drinks.filter((drink) => drink.recipeId !== recipeId),
      }));
      snapshot.patchSummary((plan) => ({
        ...plan,
        recipeIds: plan.recipeIds.filter((id) => id !== recipeId),
      }));
      return taken;
    },
    onError: (_error, _recipeId, context) => snapshot.restore(context),
    onSettled: snapshot.settle,
  });
}

/** Sends the ticked lines in one atomic call (AC-10). Not optimistic: nothing changes on failure. */
export function useSendPartyList(planId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: { id: planId },
    mutationFn: (items: readonly PartyListSendItem[]) => sendPartyList(supabase, planId, items),
    onSuccess: (_count, items) => {
      const event = buildPartyListSentEvent({ line_count: items.length });
      track(event.name, event.properties);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: shoppingListQueryKeyPrefix });
      queryClient.invalidateQueries({ queryKey: unlockIngredientsQueryKeyPrefix });
    },
  });
}

// Sharing (spec 0089) ------------------------------------------------------------------

/**
 * AC-1: turns the plan's read only link on, off, or resets it. Runs in the
 * plan's write scope so it never races a header save. The returned token
 * replaces the cached one (Value sourcing); disable sends no event.
 */
export function useSetPartyPlanSharing(planId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: { id: planId },
    mutationFn: async (action: PartyPlanSharingAction) => {
      const result = await setPartyPlanSharing(supabase, planId, action);
      if (!result.ok && result.error === "unknown") {
        console.error("Party plan sharing change failed", result.cause);
      }
      return result;
    },
    onSuccess: (result, action) => {
      if (!result.ok) return;
      queryClient.setQueryData<PartyPlan | null>(partyPlanQueryKey(planId), (current) =>
        current == null ? current : { ...current, shareToken: result.value },
      );
      if (action !== "disable") {
        const event = buildPartyPlanSharedEvent({ action });
        track(event.name, event.properties);
      }
    },
  });
}

export function sharedPartyPlanQueryKey(token: string) {
  return ["shared-party-plan", token] as const;
}

/**
 * AC-2, AC-9: the shared plan with the viewer's own session, so the owner
 * gets owned_plan_id. Data is null when the link is no longer live (AC-6).
 */
export function useSharedPartyPlan(token: string) {
  const { session } = useSession();
  return useQuery({
    queryKey: sharedPartyPlanQueryKey(token),
    queryFn: () => fetchSharedPartyPlan(supabase, token),
    enabled: session !== null,
  });
}
