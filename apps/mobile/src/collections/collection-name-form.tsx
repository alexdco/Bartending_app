import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import {
  COLLECTION_LIMIT,
  COLLECTION_NAME_MAX_LENGTH,
  formatNumber,
  validateCollectionName,
  type CollectionError,
  type CollectionResult,
} from "@bartendingapp/shared";

import { Button } from "@/components/button";
import { Input } from "@/components/input";
import { Spacing } from "@/constants/theme";
import { useActiveLocale } from "@/i18n";

export interface CollectionNameFormProps {
  /** The field's starting value (the current name when renaming). */
  initialName?: string;
  submitLabel: string;
  /** The message for a failure that isn't a name rule, e.g. "Couldn't rename {name}, try again". */
  failedMessage: string;
  onSubmit: (name: string) => Promise<CollectionResult<unknown>>;
  onCancel: () => void;
}

// Spec 0073 AC-2 and AC-3: one name form for New collection and Rename, like
// web. Client rules run first; the database's answer (duplicate, limit) is
// shown inline the same way, and nothing is saved on any error.
export function CollectionNameForm({
  initialName = "",
  submitLabel,
  failedMessage,
  onSubmit,
  onCancel,
}: CollectionNameFormProps) {
  const { t } = useTranslation();
  const locale = useActiveLocale();
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const messageFor = (reason: CollectionError, trimmed: string): string => {
    switch (reason) {
      case "duplicate_name":
        return t("saved.nameDuplicate", { name: trimmed });
      case "invalid_name":
        return t("saved.nameEmpty");
      case "collection_limit":
        return t("saved.collectionLimit", { max: formatNumber(COLLECTION_LIMIT, locale, 0) });
      default:
        return failedMessage;
    }
  };

  const submit = async () => {
    const checked = validateCollectionName(name);
    if (!checked.ok) {
      setError(
        checked.error === "empty_name"
          ? t("saved.nameEmpty")
          : t("saved.nameTooLong", { max: formatNumber(COLLECTION_NAME_MAX_LENGTH, locale, 0) }),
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
    <View style={styles.form}>
      <Input
        label={t("saved.nameLabel")}
        value={name}
        onChangeText={(next) => {
          setName(next);
          setError(null);
        }}
        onSubmitEditing={() => void submit()}
        returnKeyType="done"
        autoFocus
        error={error ?? undefined}
        placeholder={t("saved.namePlaceholder")}
      />
      <View style={styles.actions}>
        <Button disabled={pending} onPress={() => void submit()}>
          {submitLabel}
        </Button>
        <Button variant="secondary" onPress={onCancel}>
          {t("common.cancel")}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: Spacing.two,
  },
  actions: {
    flexDirection: "row",
    gap: Spacing.two,
  },
});
