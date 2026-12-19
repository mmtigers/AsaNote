"use client";

import { createContext, useContext } from "react";

export interface ShellApi {
  openEvent: (id: string) => void;
  openEmpEdit: (id: string) => void;
  openHire: () => void;
  openStart: () => void;
  openCompany: () => void;
  close: () => void;
  toast: (message: string) => void;
  confetti: () => void;
}

export const ShellContext = createContext<ShellApi | null>(null);

export function useShell(): ShellApi {
  const api = useContext(ShellContext);
  if (!api) throw new Error("useShell は Shell の内側で使う");
  return api;
}
