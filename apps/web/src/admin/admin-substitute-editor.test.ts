// @vitest-environment jsdom
import { createElement, type ComponentType, type ReactNode } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AdminSubstituteDetailResult,
  AdminSubstituteIngredient,
  AdminSubstituteSwap,
  SubstituteCandidate,
} from "@bartendingapp/shared";
import en from "../../messages/en.json";

// Spec 0087 AC-3 to AC-7 and AC-13: the swap editor. The real form, reducer,
// shared validator, and placement rules run; the four data hooks are the
// mocked boundary, so a save is observed as the list handed to `mutate`.

interface DetailState {
  data?: AdminSubstituteDetailResult;
  error?: unknown;
  isPending: boolean;
  dataUpdatedAt: number;
}
interface WriteState {
  mutate: ReturnType<typeof vi.fn>;
  data?: { ok: true } | { ok: false; message: string };
  isPending: boolean;
}

const hooks = vi.hoisted(() => ({
  detail: vi.fn<() => DetailState>(),
  save: vi.fn<() => WriteState>(),
  clear: vi.fn<() => WriteState>(),
  candidates: vi.fn(),
}));

vi.mock("./use-admin-substitutes", () => ({
  useAdminSubstituteDetail: () => hooks.detail(),
  useSaveAdminSubstitutes: () => hooks.save(),
  useClearAdminSubstitutesReview: () => hooks.clear(),
  useSubstituteCandidates: () => hooks.candidates(),
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: ReactNode; href: string }) =>
    createElement("a", { href }, children),
}));

const { AdminSubstituteEditor } = await import("./admin-substitute-editor");

const IntlProvider = NextIntlClientProvider as ComponentType<{
  locale: string;
  messages: typeof en;
  timeZone: string;
  children?: ReactNode;
}>;

const ingredient = (overrides: Partial<AdminSubstituteIngredient>): AdminSubstituteIngredient => ({
  id: "ing",
  name: "Lime Juice",
  category: "citrus",
  allergens: [],
  reviewedAt: null,
  source: null,
  ...overrides,
});

const swap = (
  substituteIngredientId: string,
  name: string,
  category: string | null,
  rank: number,
  overrides: Partial<AdminSubstituteSwap> = {},
): AdminSubstituteSwap => ({
  substituteIngredientId,
  name,
  category,
  allergens: [],
  rank,
  ratio: 1,
  note: null,
  noteHash: null,
  currentTranslationCount: 0,
  ...overrides,
});

const GIN = ingredient({ id: "gin", name: "Gin", category: "spirit" });
const LIME_REVIEWED = ingredient({
  id: "lime",
  reviewedAt: "2026-12-29T00:00:00Z",
  source: "admin",
});
const LIME_SWAPS = [
  swap("lemon", "Lemon Juice", "citrus", 1, { note: "Brighter", noteHash: "h1" }),
  swap("grapefruit", "Grapefruit Juice", "citrus", 2),
];

const candidates: SubstituteCandidate[] = [
  { id: "vodka", name: "Vodka", category: "spirit", allergens: [] },
  { id: "orange", name: "Orange Juice", category: "citrus", allergens: [] },
  { id: "vinegar", name: "Apple Cider Vinegar", category: null, allergens: null },
];

let save: WriteState;
let clear: WriteState;

const loaded = (ing: AdminSubstituteIngredient, swaps: AdminSubstituteSwap[]): DetailState => ({
  data: { ok: true, ingredient: ing, swaps, translationLocaleCount: 8 },
  isPending: false,
  dataUpdatedAt: 1,
});

const renderEditor = (detail: DetailState) => {
  hooks.detail.mockReturnValue(detail);
  return render(
    createElement(
      IntlProvider,
      { locale: "en", messages: en, timeZone: "UTC" },
      createElement(AdminSubstituteEditor, { ingredientId: "any" }),
    ),
  );
};

const rowFor = (name: string) => {
  const legend = screen.getByText(name, { selector: "legend" });
  const fieldset = legend.closest("fieldset");
  if (!fieldset) throw new Error(`no row for ${name}`);
  return within(fieldset);
};
const saveButton = () => screen.getByRole("button", { name: "Save" });

