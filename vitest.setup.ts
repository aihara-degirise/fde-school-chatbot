import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// Testing Library は `jest` グローバルの有無で fake timers を検知する。
// Vitest の vi.useFakeTimers() 中に user-event がハングしないよう、同じ口を用意する。
Object.assign(globalThis, {
  jest: { advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms) },
});

afterEach(() => {
  cleanup();
});
