"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Popover } from "radix-ui";
import {
  buildLearnArticleSlugPath,
  buildSyrupStorageLinkOpenedEvent,
  MAX_BATCH_AGE_DAYS,
  shiftIsoDate,
  SYRUP_STORAGE_ARTICLE,
  syrupFreshness,
  syrupHasTypeChoice,
  validateMadeOn,
  type PantrySyrup,
  type SyrupKind,
  type SyrupState,
  type SyrupVariant,
} from "@bartendingapp/shared";
import { Button } from "@/components/button";
import { Input } from "@/components/input";
import { SegmentedControl } from "@/components/segmented-control";
import { Text } from "@/components/text";
import { track } from "@/analytics/posthog-client";
import { Link } from "@/i18n/navigation";
import { useDeleteHomemadeBatch, useSetHomemadeBatch } from "./use-homemade-batch";
import { useOfflineLock } from "@/offline/use-is-offline";

/** State shown as text and an icon, never by color alone (spec 0082 AC-3). */
export function SyrupStateIcon({ state }: { state: SyrupState }) {
  const common = {
    width: 16,
    height: 16,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
  } as const;

  if (state === "past") {
    return (
      <svg {...common}>
        <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
        <path d="M12 9v4M12 17h.01" />
      </svg>
    );
  }
  if (state === "use_soon") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12 3 3 5-6" />
    </svg>
  );
}

export interface HomemadeSyrupTrackerProps {
  ingredientId: string;
  name: string;
  syrup: PantrySyrup;
  /** The device's local today, `YYYY-MM-DD`, computed by the page each render. */
  today: string;
}

/**
 * The pantry row's tracker (spec 0082 AC-1 to AC-4, AC-8): a quiet "Made it?
 * Add date" link with no batch, else the age, state, and window, where the
 * age opens the same editor prefilled.
 */
export function HomemadeSyrupTracker({
  ingredientId,
  name,
  syrup,
  today,
}: HomemadeSyrupTrackerProps) {
  const t = useTranslations("homemadeSyrup");
  const [open, setOpen] = useState(false);
  const setBatch = useSetHomemadeBatch();
  const deleteBatch = useDeleteHomemadeBatch();
  const { batch, kind } = syrup;
  const offline = useOfflineLock();
  const pending = setBatch.isPending || deleteBatch.isPending || offline.locked;

  const save = (madeOn: string, variant: SyrupVariant) => {
    setOpen(false);
    deleteBatch.reset();
    setBatch.mutate({
      ingredientId,
      kind,
      madeOn,
      variant,
      action: batch ? "edit" : "set",
      surface: "row",
    });
  };

  const untrack = () => {
    setOpen(false);
    setBatch.reset();
    deleteBatch.mutate({ ingredientId, kind });
  };

  const freshness = batch ? syrupFreshness(batch.madeOn, kind, batch.variant, today) : null;

  return (
    <div className="flex flex-col gap-half">
      <Popover.Root open={open} onOpenChange={setOpen}>
        {batch && freshness ? (
          <div className="flex flex-wrap items-center gap-x-two gap-y-half text-body-small">
            <Popover.Trigger
              disabled={pending}
              aria-label={
                offline.label ??
                `${t("age", { days: freshness.ageDays })}. ${t("editLabel", { name })}`
              }
              className="rounded-small text-text underline decoration-dotted underline-offset-4 hover:text-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-50"
            >
              {t("age", { days: freshness.ageDays })}
            </Popover.Trigger>
            <span
              className={`inline-flex items-center gap-half font-medium ${
                freshness.state === "past" ? "text-danger" : "text-text"
              }`}
            >
              <SyrupStateIcon state={freshness.state} />
              {t(`state.${freshness.state}`)}
            </span>
            <span className="text-text-muted">{t("window", { days: freshness.windowDays })}</span>
          </div>
        ) : (
          <Popover.Trigger
            disabled={pending}
            aria-label={offline.label ?? t("addDateLabel", { name })}
            className="self-start rounded-small text-body-small text-text-muted underline underline-offset-4 hover:text-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-50"
          >
            {t("addDate")}
          </Popover.Trigger>
        )}
        <Popover.Portal>
          <Popover.Content
            align="start"
            aria-label={t("editorTitle")}
            sideOffset={8}
            collisionPadding={16}
            className="z-50 w-72 max-w-[calc(100vw-2rem)] rounded-medium border border-border-subtle bg-surface-elevated p-three shadow-lg focus-visible:outline-none"
          >
            {/* Remounted on each open, so the draft starts from the stored batch or today. */}
            <BatchEditor
              kind={kind}
              initialMadeOn={batch?.madeOn ?? today}
              initialVariant={batch?.variant ?? "standard"}
              tracked={batch !== null}
              today={today}
              onSave={save}
              onUntrack={untrack}
            />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      {setBatch.isError && (
        <Text variant="bodySmall" className="text-danger" role="alert">
          {t("saveFailed")}
        </Text>
      )}
      {deleteBatch.isError && (
        <Text variant="bodySmall" className="text-danger" role="alert">
          {t("untrackFailed")}
        </Text>
      )}
    </div>
  );
}

