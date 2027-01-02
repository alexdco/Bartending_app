import {
  buildAccountLinkedEvent,
  buildGuidedModeCompletedEvent,
  buildGuidedModeOpenedEvent,
  buildGuidedTimerStartedEvent,
  buildOfflineRecipeOpenedEvent,
  buildSignedInEvent,
  guidedModeKind,
  guidedSecondsTaken,
  offlineRecipeSource,
} from "./analytics";
import { describe, expect, it } from "vitest";
import {
  buildQuizSourceLinkClickedEvent,
  buildStarterBottlesCtaClickedEvent,
  buildGlossaryReadMoreClickedEvent,
  buildGlossaryTermOpenedEvent,
  ANALYTICS_EVENT_NAMES,
  buildHomemadeBatchSavedEvent,
  buildHomemadeBatchUntrackedEvent,
  buildSyrupRemovedFromWarningEvent,
  buildSyrupStorageLinkOpenedEvent,
  buildSyrupWindowWarningShownEvent,
  buildDrinkIdeaGeneratedEvent,
  buildPantryItemAddedEvent,
  buildSearchPerformedEvent,
  buildSearchSortChangedEvent,
  buildRecipeSubmissionFormOpenedEvent,
  buildRecipeSubmissionSavedEvent,
  buildRecipeSubmissionWithdrawnEvent,
  buildUnlockIngredientAddedToListEvent,
  buildUnlockIngredientMarkedOwnedEvent,
  buildUnlockIngredientDismissedEvent,
  buildUnlockIngredientRestoredEvent,
  buildPartyListSentEvent,
  buildPartyPlanCreatedEvent,
  buildPartyPlanDrinkAddedEvent,
  buildPartyPlanPrintedEvent,
  buildPartyPlanSharedEvent,
  buildRecipePrintedEvent,
  buildRecipeSharedEvent,
  buildCollectionCopiedEvent,
  buildCollectionCreatedEvent,
  buildCollectionRecipeAddedEvent,
  buildCollectionReorderedEvent,
  buildCollectionSharedEvent,
  parseRecipeSubmissionFormEntry,
  buildStarterKitAddedToListEvent,
  buildStarterKitBudgetChangedEvent,
  buildStarterKitSizeChangedEvent,
  buildStarterKitViewedEvent,
} from "./analytics";

describe("collection_reordered (spec 0112 AC-11)", () => {
  it("sends nothing when no move was saved", () => {
    expect(buildCollectionReorderedEvent({ drag: 0, buttons: 0 })).toBeNull();
  });

  it("reports drag when every saved move was a drop", () => {
    expect(buildCollectionReorderedEvent({ drag: 3, buttons: 0 })).toEqual({
      name: "collection_reordered",
      properties: { move_count: 3, method: "drag" },
    });
  });

  it("reports buttons when no saved move was a drop", () => {
    expect(buildCollectionReorderedEvent({ drag: 0, buttons: 2 })?.properties).toEqual({
      move_count: 2,
      method: "buttons",
    });
  });

  it("reports mixed when both kinds were saved", () => {
    expect(buildCollectionReorderedEvent({ drag: 1, buttons: 4 })?.properties).toEqual({
      move_count: 5,
      method: "mixed",
    });
  });

  it("carries only move_count and method, never names or ids", () => {
    const event = buildCollectionReorderedEvent({
      drag: 1,
      buttons: 0,
      collectionId: "abc",
      name: "Tiki night",
    } as { drag: number; buttons: number });
    expect(Object.keys(event?.properties ?? {}).sort()).toEqual(["method", "move_count"]);
  });
});

describe("collection events (spec 0073 AC-14)", () => {
  it("collection_created carries no properties", () => {
    expect(buildCollectionCreatedEvent()).toEqual({ name: "collection_created", properties: {} });
  });

  it("collection_recipe_added carries exactly source", () => {
    const event = buildCollectionRecipeAddedEvent({
      source: "new_in_chooser",
      name: "Summer",
    } as { source: "new_in_chooser" });
    expect(event).toEqual({
      name: "collection_recipe_added",
      properties: { source: "new_in_chooser" },
    });
  });

  it("collection_shared carries exactly action, never the token", () => {
    const event = buildCollectionSharedEvent({
      action: "reset",
      token: "abcdefghijklmnopqrstuv",
    } as { action: "reset" });
    expect(event).toEqual({ name: "collection_shared", properties: { action: "reset" } });
  });

  it("collection_copied carries exactly recipe_count", () => {
    const event = buildCollectionCopiedEvent({ recipe_count: 7, name: "Tiki night" } as {
      recipe_count: number;
    });
    expect(event).toEqual({ name: "collection_copied", properties: { recipe_count: 7 } });
  });
});

