"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { WithFilter } from "@/lib/movies";
import { NO_FILTER, type RankFilter } from "@/lib/ranking";

// 画面をまたいで覚えておく状態(端末だけ。保存はしない): 全画面・シートの開閉、観たいの絞り込み、ランキングの絞り込み。
export type Overlay =
  | { kind: "movie"; movieId: string | null; title?: string }
  | { kind: "record"; movieId: string }
  /** 「はじめての映画として記録」。映画はまだ作らず、記録を保存するときに映画と記録をまとめて作る(やめたら何も残らない。#605)。 */
  | { kind: "record"; movieId: null; title: string }
  | { kind: "watch"; watchId: string }
  | { kind: "rank"; movieId: string }
  | { kind: "omakase"; movieIds: string[] }
  | null;

interface UiState {
  overlay: Overlay;
  open: (o: Exclude<Overlay, null>) => void;
  close: () => void;
  wantWith: WithFilter;
  setWantWith: (v: WithFilter) => void;
  wantGenre: string;
  setWantGenre: (v: string) => void;
  rankFilter: RankFilter;
  setRankFilter: (f: RankFilter) => void;
  /** 観たタブの年。 */
  watchedYear: number | null;
  setWatchedYear: (y: number | null) => void;
}

const Ctx = createContext<UiState | null>(null);

export function UiProvider({ children }: { children: ReactNode }) {
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [wantWith, setWantWith] = useState<WithFilter>("me");
  const [wantGenre, setWantGenre] = useState("all");
  const [rankFilter, setRankFilter] = useState<RankFilter>(NO_FILTER);
  const [watchedYear, setWatchedYear] = useState<number | null>(null);
  const value = useMemo<UiState>(
    () => ({ overlay, open: setOverlay, close: () => setOverlay(null), wantWith, setWantWith, wantGenre, setWantGenre, rankFilter, setRankFilter, watchedYear, setWatchedYear }),
    [overlay, wantWith, wantGenre, rankFilter, watchedYear],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useUi(): UiState {
  const v = useContext(Ctx);
  if (!v) throw new Error("UiProvider の外では使えません");
  return v;
}
