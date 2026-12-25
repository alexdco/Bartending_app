"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  buildShelfScanCompletedEvent,
  buildShelfScanFailedEvent,
  buildShelfScanItemsAddedEvent,
  buildShelfScanReview,
  COMMENT_PHOTO_ACCEPTED_TYPES,
  GenerateDrinkIdeaError,
  initialShelfScanSelection,
  mapUnmatchedShelfScanRow,
  shelfScanAddedCounts,
  shelfScanCompletedCounts,
  shelfScanFailedReason,
  type Locale,
  type ShelfScanMapping,
  type ShelfScanReviewRow,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/button";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { useSession } from "@/auth/use-session";
import { ShelfScanUnmatchedRow } from "./shelf-scan-unmatched-row";
import { shrinkPhoto, useAddPantryItems, useScanShelf } from "./use-shelf-scan";
import { useOfflineLock } from "@/offline/use-is-offline";

const ACCEPT = [...COMMENT_PHOTO_ACCEPTED_TYPES, ".heic", ".heif"].join(",");

/** The client review flow (spec 0074 State transitions); never persisted. */
type ScanState =
  | { readonly step: "closed" }
  | { readonly step: "sign_in" }
  | { readonly step: "processing" }
  | { readonly step: "scanning" }
  | {
      readonly step: "review";
      readonly rows: readonly ShelfScanReviewRow[];
      readonly selected: ReadonlySet<string>;
      /** Matches left off in mocktails only mode (AC-10). */
      readonly hiddenCount: number;
    }
  | { readonly step: "empty"; readonly hiddenCount: number }
  | { readonly step: "limited"; readonly resetsAt: string | undefined }
  | { readonly step: "error" }
  | { readonly step: "bad_image" }
  | { readonly step: "process_failed" };

const BUSY_STEPS: ReadonlySet<ScanState["step"]> = new Set(["processing", "scanning"]);