describe("recipe submission events (spec 0064)", () => {
  it("recipe_submission_saved carries exactly is_resubmit, has_photo, locale", () => {
    const event = buildRecipeSubmissionSavedEvent({
      is_resubmit: true,
      has_photo: false,
      locale: "ja",
    });
    expect(event.name).toBe("recipe_submission_saved");
    expect(event.properties).toEqual({ is_resubmit: true, has_photo: false, locale: "ja" });
  });

  it("recipe_submission_withdrawn carries no properties", () => {
    const event = buildRecipeSubmissionWithdrawnEvent();
    expect(event.name).toBe("recipe_submission_withdrawn");
    expect(event.properties).toEqual({});
  });

  it("recipe_submission_form_opened carries exactly entry", () => {
    const event = buildRecipeSubmissionFormOpenedEvent({ entry: "search" });
    expect(event.name).toBe("recipe_submission_form_opened");
    expect(event.properties).toEqual({ entry: "search" });
  });

  it("parseRecipeSubmissionFormEntry maps only `search` to search", () => {
    expect(parseRecipeSubmissionFormEntry("search")).toBe("search");
    expect(parseRecipeSubmissionFormEntry(null)).toBe("menu");
    expect(parseRecipeSubmissionFormEntry("menu")).toBe("menu");
    expect(parseRecipeSubmissionFormEntry("other")).toBe("menu");
  });
});

describe("analytics event builders", () => {
  it("search_performed carries exactly query, result_count, and sort (spec 0061 AC-13)", () => {
    const event = buildSearchPerformedEvent({ query: "margarita", result_count: 12, sort: "az" });
    expect(event.name).toBe(ANALYTICS_EVENT_NAMES.searchPerformed);
    expect(Object.keys(event.properties).sort()).toEqual(["query", "result_count", "sort"]);
  });

  it("search_sort_changed carries exactly from, to, has_query (spec 0061 AC-13)", () => {
    const event = buildSearchSortChangedEvent({ from: "popular", to: "az", has_query: false });
    expect(event.name).toBe("search_sort_changed");
    expect(event.properties).toEqual({ from: "popular", to: "az", has_query: false });
  });

  it("pantry_item_added carries exactly ingredient_id", () => {
    const event = buildPantryItemAddedEvent({ ingredient_id: "abc-123" });
    expect(event.name).toBe(ANALYTICS_EVENT_NAMES.pantryItemAdded);
    expect(Object.keys(event.properties).sort()).toEqual(["ingredient_id"]);
  });

  it("drink_idea_generated (matched) carries exactly source, pantry_size, match_count", () => {
    const event = buildDrinkIdeaGeneratedEvent({
      source: "matched",
      pantry_size: 5,
      match_count: 3,
    });
    expect(event.name).toBe(ANALYTICS_EVENT_NAMES.drinkIdeaGenerated);
    expect(Object.keys(event.properties).sort()).toEqual(["match_count", "pantry_size", "source"]);
  });

  it("drink_idea_generated (ai) carries exactly source and pantry_size", () => {
    const event = buildDrinkIdeaGeneratedEvent({ source: "ai", pantry_size: 5 });
    expect(event.name).toBe(ANALYTICS_EVENT_NAMES.drinkIdeaGenerated);
    expect(Object.keys(event.properties).sort()).toEqual(["pantry_size", "source"]);
  });

  it("quiz_source_link_clicked carries exactly quiz_id, question_id, target_kind, was_correct (covers spec 0042 AC-9)", () => {
    const event = buildQuizSourceLinkClickedEvent({
      quiz_id: "quiz-1",
      question_id: "question-1",
      target_kind: "recipe",
      was_correct: false,
    });
    expect(event.name).toBe("quiz_source_link_clicked");
    expect(event.properties).toEqual({
      quiz_id: "quiz-1",
      question_id: "question-1",
      target_kind: "recipe",
      was_correct: false,
    });
  });
});

describe("unlock ingredient events (spec 0070 AC-11)", () => {
  const wider = { ingredient_id: "campari", unlock_count: 7, rank: 2, user_id: "u1" };

  it("unlock_ingredient_added_to_list carries exactly ingredient_id, unlock_count, rank", () => {
    const event = buildUnlockIngredientAddedToListEvent(wider);
    expect(event.name).toBe("unlock_ingredient_added_to_list");
    expect(event.properties).toEqual({ ingredient_id: "campari", unlock_count: 7, rank: 2 });
  });

  it("unlock_ingredient_marked_owned carries exactly ingredient_id, unlock_count, rank", () => {
    const event = buildUnlockIngredientMarkedOwnedEvent(wider);
    expect(event.name).toBe("unlock_ingredient_marked_owned");
    expect(event.properties).toEqual({ ingredient_id: "campari", unlock_count: 7, rank: 2 });
  });
});

