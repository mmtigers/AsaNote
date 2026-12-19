"use client";

import { createContext, useContext } from "react";
import type { ShowToast } from "@note/core/platform/components/Toast";

export interface ShellApi {
  openEvent: (id: string) => void;
  openEmpEdit: (id: string) => void;
  openHire: () => void;
  /** きろくする「買った」から。ふやしたら、その家電の「買った」の中身へ進む。 */
  openHireForBought: () => void;
  openStart: () => void;
  close: () => void;
  /** 共通のトースト(#524)。「取り消す」などのボタンも付けられる。 */
  toast: ShowToast;
  confetti: () => void;
}

export const ShellContext = createContext<ShellApi | null>(null);

export function useShell(): ShellApi {
  const api = useContext(ShellContext);
  if (!api) throw new Error("useShell は Shell の内側で使う");
  return api;
}