function formatResetTime(resetsAt: string | undefined, locale: Locale): string | null {
  if (resetsAt === undefined) return null;
  const date = new Date(resetsAt);
  return Number.isNaN(date.getTime())
    ? null
    : new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function failureState(error: unknown): ScanState {
  if (error instanceof GenerateDrinkIdeaError) {
    if (error.reason === "quota_exceeded") return { step: "limited", resetsAt: error.resetsAt };
    if (error.reason === "bad_image") return { step: "bad_image" };
    if (error.reason === "no_session") return { step: "sign_in" };
  }
  return { step: "error" };
}

/** Spec 0074 AC-14: one event for each review, empty, or error state shown. */
function trackShown(next: ScanState, rows: readonly ShelfScanReviewRow[]): void {
  if (next.step === "review" || next.step === "empty") {
    const event = buildShelfScanCompletedEvent(shelfScanCompletedCounts(rows, next.hiddenCount));
    track(event.name, event.properties);
  } else if (
    next.step === "limited" ||
    next.step === "error" ||
    next.step === "bad_image" ||
    next.step === "process_failed"
  ) {
    const event = buildShelfScanFailedEvent({ reason: shelfScanFailedReason(next.step) });
    track(event.name, event.properties);
  }
}

export interface ShelfScanProps {
  /** The user's pantry ingredient ids, for the "In your pantry" rows (AC-4). */
  readonly pantryIds: ReadonlySet<string>;
  /** False until the pantry query has loaded; the button waits for it. */
  readonly pantryReady: boolean;
  /** Called after a successful Add with the number of ingredients added. */
  readonly onAdded: (count: number) => void;
}

/**
 * Snap your bottles on web (spec 0074): a "Scan your shelf" button, a file
 * picker that offers the camera on phones, and a native modal dialog with the
 * review. Nothing reaches the pantry until Add (AC-6).
 */
export function ShelfScan({ pantryIds, pantryReady, onAdded }: ShelfScanProps) {
  const t = useTranslations("pantry.scan");
  const tCommon = useTranslations("common");
  const locale = useLocale() as Locale;
  const { isLinked } = useSession();
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const busyRef = useRef(false);
  const addingRef = useRef(false);
  const [state, setState] = useState<ScanState>({ step: "closed" });
  const scan = useScanShelf();
  const addItems = useAddPantryItems();
  const offline = useOfflineLock();

  const isBusy = BUSY_STEPS.has(state.step);
  const isOpen = state.step !== "closed";

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) dialog.showModal();
    else if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  const close = () => {
    if (busyRef.current) return;
    addItems.reset();
    setState({ step: "closed" });
  };

  const pick = () => {
    if (busyRef.current) return;
    if (!isLinked) {
      setState({ step: "sign_in" });
      return;
    }
    inputRef.current?.click();
  };

  const runScan = async (file: File) => {
    // A second pick or tap while one is running sends nothing (AC-7 guard).
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      setState({ step: "processing" });
      const photo = await shrinkPhoto(file);
      if (photo.error !== null) {
        const next: ScanState = { step: "process_failed" };
        setState(next);
        trackShown(next, []);
        return;
      }

      setState({ step: "scanning" });
      try {
        const result = await scan.mutateAsync(photo.data);
        const rows = buildShelfScanReview(result, pantryIds);
        const { hiddenCount } = result;
        const next: ScanState =
          rows.length === 0
            ? { step: "empty", hiddenCount }
            : { step: "review", rows, selected: initialShelfScanSelection(rows), hiddenCount };
        setState(next);
        trackShown(next, rows);
      } catch (error) {
        const next = failureState(error);
        setState(next);
        trackShown(next, []);
      }
    } finally {
      busyRef.current = false;
    }
  };

  const toggle = (ingredientId: string) => {
    if (state.step !== "review") return;
    const selected = new Set(state.selected);
    if (selected.has(ingredientId)) selected.delete(ingredientId);
    else selected.add(ingredientId);
    setState({ ...state, selected });
  };

  const map = (key: string, ingredient: ShelfScanMapping) => {
    if (state.step !== "review") return;
    setState({ ...state, ...mapUnmatchedShelfScanRow(state, key, ingredient, pantryIds) });
  };

  const add = () => {
    // isPending lands a render late, so a double click is stopped by the ref.
    if (state.step !== "review" || state.selected.size === 0 || addingRef.current) return;
    addingRef.current = true;
    const ids = [...state.selected];
    const counts = shelfScanAddedCounts(state.rows, state.selected);
    addItems.mutate(ids, {
      onSuccess: () => {
        const event = buildShelfScanItemsAddedEvent(counts);
        track(event.name, event.properties);
        onAdded(ids.length);
        addItems.reset();
        setState({ step: "closed" });
      },
      onSettled: () => {
        addingRef.current = false;
      },
    });
  };

  const resetTime = state.step === "limited" ? formatResetTime(state.resetsAt, locale) : null;

  const failureMessage =
    state.step === "limited"
      ? resetTime === null
        ? t("limitNoTime")
        : t("limit", { time: resetTime })
      : state.step === "error"
        ? t("error")
        : state.step === "bad_image"
          ? t("badImage")
          : state.step === "process_failed"
            ? t("processFailed")
            : null;

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        onClick={pick}
        disabled={!pantryReady || isBusy || offline.locked}
        aria-label={offline.label ?? t("buttonLabel")}
        className="self-start"
      >
        {t("button")}
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        capture="environment"
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Cleared so the same photo can be picked again after a retry.
          event.target.value = "";
          if (file) void runScan(file);
        }}
      />

      <dialog
        ref={dialogRef}
        aria-labelledby="shelf-scan-title"
        onCancel={(event) => {
          // Scanning can't be cancelled: the slot is already spent.
          event.preventDefault();
          close();
        }}
        className="m-auto w-[min(92vw,520px)] rounded-medium bg-surface p-0 text-text backdrop:bg-black/60"
      >
        {isOpen && (
          <div className="flex max-h-[85vh] flex-col gap-three p-four">
            <Text variant="subheading" as="h2" id="shelf-scan-title">
              {t("title")}
            </Text>

            {state.step === "sign_in" && (
              <>
                <Text variant="body">
                  {t.rich("signIn", {
                    link: (chunks) => (
                      <Link href="/account" className="underline">
                        {chunks}
                      </Link>
                    ),
                  })}
                </Text>
                <Button variant="secondary" onClick={close} className="self-end">
                  {t("close")}
                </Button>
              </>
            )}

            {isBusy && (
              <div className="flex justify-center py-six">
                <Spinner label={state.step === "processing" ? t("processing") : t("scanning")} />
              </div>
            )}

            {state.step === "empty" && (
              <>
                <div role="status" className="flex flex-col gap-two">
                  <Text variant="body">{t("empty")}</Text>
                  {state.hiddenCount > 0 && (
                    <Text variant="bodySmall" muted>
                      {t("hiddenMocktails", { count: state.hiddenCount })}
                    </Text>
                  )}
                </div>
                <Text variant="bodySmall" as="p">
                  {t("tipsTitle")}
                </Text>
                <ul className="flex list-disc flex-col gap-one pl-five">
                  <li>
                    <Text variant="bodySmall" as="span">
                      {t("tipLight")}
                    </Text>
                  </li>
                  <li>
                    <Text variant="bodySmall" as="span">
                      {t("tipLabels")}
                    </Text>
                  </li>
                  <li>
                    <Text variant="bodySmall" as="span">
                      {t("tipOneShelf")}
                    </Text>
                  </li>
                </ul>
                <div className="flex gap-two self-end">
                  <Button variant="secondary" onClick={close}>
                    {t("close")}
                  </Button>
                  <Button onClick={pick}>{t("tryAgain")}</Button>
                </div>
              </>
            )}

            {failureMessage !== null && (
              <>
                <Text variant="body" role="alert">
                  {failureMessage}
                </Text>
                <div className="flex gap-two self-end">
                  <Button variant="secondary" onClick={close}>
                    {t("close")}
                  </Button>
                  {state.step !== "limited" && <Button onClick={pick}>{t("tryAgain")}</Button>}
                </div>
              </>
            )}

            {state.step === "review" && (
              <>
                {state.hiddenCount > 0 && (
                  <Text variant="bodySmall" muted role="status">
                    {t("hiddenMocktails", { count: state.hiddenCount })}
                  </Text>
                )}
                <ul
                  className="flex flex-col gap-one overflow-y-auto"
                  aria-labelledby="shelf-scan-title"
                >
                  {state.rows.map((row) =>
                    row.kind === "unmatched" ? (
                      <ShelfScanUnmatchedRow
                        key={row.key}
                        seen={row.seen}
                        disabled={addItems.isPending}
                        onMap={(ingredient) => map(row.key, ingredient)}
                      />
                    ) : (
                      <li
                        key={row.key}
                        className="rounded-medium border border-border px-three py-two"
                      >
                        <label className="flex items-start gap-two">
                          <input
                            type="checkbox"
                            className="mt-one"
                            checked={row.kind === "match" && state.selected.has(row.ingredientId)}
                            disabled={row.kind === "in_pantry" || addItems.isPending}
                            onChange={() => toggle(row.ingredientId)}
                            aria-label={t("checkboxLabel", { ingredient: row.name })}
                          />
                          <span className="flex flex-col">
                            <Text variant="body" as="span">
                              {row.name}
                            </Text>
                            {row.seen !== "" && (
                              <Text variant="bodySmall" as="span" muted>
                                {row.seen}
                              </Text>
                            )}
                            {row.kind === "match" && !row.confident && (
                              <Text
                                variant="bodySmall"
                                as="span"
                                className="self-start rounded-full bg-surface-selected px-two font-medium"
                              >
                                {t("notSure")}
                              </Text>
                            )}
                            {row.kind === "in_pantry" && (
                              <Text variant="bodySmall" as="span" muted>
                                {t("inPantry")}
                              </Text>
                            )}
                          </span>
                        </label>
                      </li>
                    ),
                  )}
                </ul>

                {addItems.isError && (
                  <Text variant="bodySmall" className="text-danger" role="alert">
                    {t("addFailed")}
                  </Text>
                )}

                <div className="flex gap-two self-end">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={close}
                    disabled={addItems.isPending}
                  >
                    {tCommon("cancel")}
                  </Button>
                  <Button
                    type="button"
                    onClick={add}
                    disabled={state.selected.size === 0 || addItems.isPending}
                  >
                    {addItems.isPending ? t("adding") : t("add", { count: state.selected.size })}
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}