// covers: AC-14 (spec 0093)
describe("unlock dismiss and restore events (spec 0093 AC-14)", () => {
  it("unlock_ingredient_dismissed carries exactly ingredient_id, unlock_count, rank", () => {
    const wider = { ingredient_id: "campari", unlock_count: 7, rank: 2, user_id: "u1" };
    const event = buildUnlockIngredientDismissedEvent(wider);
    expect(event.name).toBe("unlock_ingredient_dismissed");
    expect(event.properties).toEqual({ ingredient_id: "campari", unlock_count: 7, rank: 2 });
  });

  it.each([
    ["undo", 7],
    ["hidden_list", null],
  ] as const)(
    "unlock_ingredient_restored from %s carries exactly three fields",
    (source, count) => {
      const wider = { ingredient_id: "campari", unlock_count: count, source, user_id: "u1" };
      const event = buildUnlockIngredientRestoredEvent(wider);
      expect(event.name).toBe("unlock_ingredient_restored");
      expect(event.properties).toEqual({ ingredient_id: "campari", unlock_count: count, source });
    },
  );
});

// covers: AC-12 (spec 0071)
describe("recipe share and print events (spec 0071 AC-12)", () => {
  it("recipe_shared carries exactly recipe_id, method, platform", () => {
    const wider = { recipe_id: "r1", method: "copy_link", platform: "web", url: "x" } as const;
    const event = buildRecipeSharedEvent(wider);
    expect(event.name).toBe("recipe_shared");
    expect(event.properties).toEqual({ recipe_id: "r1", method: "copy_link", platform: "web" });
  });

  it("recipe_printed carries exactly recipe_id", () => {
    const event = buildRecipePrintedEvent({ recipe_id: "r1", name: "Negroni" } as {
      recipe_id: string;
    });
    expect(event.name).toBe("recipe_printed");
    expect(event.properties).toEqual({ recipe_id: "r1" });
  });
});

describe("party plan events (spec 0072 AC-18)", () => {
  it("party_plan_created carries no properties", () => {
    expect(buildPartyPlanCreatedEvent()).toEqual({ name: "party_plan_created", properties: {} });
  });

  it("party_plan_printed carries exactly source (spec 0089 AC-12)", () => {
    expect(buildPartyPlanPrintedEvent({ source: "owner" })).toEqual({
      name: "party_plan_printed",
      properties: { source: "owner" },
    });
    const event = buildPartyPlanPrintedEvent({ source: "shared", name: "Saturday" } as {
      source: "shared";
    });
    expect(event).toEqual({ name: "party_plan_printed", properties: { source: "shared" } });
  });

  it("party_plan_shared carries exactly action, never the token (spec 0089 AC-12)", () => {
    const event = buildPartyPlanSharedEvent({
      action: "enable",
      token: "abcdefghijklmnopqrstuv",
    } as { action: "enable" });
    expect(event).toEqual({ name: "party_plan_shared", properties: { action: "enable" } });
  });

  it("party_plan_drink_added carries exactly source", () => {
    const event = buildPartyPlanDrinkAddedEvent({ source: "plan_search", name: "Saturday" } as {
      source: "plan_search";
    });
    expect(event).toEqual({
      name: "party_plan_drink_added",
      properties: { source: "plan_search" },
    });
  });

  it("party_list_sent carries exactly line_count", () => {
    const event = buildPartyListSentEvent({ line_count: 4, plan_name: "Saturday" } as {
      line_count: number;
    });
    expect(event).toEqual({ name: "party_list_sent", properties: { line_count: 4 } });
  });
});