/** The rich option's label key: honey reads "Rich 2:1 or 3:1" (spec 0098 AC-3). */
const richVariantLabelKey = (kind: SyrupKind) =>
  kind === "honey" ? "variant.richHoney" : "variant.rich";

/** The storage article, by id, so a later title change still resolves (spec 0098 AC-8). */
const SYRUP_STORAGE_HREF = `/learn/${SYRUP_STORAGE_ARTICLE.category}/${buildLearnArticleSlugPath(
  SYRUP_STORAGE_ARTICLE.id,
  SYRUP_STORAGE_ARTICLE.title,
)}`;

interface BatchEditorProps {
  kind: PantrySyrup["kind"];
  initialMadeOn: string;
  initialVariant: SyrupVariant;
  tracked: boolean;
  today: string;
  onSave: (madeOn: string, variant: SyrupVariant) => void;
  onUntrack: () => void;
}

function BatchEditor({
  kind,
  initialMadeOn,
  initialVariant,
  tracked,
  today,
  onSave,
  onUntrack,
}: BatchEditorProps) {
  const t = useTranslations("homemadeSyrup");
  const tCommon = useTranslations("common");
  const [madeOn, setMadeOn] = useState(initialMadeOn);
  const [variant, setVariant] = useState<SyrupVariant>(initialVariant);
  const validation = validateMadeOn(madeOn, today);
  const valid = validation === "ok";

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (valid) onSave(madeOn, variant);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-three">
      <Text variant="subheading" as="h3">
        {t("editorTitle")}
      </Text>
      <Input
        type="date"
        label={t("madeOn")}
        value={madeOn}
        min={shiftIsoDate(today, -MAX_BATCH_AGE_DAYS)}
        max={today}
        required
        onChange={(event) => setMadeOn(event.target.value)}
        error={valid ? undefined : t(`dateError.${validation}`)}
      />
      {/* Spec 0098 AC-3: the type choice shows for every kind with a rich variant. */}
      {syrupHasTypeChoice(kind) && (
        <div className="flex flex-col gap-one">
          <Text variant="label" as="span" aria-hidden>
            {t("type")}
          </Text>
          <SegmentedControl
            label={t("type")}
            value={variant}
            onValueChange={setVariant}
            options={[
              { value: "standard", label: t("variant.standard") },
              { value: "rich", label: t(richVariantLabelKey(kind)) },
            ]}
          />
        </div>
      )}
      {/* Spec 0098 AC-8, AC-11: where the windows come from. */}
      <Link
        href={SYRUP_STORAGE_HREF}
        onClick={() => {
          const event = buildSyrupStorageLinkOpenedEvent({ kind, platform: "web" });
          track(event.name, event.properties);
        }}
        className="self-start rounded-small text-body-small text-text-muted underline underline-offset-4 hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        {t("storageLink")}
      </Link>
      <div className="flex flex-wrap items-center gap-two">
        <Button type="submit" disabled={!valid}>
          {tCommon("save")}
        </Button>
        <Popover.Close asChild>
          <Button type="button" variant="secondary">
            {tCommon("cancel")}
          </Button>
        </Popover.Close>
        {tracked && (
          <button
            type="button"
            onClick={onUntrack}
            className="rounded-small text-body-small text-text-muted underline underline-offset-4 hover:text-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {t("notHomemade")}
          </button>
        )}
      </div>
    </form>
  );
}
