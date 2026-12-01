"use client";

import { useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  COLLECTION_LIMIT,
  COLLECTION_NAME_MAX_LENGTH,
  formatNumber,
  validateCollectionName,
  type CollectionError,
  type CollectionResult,
  type Locale,
} from "@bartendingapp/shared";
import { Button } from "@/components/button";
import { Input } from "@/components/input";

export interface CollectionNameFormProps {
  /** The field's starting value (the current name when renaming). */
  initialName?: string;
  submitLabel: string;
  /** The message for a failure that isn't a name rule, e.g. "Couldn't rename {name}, try again". */
  failedMessage: string;
  onSubmit: (name: string) => Promise<CollectionResult<unknown>>;
  onCancel: () => void;
}

// Spec 0073 AC-2 and AC-3: one name form for New collection and Rename.
// Client rules run first; the database's answer (duplicate, limit) is shown
// inline the same way, and nothing is saved on any error.
export function CollectionNameForm({
  initialName = "",
  submitLabel,
  failedMessage,
  onSubmit,
  onCancel,
}: CollectionNameFormProps) {
  const t = useTranslations("saved");
  const tCommon = useTranslations("common");
  const locale = useLocale() as Locale;
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const messageFor = (reason: CollectionError, trimmed: string): string => {
    switch (reason) {
      case "duplicate_name":
        return t("nameDuplicate", { name: trimmed });
      case "invalid_name":
        return t("nameEmpty");
      case "collection_limit":
        return t("collectionLimit", { max: formatNumber(COLLECTION_LIMIT, locale, 0) });
      default:
        return failedMessage;
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const checked = validateCollectionName(name);
    if (!checked.ok) {
      setError(
        checked.error === "empty_name"
          ? t("nameEmpty")
          : t("nameTooLong", { max: formatNumber(COLLECTION_NAME_MAX_LENGTH, locale, 0) }),
      );
      return;
    }
    setPending(true);
    setError(null);
    try {
      const result = await onSubmit(checked.name);
      if (!result.ok) {
        setError(messageFor(result.error, checked.name));
      }
    } catch (cause) {
      console.error("Collection name write failed", cause);
      setError(failedMessage);
    } finally {
      setPending(false);
    }
  };

  return (
    <form className="flex flex-col gap-two" onSubmit={handleSubmit} noValidate>
      <Input
        label={t("nameLabel")}
        value={name}
        onChange={(event) => {
          setName(event.target.value);
          setError(null);
        }}
        error={error ?? undefined}
        placeholder={t("namePlaceholder")}
      />
      <div className="flex gap-two">
        <Button type="submit" disabled={pending}>
          {submitLabel}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          {tCommon("cancel")}
        </Button>
      </div>
    </form>
  );
}