// covers: AC-14 (spec 0077)
describe("starter kit events (spec 0077 AC-14)", () => {
  it("starter_kit_viewed carries exactly kit_size, mode, owned_count, row_count, budget, platform", () => {
    const event = buildStarterKitViewedEvent({
      kit_size: 6,
      mode: "bar",
      owned_count: 2,
      row_count: 6,
      budget: "budget",
      platform: "web",
      ...({ user_id: "u1" } as object),
    });
    expect(event.name).toBe("starter_kit_viewed");
    expect(event.properties).toEqual({
      kit_size: 6,
      mode: "bar",
      owned_count: 2,
      row_count: 6,
      budget: "budget",
      platform: "web",
    });
  });

  it("starter_kit_size_changed carries exactly from_size, to_size, mode, budget, platform", () => {
    const event = buildStarterKitSizeChangedEvent({
      from_size: 6,
      to_size: 7,
      mode: "mocktail",
      budget: "any",
      platform: "mobile",
    });
    expect(event.name).toBe("starter_kit_size_changed");
    expect(event.properties).toEqual({
      from_size: 6,
      to_size: 7,
      mode: "mocktail",
      budget: "any",
      platform: "mobile",
    });
  });

  it("starter_kit_added_to_list keeps ingredient_id and rank for one", () => {
    const event = buildStarterKitAddedToListEvent({
      scope: "one",
      ingredient_id: "gin",
      rank: 2,
      count: 1,
      mode: "bar",
      budget: "mid",
      platform: "web",
    });
    expect(event.name).toBe("starter_kit_added_to_list");
    expect(event.properties).toEqual({
      scope: "one",
      ingredient_id: "gin",
      rank: 2,
      count: 1,
      mode: "bar",
      budget: "mid",
      platform: "web",
    });
  });

  it("starter_kit_added_to_list nulls ingredient_id and rank for all", () => {
    const event = buildStarterKitAddedToListEvent({
      scope: "all",
      ingredient_id: "gin",
      rank: 1,
      count: 5,
      mode: "bar",
      budget: "budget",
      platform: "web",
    });
    expect(event.properties).toMatchObject({
      scope: "all",
      ingredient_id: null,
      rank: null,
      count: 5,
      budget: "budget",
    });
  });
});

// covers: AC-15 (spec 0107)
describe("starter kit budget event (spec 0107 AC-15)", () => {
  it.each(["control", "raise"] as const)(
    "starter_kit_budget_changed carries exactly from_budget, to_budget, source, mode, platform (%s)",
    (source) => {
      const event = buildStarterKitBudgetChangedEvent({
        from_budget: "budget",
        to_budget: "mid",
        source,
        platform: "mobile",
        ...({ user_id: "u1", mode: "mocktail" } as object),
      });
      expect(event.name).toBe("starter_kit_budget_changed");
      expect(event.properties).toEqual({
        from_budget: "budget",
        to_budget: "mid",
        source,
        mode: "bar",
        platform: "mobile",
      });
    },
  );
});

describe("starter bottles CTA event (spec 0095 AC-6)", () => {
  it.each(["top", "bottom"] as const)(
    "builds starter_bottles_cta_clicked with only position and platform (%s)",
    (position) => {
      const wider = { position, platform: "web" as const, extra: "drop me" };
      const event = buildStarterBottlesCtaClickedEvent(wider);
      expect(event).toEqual({
        name: "starter_bottles_cta_clicked",
        properties: { position, platform: "web" },
      });
    },
  );
});

describe("homemade syrup events (spec 0082 AC-16)", () => {
  it("builds homemade_batch_saved with only its five fields", () => {
    const wider = {
      kind: "simple",
      variant: "rich",
      action: "fresh_batch",
      surface: "banner",
      platform: "web",
      name: "Simple Syrup",
      madeOn: "2026-12-05",
    } as const;
    const event = buildHomemadeBatchSavedEvent(wider);
    expect(event).toEqual({
      name: "homemade_batch_saved",
      properties: {
        kind: "simple",
        variant: "rich",
        action: "fresh_batch",
        surface: "banner",
        platform: "web",
      },
    });
  });

  it("builds the untrack, removal, and warning events without names or dates", () => {
    expect(
      buildHomemadeBatchUntrackedEvent({ kind: "honey", platform: "mobile", ...{ name: "x" } }),
    ).toEqual({
      name: "homemade_batch_untracked",
      properties: { kind: "honey", platform: "mobile" },
    });
    expect(buildSyrupRemovedFromWarningEvent({ kind: "grenadine", platform: "web" })).toEqual({
      name: "syrup_removed_from_warning",
      properties: { kind: "grenadine", platform: "web" },
    });
    expect(
      buildSyrupWindowWarningShownEvent({ past_count: 2, soon_count: 1, platform: "web" }),
    ).toEqual({
      name: "syrup_window_warning_shown",
      properties: { past_count: 2, soon_count: 1, platform: "web" },
    });
  });
});

describe("syrup storage link event (spec 0098 AC-11)", () => {
  it("builds syrup_storage_link_opened with only the kind and platform", () => {
    expect(
      buildSyrupStorageLinkOpenedEvent({ kind: "shrub", platform: "mobile", ...{ name: "x" } }),
    ).toEqual({
      name: "syrup_storage_link_opened",
      properties: { kind: "shrub", platform: "mobile" },
    });
  });
});

