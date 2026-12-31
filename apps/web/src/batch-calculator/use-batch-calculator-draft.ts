"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BATCH_CALCULATOR_DRAFT_KEY,
  emptyBatchCalculatorDraft,
  readBatchCalculatorDraft,
  type BatchCalculatorDraft,
} from "@bartendingapp/shared";

// The calculator's one draft per device (spec 0113 AC-10): read from
// localStorage when the page opens, saved 300 ms after the last change.
// A corrupt or unknown version draft reads as null, so the page opens empty.
// Nothing is written to the database.

const SAVE_DELAY_MS = 300;

export function newRowId(): string {
  return crypto.randomUUID();
}

async function loadDraft(): Promise<BatchCalculatorDraft> {
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(BATCH_CALCULATOR_DRAFT_KEY);
  } catch {
    // Storage blocked (private mode, site data off): start empty.
  }
  return readBatchCalculatorDraft(stored) ?? emptyBatchCalculatorDraft(newRowId());
}

function saveDraft(draft: BatchCalculatorDraft): void {
  try {
    window.localStorage.setItem(BATCH_CALCULATOR_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Best effort: a full or blocked storage only loses the draft.
  }
}

export function useBatchCalculatorDraft() {
  // Null until the stored draft is read, so the server render and the first
  // client render agree.
  const [draft, setDraft] = useState<BatchCalculatorDraft | null>(null);

  useEffect(() => {
    void loadDraft().then(setDraft);
  }, []);

  useEffect(() => {
    if (draft === null) return;
    const timeout = setTimeout(() => saveDraft(draft), SAVE_DELAY_MS);
    return () => clearTimeout(timeout);
  }, [draft]);

  const update = useCallback(
    (change: (current: BatchCalculatorDraft) => BatchCalculatorDraft) =>
      setDraft((current) => (current === null ? current : change(current))),
    [],
  );

  const clear = useCallback(() => setDraft(emptyBatchCalculatorDraft(newRowId())), []);

  return { draft, update, clear };
}
