"use client";

import { useSyncExternalStore } from "react";
import { DRINK_FILTER_KEY, parseDrinkFilter, type DrinkFilter } from "@bartendingapp/shared";

// The adult "Mocktails only" toggle's choice, kept in localStorage so it lasts
// across visits on this device. The inline head script in the locale layout
// mirrors it onto html[data-drinks] before paint, so globals.css can hide the
// server rendered full lists (marked data-drink-list="full") with no flash.
// Storage that is blocked or throws falls back to memory for this page load.

let filter: DrinkFilter | null = null;
const listeners = new Set<() => void>();

function readStored(): DrinkFilter {
  try {
    return parseDrinkFilter(window.localStorage.getItem(DRINK_FILTER_KEY));
  } catch {
    return "all";
  }
}

function readFilter(): DrinkFilter {
  filter ??= readStored();
  return filter;
}

function readServerFilter(): DrinkFilter | null {
  return null;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setDrinkFilter(next: DrinkFilter): void {
  try {
    window.localStorage.setItem(DRINK_FILTER_KEY, next);
  } catch {
    // The in memory value still holds for this page load.
  }
  filter = next;
  document.documentElement.dataset.drinks = next;
  listeners.forEach((listener) => listener());
}

/** null on the server and during hydration, when storage can't be read. */
export function useDrinkFilter(): DrinkFilter | null {
  return useSyncExternalStore<DrinkFilter | null>(subscribe, readFilter, readServerFilter);
}