describe("auth events (spec 0044 AC-12)", () => {
  it("carries only the method", () => {
    expect(buildAccountLinkedEvent({ method: "google" })).toEqual({
      name: "account_linked",
      properties: { method: "google" },
    });
    expect(buildSignedInEvent({ method: "email" })).toEqual({
      name: "signed_in",
      properties: { method: "email" },
    });
  });
});

describe("glossary events (spec 0084 AC-14)", () => {
  it("builds glossary_term_opened with the slug, the text's locale, and the surface only", () => {
    expect(
      buildGlossaryTermOpenedEvent({ term_slug: "dry-shake", locale: "ja", surface: "recipe" }),
    ).toEqual({
      name: "glossary_term_opened",
      properties: { term_slug: "dry-shake", locale: "ja", surface: "recipe" },
    });
  });

  it("builds glossary_read_more_clicked with the slug and surface only", () => {
    expect(buildGlossaryReadMoreClickedEvent({ term_slug: "muddle", surface: "learn" })).toEqual({
      name: "glossary_read_more_clicked",
      properties: { term_slug: "muddle", surface: "learn" },
    });
  });
});

describe("guided make it mode events (spec 0103 AC-17)", () => {
  it("names the session kind from the source", () => {
    expect(guidedModeKind({ kind: "recipe", versionId: null })).toBe("recipe");
    expect(guidedModeKind({ kind: "recipe", versionId: "v1" })).toBe("version");
    expect(guidedModeKind({ kind: "submission", versionId: null })).toBe("submission");
  });

  it("rounds the seconds taken and never goes below zero", () => {
    expect(guidedSecondsTaken(1_000, 62_400)).toBe(61);
    expect(guidedSecondsTaken(1_000, 1_499)).toBe(0);
    expect(guidedSecondsTaken(5_000, 1_000)).toBe(0);
  });

  it("sends the opened event with the recipe id when there is one", () => {
    expect(
      buildGuidedModeOpenedEvent({
        kind: "version",
        variant: "original",
        resumed: true,
        step_count: 4,
        recipe_id: "r1",
      }),
    ).toEqual({
      name: "guided_mode_opened",
      properties: {
        kind: "version",
        variant: "original",
        resumed: true,
        step_count: 4,
        recipe_id: "r1",
      },
    });
  });

  it("leaves recipe_id out, not null, for a submission", () => {
    const event = buildGuidedModeOpenedEvent({
      kind: "submission",
      variant: "original",
      resumed: false,
      step_count: 3,
      recipe_id: null,
    });
    expect(event.properties).toEqual({
      kind: "submission",
      variant: "original",
      resumed: false,
      step_count: 3,
    });
    expect("recipe_id" in event.properties).toBe(false);
  });

  it("sends the completed event with only kind, counts, seconds, and the id", () => {
    expect(
      buildGuidedModeCompletedEvent({
        kind: "recipe",
        step_count: 5,
        seconds_taken: 140,
        recipe_id: "r2",
      }),
    ).toEqual({
      name: "guided_mode_completed",
      properties: { kind: "recipe", step_count: 5, seconds_taken: 140, recipe_id: "r2" },
    });
    expect(
      buildGuidedModeCompletedEvent({
        kind: "version",
        step_count: 2,
        seconds_taken: 9,
        recipe_id: null,
      }).properties,
    ).toEqual({ kind: "version", step_count: 2, seconds_taken: 9 });
  });

  it("sends the timer started event with the method and seconds only", () => {
    expect(buildGuidedTimerStartedEvent({ method: "stir", seconds: 30 })).toEqual({
      name: "guided_timer_started",
      properties: { method: "stir", seconds: 30 },
    });
  });
});

describe("offline recipe opened event (spec 0114 AC-15)", () => {
  it("builds offline_recipe_opened with only its four properties", () => {
    expect(
      buildOfflineRecipeOpenedEvent({
        recipe_id: "r1",
        source: "favorite",
        locale_fallback: true,
        platform: "android",
        ...{ name: "x" },
      }),
    ).toEqual({
      name: "offline_recipe_opened",
      properties: {
        recipe_id: "r1",
        source: "favorite",
        locale_fallback: true,
        platform: "android",
      },
    });
  });

  it("reads recent when the id is recently viewed, else favorite", () => {
    expect(offlineRecipeSource("a", ["b", "a"])).toBe("recent");
    expect(offlineRecipeSource("c", ["b", "a"])).toBe("favorite");
  });
});
