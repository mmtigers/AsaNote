"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { PickedPlace, PlaceSuggestion } from "@note/core/map/googlePlaces";
import { getSupabaseClient } from "@note/core/platform/supabase/client";

const field = "w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-[16px]";
const MIN_CHARS = 2;
const DEBOUNCE_MS = 350;

/** 検索が使えなかった理由(#618)。busy: 混み合っている(429)、offline: 通信できない、signedOut: ログインが切れている、unavailable: それ以外。 */
export type SearchFailure = "busy" | "offline" | "signedOut" | "unavailable";
type Post<T> = { ok: true; body: T } | { ok: false; reason: SearchFailure };

async function accessToken(): Promise<string | null> {
  const { data } = await getSupabaseClient().auth.getSession();
  return data.session?.access_token ?? null;
}

async function post<T>(path: string, body: unknown): Promise<Post<T>> {
  let token: string | null;
  try {
    token = await accessToken();
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  if (!token) return { ok: false, reason: "signedOut" };
  let res: Response;
  try {
    res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  } catch {
    // fetch が投げるのは、通信できないとき(オフライン・回線が切れた)
    return { ok: false, reason: "offline" };
  }
  if (res.status === 429) return { ok: false, reason: "busy" };
  if (res.status === 401) return { ok: false, reason: "signedOut" };
  if (!res.ok) return { ok: false, reason: "unavailable" };
  try {
    return { ok: true, body: (await res.json()) as T };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

type Status = { kind: "idle" } | { kind: "busy" } | { kind: "empty"; text: string } | { kind: "failed"; reason: SearchFailure };

/** 状態の行の文(#618)。どれも「打った名前のまま進められる」ことを添える。 */
function statusText(s: Status): string {
  switch (s.kind) {
    case "busy":
      return "さがしています…";
    case "empty":
      return `「${s.text}」は地図サービスの候補に見つかりませんでした。打った名前のまま、下で都道府県を選んで進められます。`;
    case "failed":
      if (s.reason === "busy") return "検索が混み合っています。少し時間をおいて、もう一度さがしてください。打った名前のままでも進められます。";
      if (s.reason === "offline") return "通信できないため、検索できません。打った名前のまま、下で都道府県を選んで進められます。";
      if (s.reason === "signedOut") return "ログインが切れたため、検索できません。ログインし直すと使えます。打った名前のままでも進められます。";
      return "いまは検索が使えません。打った名前のまま、下で都道府県を選んで進められます。";
    default:
      return "";
  }
}

/**
 * 場所の名前の入力欄(docs/SPEC.md §5.3 の1・§9.3)。入力欄は1つで、打つと下に候補を1つの一覧で出す(#616):
 * 先に children(記録では登録済みの場所)、続けて地図サービス(Google の Places API)の候補。
 * Google の候補を選ぶと onPick で名前・都道府県・市区町村を渡す。選ばずに進めば、打った名前のまま使う。
 * 検索の状態(さがしています・見つからない・使えない)は、読み上げにも伝わる1つの行に出す(#618)。
 * 候補の入力ひとまとまりごとに、同じセッションの印を送る(料金のため)。選んだら、次の入力から新しい印にする。
 */
export function PlaceSearch({
  value,
  onChange,
  onPick,
  disabled = false,
  placeholder = "例: 清水寺、海老名SA",
  children,
}: {
  value: string;
  onChange: (name: string) => void;
  onPick: (place: PickedPlace) => void;
  disabled?: boolean;
  placeholder?: string;
  /** Google の候補より先に出す一覧(記録では登録済みの場所) */
  children?: ReactNode;
}) {
  // 最後に検索した文字。入力欄の値と違えば(選んだ・外から変わった)、Google の候補も状態の行も出さない。
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<PlaceSuggestion[]>([]);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const session = useRef(crypto.randomUUID());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);
  const statusId = useId();

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const search = (text: string) => {
    setQuery(text);
    if (timer.current) clearTimeout(timer.current);
    const mine = ++seq.current;
    if (text.trim().length < MIN_CHARS) {
      setItems([]);
      setStatus({ kind: "idle" });
      return;
    }
    setStatus({ kind: "busy" });
    timer.current = setTimeout(async () => {
      const res = await post<{ suggestions: PlaceSuggestion[] }>("/api/places/autocomplete", { input: text.trim(), sessionToken: session.current });
      if (mine !== seq.current) return; // 古い返事は捨てる
      if (!res.ok) {
        setItems([]);
        setStatus({ kind: "failed", reason: res.reason });
        return;
      }
      const found = res.body.suggestions ?? [];
      setItems(found);
      setStatus(found.length === 0 ? { kind: "empty", text: text.trim() } : { kind: "idle" });
    }, DEBOUNCE_MS);
  };

  const pick = async (s: PlaceSuggestion) => {
    const mine = ++seq.current;
    setStatus({ kind: "busy" });
    const res = await post<{ place: PickedPlace }>("/api/places/details", { placeId: s.placeId, sessionToken: session.current });
    if (mine !== seq.current) return;
    if (!res.ok) {
      setStatus({ kind: "failed", reason: res.reason });
      return;
    }
    session.current = crypto.randomUUID();
    setQuery("");
    setItems([]);
    setStatus({ kind: "idle" });
    onPick(res.body.place);
  };

  const live = !disabled && query === value;
  const text = live ? statusText(status) : "";
  const canRetry = live && status.kind === "failed" && (status.reason === "busy" || status.reason === "offline");

  return (
    <div className="flex flex-col gap-1">
      <label className="flex flex-col gap-1 text-[13px] text-[var(--sub)]">
        場所の名前
        <input
          className={field}
          value={value}
          disabled={disabled}
          maxLength={80}
          placeholder={placeholder}
          autoComplete="off"
          aria-describedby={statusId}
          onChange={(e) => {
            onChange(e.target.value);
            search(e.target.value);
          }}
        />
      </label>
      {!disabled && children}
      {live && items.length > 0 && (
        <>
          <ul aria-label="地図サービスの候補" className="overflow-hidden rounded-xl border border-[var(--line)]">
            {items.map((s) => (
              <li key={s.placeId}>
                <button
                  type="button"
                  className="flex min-h-11 w-full flex-col items-start border-b border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-left last:border-b-0"
                  onClick={() => void pick(s)}
                >
                  <span className="font-bold">{s.name}</span>
                  {s.detail && <span className="text-[12px] text-[var(--sub)]">{s.detail}</span>}
                </button>
              </li>
            ))}
          </ul>
          {/* Google の表示のきまり: 候補のそばに出し、消さない・隠さない */}
          <p className="text-right text-[12px] text-[var(--sub)]">Google Maps</p>
        </>
      )}
      {/* 状態の行は1つにまとめ、いつも置いておく(中身が変わると読み上げが伝える) */}
      <p id={statusId} role="status" className="text-[12px] text-[var(--sub)] empty:hidden">
        {text}
      </p>
      {canRetry && (
        <button type="button" className="inline-flex min-h-11 items-center self-start text-sm text-[var(--accent-text)] underline" onClick={() => search(value)}>
          もう一度さがす
        </button>
      )}
      {live && status.kind === "failed" && status.reason === "signedOut" && (
        <Link href="/login" className="inline-flex min-h-11 items-center self-start text-sm text-[var(--accent-text)] underline">
          ログインし直す
        </Link>
      )}
    </div>
  );
}
