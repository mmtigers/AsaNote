"use client";

import { useState } from "react";
import { EventRow, Loading } from "@/components/parts";
import { EVENT_KINDS, EVENT_KIND_ORDER, type EventKind } from "@/lib/catalog";
import { displayName, newestFirst } from "@/lib/events";
import { useKadenState } from "@/lib/store";
import { yen } from "@/lib/work";

// 履歴: 家じゅうのできごとを新しい順に(docs/SPEC.md v0.3)。種類・家電で絞れる。
export default function HistoryPage() {
  const state = useKadenState();
  const [kind, setKind] = useState<EventKind | null>(null);
  const [empId, setEmpId] = useState<string>("");
  if (!state) return <Loading />;
  const all = newestFirst(state.events);
  const list = all.filter((e) => (!kind || e.kind === kind) && (!empId || e.emp === empId));
  const spent = list.reduce((s, e) => s + (e.kind === "bought" || e.kind === "repaired" ? (e.amount ?? 0) : 0), 0);
  // 年ごとにまとめる(新しい年が上)
  const years = [...new Set(list.map((e) => e.date.slice(0, 4)))];

  return (
    <main className="view">
      <section className="card enter">
        <h2>
          📒 履歴<small>{list.length}件</small>
        </h2>
        <div className="chips2" role="group" aria-label="できごとの種類で絞る">
          <button type="button" className="chip" aria-pressed={kind === null} onClick={() => setKind(null)}>
            すべて
          </button>
          {EVENT_KIND_ORDER.map((k) => (
            <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => setKind(kind === k ? null : k)}>
              {EVENT_KINDS[k].icon} {EVENT_KINDS[k].label}
            </button>
          ))}
        </div>
        <div className="field" style={{ marginTop: 0 }}>
          <label htmlFor="hEmp">家電で絞る</label>
          <select id="hEmp" value={empId} onChange={(e) => setEmpId(e.target.value)}>
            <option value="">ぜんぶの家電</option>
            {state.emps.map((e) => (
              <option key={e.id} value={e.id}>
                {displayName(e)}
              </option>
            ))}
          </select>
        </div>
        {spent > 0 && <p className="hint" style={{ margin: "10px 0 0" }}>買った・なおしたの金額の合計：{yen(spent)}</p>}
      </section>
      {list.length === 0 ? (
        <section className="card">
          <p className="note">{all.length ? "条件に合うできごとはありません。" : "まだ何も残していません。真ん中の「きろくする」から残せます。"}</p>
        </section>
      ) : (
        years.map((y) => (
          <section className="card" key={y}>
            <h2>{y}年</h2>
            {list.filter((e) => e.date.startsWith(y)).map((ev) => (
              <EventRow key={ev.id} state={state} ev={ev} />
            ))}
          </section>
        ))
      )}
    </main>
  );
}
