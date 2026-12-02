"use client";

import { useCallback, useEffect, useState } from "react";
import type { Opportunity } from "./types";

const KEY = "radar.saved.v1";

export const savedId = (o: Opportunity) => `${o.link}|${o.title}`.toLowerCase();

/** Saved opportunities, kept in this browser's localStorage across searches. */
export function useSaved() {
  const [saved, setSaved] = useState<Opportunity[]>([]);

  // Load after mount (localStorage is not available during server rendering).
  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time hydration from browser storage
      if (raw) setSaved(JSON.parse(raw));
    } catch {
      /* storage unavailable or corrupt: start empty */
    }
  }, []);

  const persist = (next: Opportunity[]) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable */
    }
  };

  const isSaved = useCallback((o: Opportunity) => saved.some((s) => savedId(s) === savedId(o)), [saved]);

  /** Returns true if the item is saved after the toggle. */
  const toggle = useCallback(
    (o: Opportunity): boolean => {
      const exists = saved.some((s) => savedId(s) === savedId(o));
      const next = exists ? saved.filter((s) => savedId(s) !== savedId(o)) : [o, ...saved];
      setSaved(next);
      persist(next);
      return !exists;
    },
    [saved],
  );

  return { saved, isSaved, toggle };
}