beforeEach(() => {
  save = { mutate: vi.fn(), isPending: false };
  clear = { mutate: vi.fn(), isPending: false };
  hooks.save.mockImplementation(() => save);
  hooks.clear.mockImplementation(() => clear);
  hooks.candidates.mockReturnValue({ data: { ok: true, items: candidates }, isPending: false });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("AdminSubstituteEditor layout", () => {
  // covers: AC-3
  it("shows Bar swaps and Non alcoholic swaps for an alcoholic ingredient, each swap in its section", () => {
    renderEditor(
      loaded(GIN, [
        swap("vodka", "Vodka", "spirit", 1),
        swap("na-gin", "Non alcoholic gin", "other", 6),
      ]),
    );

    const bar = screen.getByRole("region", { name: "Bar swaps" });
    const na = screen.getByRole("region", { name: "Non alcoholic swaps" });
    expect(within(bar).getByText("Vodka", { selector: "legend" })).toBeTruthy();
    expect(within(na).getByText("Non alcoholic gin", { selector: "legend" })).toBeTruthy();
  });

  // covers: AC-3
  it("shows one Swaps section for a non alcoholic ingredient", () => {
    renderEditor(loaded(LIME_REVIEWED, LIME_SWAPS));

    expect(screen.getByRole("region", { name: "Swaps" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Bar swaps" })).toBeNull();
  });

  // covers: AC-3
  it("shows the not found message with a link back to the list", () => {
    renderEditor({
      data: { ok: false, reason: "not_found", message: "not found" },
      isPending: false,
      dataUpdatedAt: 0,
    });

    expect(screen.getByText(en.admin.swapNotFound)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to swaps" }).getAttribute("href")).toBe(
      "/admin/swaps",
    );
  });

  it("shows the load failed message when the detail read errors", () => {
    renderEditor({
      data: { ok: false, reason: "error", message: "boom" },
      isPending: false,
      dataUpdatedAt: 0,
    });

    expect(screen.getByText(en.admin.swapLoadFailed)).toBeTruthy();
  });

  // covers: AC-4
  it("shows a stored ratio that is not a preset as a selected Custom option", () => {
    renderEditor(
      loaded(LIME_REVIEWED, [swap("lemon", "Lemon Juice", "citrus", 1, { ratio: 1.2 })]),
    );

    const select = rowFor("Lemon Juice").getByLabelText("Ratio") as HTMLSelectElement;

    expect(select.selectedOptions[0]?.textContent).toBe("Custom (1.2)");
  });

  // covers: AC-4
  it("labels every ratio select and note field", () => {
    renderEditor(loaded(LIME_REVIEWED, LIME_SWAPS));

    expect(screen.getAllByLabelText("Ratio")).toHaveLength(2);
    expect(screen.getAllByLabelText("Note (English)")).toHaveLength(2);
  });
});

describe("AdminSubstituteEditor save", () => {
  // covers: AC-6
  it("keeps Save disabled until something changes", () => {
    renderEditor(loaded(LIME_REVIEWED, LIME_SWAPS));

    expect(saveButton().hasAttribute("disabled")).toBe(true);
  });

  // covers: AC-6 (ranks come from the order on screen)
  it("saves the whole list with ranks from the on screen order", async () => {
    const user = userEvent.setup();
    renderEditor(loaded(LIME_REVIEWED, LIME_SWAPS));

    await user.click(rowFor("Lemon Juice").getByRole("button", { name: "Move down" }));
    await user.selectOptions(rowFor("Grapefruit Juice").getByLabelText("Ratio"), "0.75");
    await user.click(saveButton());

    expect(save.mutate).toHaveBeenCalledWith([
      expect.objectContaining({ substituteIngredientId: "grapefruit", rank: 1, ratio: 0.75 }),
      expect.objectContaining({
        substituteIngredientId: "lemon",
        rank: 2,
        ratio: 1,
        note: "Brighter",
      }),
    ]);
  });

  // covers: AC-6 (empty list on a spirit asks first; Cancel saves nothing)
  it("asks before saving an empty list for an alcoholic ingredient, and Cancel saves nothing", async () => {
    const user = userEvent.setup();
    renderEditor(loaded(GIN, [swap("na-gin", "Non alcoholic gin", "other", 6)]));

    await user.click(rowFor("Non alcoholic gin").getByRole("button", { name: "Remove" }));
    await user.click(saveButton());
    const confirm = screen.getByRole("alertdialog");
    expect(within(confirm).getByText(/Gin will show 'No good substitute'/)).toBeTruthy();
    await user.click(within(confirm).getByRole("button", { name: "Cancel" }));

    expect(save.mutate).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  // covers: AC-6
  it("saves the empty list after Save anyway", async () => {
    const user = userEvent.setup();
    renderEditor(loaded(GIN, [swap("na-gin", "Non alcoholic gin", "other", 6)]));

    await user.click(rowFor("Non alcoholic gin").getByRole("button", { name: "Remove" }));
    await user.click(saveButton());
    await user.click(screen.getByRole("button", { name: "Save anyway" }));

    expect(save.mutate).toHaveBeenCalledWith([]);
  });

  // covers: AC-6
  it("saves an empty list for a non alcoholic ingredient without asking", async () => {
    const user = userEvent.setup();
    renderEditor(loaded(LIME_REVIEWED, [LIME_SWAPS[0] as AdminSubstituteSwap]));

    await user.click(rowFor("Lemon Juice").getByRole("button", { name: "Remove" }));
    await user.click(saveButton());

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(save.mutate).toHaveBeenCalledWith([]);
  });

  // covers: AC-6 (a failed save shows its error)
  it("shows the save error message", () => {
    save = {
      mutate: vi.fn(),
      isPending: false,
      data: { ok: false, message: "ranks break placement rule" },
    };
    renderEditor(loaded(LIME_REVIEWED, LIME_SWAPS));

    expect(screen.getByText("Couldn't save: ranks break placement rule")).toBeTruthy();
  });

  // covers: AC-4, AC-9 (the client runs the shared validator before the RPC)
  it("blocks a note over 120 characters and marks the row instead of saving", async () => {
    const user = userEvent.setup();
    renderEditor(loaded(LIME_REVIEWED, LIME_SWAPS));

    await user.click(rowFor("Grapefruit Juice").getByLabelText("Note (English)"));
    await user.paste("x".repeat(121));
    await user.click(saveButton());

    expect(save.mutate).not.toHaveBeenCalled();
    expect(rowFor("Grapefruit Juice").getByText(en.admin.swapProblemNote)).toBeTruthy();
  });
});

describe("AdminSubstituteEditor add swap", () => {
  // covers: AC-5
  it("disables an alcoholic and a no category candidate for a non alcoholic ingredient, with reasons", async () => {
    const user = userEvent.setup();
    renderEditor(loaded(LIME_REVIEWED, LIME_SWAPS));
    const box = screen.getByRole("combobox", { name: "Add swap" });

    await user.click(box);
    await user.paste("vodka");
    const vodka = screen.getByRole("option", { name: /Vodka/ });
    expect(vodka.getAttribute("aria-disabled")).toBe("true");
    expect(vodka.textContent).toContain("alcoholic");

    await user.clear(box);
    await user.paste("vinegar");
    const vinegar = screen.getByRole("option", { name: /Apple Cider Vinegar/ });
    expect(vinegar.getAttribute("aria-disabled")).toBe("true");
    expect(vinegar.textContent).toContain("category not set, classify it first");
  });

  // covers: AC-5 (a picked non alcoholic substitute joins the end of its section with ratio 1)
  it("appends a picked non alcoholic substitute to the end of Non alcoholic swaps on a spirit", async () => {
    const user = userEvent.setup();
    renderEditor(loaded(GIN, [swap("na-gin", "Non alcoholic gin", "other", 6)]));

    await user.click(screen.getByRole("combobox", { name: "Add swap" }));
    await user.paste("orange");
    await user.click(screen.getByRole("option", { name: /Orange Juice/ }));

    const na = screen.getByRole("region", { name: "Non alcoholic swaps" });
    const legends = within(na)
      .getAllByText(/./, { selector: "legend" })
      .map((legend) => legend.textContent);
    expect(legends).toEqual(["Non alcoholic gin", "Orange Juice"]);
    expect((rowFor("Orange Juice").getByLabelText("Ratio") as HTMLSelectElement).value).toBe("1");
    expect(screen.getByText("Unsaved changes")).toBeTruthy();
  });

  // covers: AC-5 (swaps already listed are left out)
  it("leaves out substitutes already in the list", async () => {
    const user = userEvent.setup();
    renderEditor(loaded(GIN, [swap("vodka", "Vodka", "spirit", 1)]));

    await user.click(screen.getByRole("combobox", { name: "Add swap" }));
    await user.paste("vodka");

    expect(screen.queryByRole("option", { name: /Vodka/ })).toBeNull();
  });
});

describe("AdminSubstituteEditor Mark as not reviewed", () => {
  // covers: AC-7
  it("is hidden for an ingredient that is not reviewed", () => {
    renderEditor(loaded(GIN, []));

    expect(screen.queryByRole("button", { name: "Mark as not reviewed" })).toBeNull();
  });

  // covers: AC-7
  it("is disabled with a hint while there are unsaved edits", async () => {
    const user = userEvent.setup();
    renderEditor(loaded(LIME_REVIEWED, LIME_SWAPS));

    await user.click(rowFor("Lemon Juice").getByRole("button", { name: "Move down" }));

    const button = screen.getByRole("button", { name: "Mark as not reviewed" });
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(screen.getByText(en.admin.swapMarkNotReviewedDisabled)).toBeTruthy();
  });

  // covers: AC-7 (behind a confirm)
  it("clears the review only after the confirm", async () => {
    const user = userEvent.setup();
    renderEditor(loaded(LIME_REVIEWED, LIME_SWAPS));

    await user.click(screen.getByRole("button", { name: "Mark as not reviewed" }));
    expect(clear.mutate).not.toHaveBeenCalled();
    const confirm = screen.getByRole("alertdialog");
    await user.click(within(confirm).getByRole("button", { name: "Mark as not reviewed" }));

    expect(clear.mutate).toHaveBeenCalledTimes(1);
  });
});

describe("AdminSubstituteEditor rows that no longer fit", () => {
  // covers: AC-13
  it("lists an alcoholic substitute on a non alcoholic ingredient under Doesn't fit anymore and blocks Save", async () => {
    const user = userEvent.setup();
    renderEditor(
      loaded(LIME_REVIEWED, [
        swap("lemon", "Lemon Juice", "citrus", 1),
        swap("triple-sec", "Triple Sec", "liqueur", 2),
      ]),
    );

    const region = screen.getByRole("region", { name: "Doesn't fit anymore" });
    expect(within(region).getByText("Triple Sec")).toBeTruthy();
    expect(within(region).getByText("alcoholic")).toBeTruthy();
    expect(saveButton().hasAttribute("disabled")).toBe(true);

    await user.click(within(region).getByRole("button", { name: "Remove" }));

    expect(saveButton().hasAttribute("disabled")).toBe(false);
  });

  // covers: AC-13 (a reclassified row moves to its new section and marks the list changed)
  it("moves a reclassified substitute on a spirit to the end of its new section", () => {
    renderEditor(
      loaded(GIN, [
        swap("vodka", "Vodka", "spirit", 1),
        swap("na-gin", "Non alcoholic gin", "spirit", 6),
      ]),
    );

    const bar = screen.getByRole("region", { name: "Bar swaps" });
    const legends = within(bar)
      .getAllByText(/./, { selector: "legend" })
      .map((legend) => legend.textContent);
    expect(legends).toEqual(["Vodka", "Non alcoholic gin"]);
    expect(screen.getByText("Unsaved changes")).toBeTruthy();
  });
});
