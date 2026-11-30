"use client";

import { useEffect, useRef, useState } from "react";

// Spec 0072 AC-14 and Key invariants: a typed field saves after a 500 ms
// pause or at once on blur. An invalid value shows its error and is never
// saved. When the saved value changes underneath (another view, or a failed
// save rolling back), the field follows it unless the user has typed since.

export const AUTOSAVE_PAUSE_MS = 500;

export interface AutosaveFieldOptions<Value> {
  /** The saved value (from the query cache). */
  value: Value;
  format: (value: Value) => string;
  /** The parsed value, or null when the input is invalid. */
  parse: (input: string) => Value | null;
  save: (value: Value) => void;
}

export function useAutosaveField<Value>({
  value,
  format,
  parse,
  save,
}: AutosaveFieldOptions<Value>) {
  const [input, setInput] = useState(() => format(value));
  const [synced, setSynced] = useState(value);
  const [invalid, setInvalid] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Adjusted during render, React's pattern for state that follows a prop.
  if (!Object.is(synced, value)) {
    setSynced(value);
    if (input === format(synced)) {
      setInput(format(value));
      setInvalid(false);
    }
  }

  const clearTimer = () => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };

  useEffect(() => clearTimer, []);

  const commit = (raw: string) => {
    clearTimer();
    const parsed = parse(raw);
    setInvalid(parsed === null);
    if (parsed !== null && format(parsed) !== format(value)) {
      save(parsed);
    }
  };

  const onChange = (raw: string) => {
    setInput(raw);
    clearTimer();
    timer.current = setTimeout(() => commit(raw), AUTOSAVE_PAUSE_MS);
  };

  const onBlur = () => commit(input);

  return { input, invalid, onChange, onBlur };
}
