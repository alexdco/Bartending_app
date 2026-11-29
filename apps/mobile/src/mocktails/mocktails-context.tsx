import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  DRINK_FILTER_KEY,
  parseDrinkFilter,
  shouldFilterMocktails,
  type DrinkFilter,
} from "@bartendingapp/shared";

// Mocktails only mode on mobile (spec 0063), plus the adult "Mocktails only"
// toggle. The root layout passes in whether the under age mode is on, read
// from the in memory age gate state, so every screen and hook reads it from
// one place. The root layout renders nothing until the gate read finishes, so
// inside the provider the mode is always known; the toggle's stored choice is
// read here and stays null until AsyncStorage answers. Outside the provider
// (a test, a stray render) the mode is "unknown" and filtered lists stay
// disabled rather than fetching without the flag (AC-19).

type MocktailsState = "unknown" | boolean;

type MocktailsContextValue = {
  readonly mode: MocktailsState;
  readonly drinkFilter: DrinkFilter | null;
  readonly setDrinkFilter: (next: DrinkFilter) => void;
};

const MocktailsContext = createContext<MocktailsContextValue>({
  mode: "unknown",
  drinkFilter: null,
  setDrinkFilter: () => {},
});

async function readStoredDrinkFilter(): Promise<DrinkFilter> {
  try {
    return parseDrinkFilter(await AsyncStorage.getItem(DRINK_FILTER_KEY));
  } catch {
    return "all";
  }
}

export function MocktailsOnlyProvider({
  mocktailsOnly,
  children,
}: {
  readonly mocktailsOnly: boolean;
  readonly children: ReactNode;
}) {
  const [drinkFilter, setFilterState] = useState<DrinkFilter | null>(null);

  useEffect(() => {
    let cancelled = false;
    readStoredDrinkFilter().then((stored) => {
      if (!cancelled) setFilterState(stored);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const setDrinkFilter = useCallback((next: DrinkFilter) => {
    setFilterState(next);
    AsyncStorage.setItem(DRINK_FILTER_KEY, next).catch(() => {
      // The in memory choice still holds for this session.
    });
  }, []);

  const value = useMemo(
    () => ({ mode: mocktailsOnly, drinkFilter, setDrinkFilter }),
    [mocktailsOnly, drinkFilter, setDrinkFilter],
  );

  return <MocktailsContext.Provider value={value}>{children}</MocktailsContext.Provider>;
}

/** True only when the under age mocktails only mode is known and on. */
export function useMocktailsOnly(): boolean {
  return useContext(MocktailsContext).mode === true;
}

export interface MocktailsQueryFlag {
  /**
   * Pass to the shared fetcher and put in the query key (spec 0063 AC-5).
   * True in mocktails only mode, or when an adult turned on the toggle.
   */
  readonly mocktailsOnly: boolean;
  /** False until the mode and the toggle are known; AND it into `enabled` (AC-19). */
  readonly ready: boolean;
}

// The two values every filtered list query needs, from one context read, so
// no list can fetch (and paint) before the mode and the toggle are known.
export function useMocktailsQuery(): MocktailsQueryFlag {
  const { mode, drinkFilter } = useContext(MocktailsContext);
  return {
    mocktailsOnly: shouldFilterMocktails({
      mocktailsMode: mode === true,
      drinkFilter: drinkFilter ?? "all",
    }),
    ready: mode !== "unknown" && drinkFilter !== null,
  };
}

/** The adult toggle's choice (null until read) and its setter. */
export function useDrinkFilter(): {
  readonly drinkFilter: DrinkFilter | null;
  readonly setDrinkFilter: (next: DrinkFilter) => void;
} {
  const { drinkFilter, setDrinkFilter } = useContext(MocktailsContext);
  return { drinkFilter, setDrinkFilter };
}
