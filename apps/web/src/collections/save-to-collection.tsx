"use client";

import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  COLLECTION_RECIPE_LIMIT,
  formatNumber,
  type CollectionRecipeAddedSource,
  type CollectionResult,
  type Locale,
} from "@bartendingapp/shared";
import { Button } from "@/components/button";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { CollectionNameForm } from "./collection-name-form";
import {
  useCollectionIdsForRecipe,
  useCollections,
  useCreateCollection,
  useToggleCollectionRecipe,
} from "./use-collections";

// Spec 0073 AC-4: the "Save to collection" icon on the recipe hero and its
// chooser. A native modal dialog (focus trap, Escape, focus return) so the
// New collection field works inside it. The list order is taken when the
// chooser opens and frozen until it closes, so ticks never reorder it. Each
// tick writes at once with an optimistic update; a failure reverts it.

interface ChooserRow {
  readonly id: string;
  readonly name: string;
}

const iconButtonClass =
  "flex h-11 w-11 items-center justify-center rounded-full bg-surface/90 text-text transition-colors hover:bg-surface";

export function SaveToCollection({
  recipeId,
  recipeName,
}: {
  recipeId: string;
  recipeName: string;
}) {
  const t = useTranslations("saved");
  const locale = useLocale() as Locale;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  // Fetched only once the chooser first opens, so a recipe page view costs nothing.
  const [requested, setRequested] = useState(false);
  const [rows, setRows] = useState<readonly ChooserRow[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const collections = useCollections({ enabled: requested });
  const ticks = useCollectionIdsForRecipe(recipeId, requested);
  const createCollection = useCreateCollection();
  const toggle = useToggleCollectionRecipe(recipeId);

  // Freeze the order once a settled list is in hand for this opening
  // (state adjusted while rendering, so no extra effect pass).
  if (open && rows === null && collections.data && !collections.isFetching) {
    setRows(collections.data.map(({ id, name }) => ({ id, name })));
  }

  const openChooser = () => {
    setRequested(true);
    setRows(null);
    setCreating(false);
    setMessage(null);
    setOpen(true);
    dialogRef.current?.showModal();
  };

  const closeChooser = () => dialogRef.current?.close();

  const ticked = new Set(ticks.data ?? []);

  const write = async (
    row: ChooserRow,
    add: boolean,
    source: CollectionRecipeAddedSource = "recipe_page",
  ) => {
    try {
      return await toggle.mutateAsync({ collectionId: row.id, add, source });
    } catch (cause) {
      console.error("Collection tick failed", cause);
      return { ok: false, error: "unknown" } as const;
    }
  };

  const handleTick = async (row: ChooserRow, add: boolean) => {
    setMessage(null);
    const result = await write(row, add);
    if (!result.ok) {
      setMessage(
        result.error === "collection_recipe_limit"
          ? t("collectionFull", {
              name: row.name,
              max: formatNumber(COLLECTION_RECIPE_LIMIT, locale, 0),
            })
          : t("updateFailed", { name: row.name }),
      );
    }
  };

  // AC-4: create, then add this drink, in one step. A failed add keeps the
  // new collection, shown unticked, with its own message.
  const handleCreate = async (name: string): Promise<CollectionResult<unknown>> => {
    setMessage(null);
    const created = await createCollection.mutateAsync(name);
    if (!created.ok) {
      return created;
    }
    const row = { id: created.value.id, name: created.value.name };
    setRows((current) => [row, ...(current ?? [])]);
    setCreating(false);
    const added = await write(row, true, "new_in_chooser");
    if (!added.ok) {
      setMessage(t("createdNotAdded", { name: row.name }));
    }
    return created;
  };

  const loadFailed = collections.isError || ticks.isError;
  const loading = rows === null || ticks.isPending;

  return (
    <>
      <button
        type="button"
        aria-label={t("saveToCollectionLabel", { name: recipeName })}
        aria-haspopup="dialog"
        onClick={openChooser}
        className={iconButtonClass}
      >
        <CollectionIcon />
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby="save-to-collection-title"
        onClose={() => setOpen(false)}
        className="m-auto w-[min(92vw,420px)] rounded-medium bg-surface p-0 text-text backdrop:bg-black/60"
      >
        {open && (
          <div className="flex flex-col gap-three p-four">
            <Text variant="subheading" as="h2" id="save-to-collection-title">
              {t("saveToCollection")}
            </Text>

            {loadFailed ? (
              <div className="flex flex-col items-start gap-two">
                <Text variant="bodySmall" className="text-danger">
                  {t("loadError")}
                </Text>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setRows(null);
                    void collections.refetch();
                    void ticks.refetch();
                  }}
                >
                  {t("retry")}
                </Button>
              </div>
            ) : loading ? (
              <div className="flex justify-center py-four">
                <Spinner label={t("loading")} />
              </div>
            ) : (
              <ul className="flex max-h-72 flex-col overflow-y-auto">
                {rows.map((row) => (
                  <li key={row.id}>
                    <label className="flex cursor-pointer items-center gap-three rounded-small px-two py-two hover:bg-surface-selected">
                      <input
                        type="checkbox"
                        checked={ticked.has(row.id)}
                        onChange={(event) => void handleTick(row, event.currentTarget.checked)}
                        className="h-5 w-5 shrink-0 accent-accent"
                      />
                      <span className="min-w-0 wrap-break-word text-label">{row.name}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}

            {message !== null && (
              <Text variant="bodySmall" className="text-danger" role="alert">
                {message}
              </Text>
            )}

            {creating ? (
              <CollectionNameForm
                submitLabel={t("create")}
                failedMessage={t("createFailed")}
                onCancel={() => setCreating(false)}
                onSubmit={handleCreate}
              />
            ) : (
              <div className="flex flex-wrap justify-between gap-two">
                <Button variant="secondary" onClick={() => setCreating(true)} disabled={loading}>
                  {t("newCollection")}
                </Button>
                <Button onClick={closeChooser}>{t("done")}</Button>
              </div>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}

function CollectionIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 6h10M4 12h10M4 18h7M18 13v8m-4-4h8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
