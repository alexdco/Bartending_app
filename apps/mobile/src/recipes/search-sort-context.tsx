import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { DEFAULT_SEARCH_SORT, type SearchSort } from "@bartendingapp/shared";

interface SearchSortState {
  readonly sort: SearchSort;
  /** Spec 0081 AC-10: the user picked a sort this session. */
  readonly userTouchedSort: boolean;
  /** Spec 0081 AC-10: the For you default was applied this session. */
  readonly defaultApplied: boolean;
}

interface SearchSortContextValue extends SearchSortState {
  /** A user pick: sets the sort and marks it touched. */
  readonly pick: (next: SearchSort) => void;
  /**
   * Not a user pick (the For you default, or the fallback after a reset):
   * sets the sort without marking it touched.
   */
  readonly applyDefault: (next: SearchSort) => void;
}

const noop = () => {};

const INITIAL: SearchSortState = {
  sort: DEFAULT_SEARCH_SORT,
  userTouchedSort: false,
  defaultApplied: false,
};

// Outside the provider (screen tests) the sort is Popular and changes are dropped.
const SearchSortContext = createContext<SearchSortContextValue>({
  ...INITIAL,
  pick: noop,
  applyDefault: noop,
});

/**
 * Holds the search sort above the navigator so it survives leaving search and
 * coming back, for as long as the app process lives (spec 0061 AC-10).
 * Nothing is written to device storage; a fresh launch starts at Popular,
 * and becomes For you once a taste profile is known (spec 0081 AC-10).
 */
export function SearchSortProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SearchSortState>(INITIAL);
  const pick = useCallback(
    (next: SearchSort) => setState((prev) => ({ ...prev, sort: next, userTouchedSort: true })),
    [],
  );
  const applyDefault = useCallback(
    (next: SearchSort) => setState((prev) => ({ ...prev, sort: next, defaultApplied: true })),
    [],
  );
  const value = useMemo<SearchSortContextValue>(
    () => ({ ...state, pick, applyDefault }),
    [state, pick, applyDefault],
  );
  return <SearchSortContext.Provider value={value}>{children}</SearchSortContext.Provider>;
}

/** The current sort and a user pick setter. */
export function useSearchSort(): readonly [SearchSort, (next: SearchSort) => void] {
  const { sort, pick } = useContext(SearchSortContext);
  return [sort, pick];
}

/** Spec 0081 AC-10: what the default and fallback logic needs. */
export function useSearchSortDefaults() {
  const { userTouchedSort, defaultApplied, applyDefault } = useContext(SearchSortContext);
  return { userTouchedSort, defaultApplied, applyDefault };
}
