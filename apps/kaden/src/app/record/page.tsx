"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { EventForm } from "@/components/EventForm";
import { KadenAvatar } from "@/components/KadenAvatar";
import { Loading } from "@/components/parts";
import { useShell } from "@/components/shellContext";
import { EVENT_KINDS, EVENT_KIND_ORDER, MOOD, isEventKind, type EventKind } from "@/lib/catalog";
import { currentEmps, displayName, statusOf } from "@/lib/events";
import { useKadenState } from "@/lib/store";
import { badgeOf, monthOf } from "@/lib/work";
import { today } from "@/components/parts";

const KIND_NOTE: Record<EventKind, string> = {
  bought: "新しく買ったとき・買い替えたとき",
  care: "掃除・フィルター・点検など",
  broke: "動かない・調子が悪いとき",
  repaired: "修理に出した・自分で直した",
  disposed: "買い替え・譲る・捨てる",
};

// きろくする: ①家電を選ぶ → ②できごとを選ぶ → ③中身を入れる(docs/SPEC.md v0.3)。
// 家電の画面から来たときは ?emp=<id>(&kind=<種類>)で、選んだ状態から始める。
export default function RecordPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Record />
    </Suspense>
  );
}

function Record() {
  const state = useKadenState();
  const params = useSearchParams();
  const router = useRouter();
  const shell = useShell();
  if (!state) return <Loading />;
  const t = today();
  const empId = params.get("emp");
  const kindParam = params.get("kind");
  const emp = empId ? currentEmps(state).find((e) => e.id === empId) : undefined;
  const kind = isEventKind(kindParam) ? kindParam : null;

  if (!emp) {
    const list = currentEmps(state);
    return (
      <main className="view">
        <section className="card enter">
          <h2>📝 きろくする<small>① 家電をえらぶ</small></h2>
          {list.length ? (
            <div className="pick">
              {list.map((e) => {
                const b = badgeOf(state, e, monthOf(state, e, t), t);
                return (
                  <button key={e.id} type="button" onClick={() => router.push(`/record?emp=${e.id}`)}>
                    <KadenAvatar kind={e.key} mood={MOOD[b.kind]} size={46} />
                    {displayName(e)}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="note">家電がまだありません。</p>
          )}
          <div className="stack">
            <button className="btn block" type="button" onClick={shell.openHire}>
              ＋ 新しい家電をふやす
            </button>
          </div>
        </section>
      </main>
    );
  }

  const broken = statusOf(state, emp.id) === "broken";
  if (!kind) {
    return (
      <main className="view">
        <section className="card enter">
          <h2>📝 {displayName(emp)}<small>② どうしたの？</small></h2>
          <div className="kinds">
            {EVENT_KIND_ORDER.map((k) => (
              <button key={k} type="button" aria-pressed={k === "repaired" && broken} onClick={() => router.push(`/record?emp=${emp.id}&kind=${k}`)}>
                <span className={`kdot k-${EVENT_KINDS[k].tone}`} aria-hidden="true">
                  {EVENT_KINDS[k].icon}
                </span>
                <span>
                  {EVENT_KINDS[k].label}
                  <small>{KIND_NOTE[k]}</small>
                </span>
              </button>
            ))}
          </div>
          <div className="stack">
            <button className="btn block" type="button" onClick={() => router.push("/record")}>
              ‹ 家電をえらびなおす
            </button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="view">
      <section className="card enter">
        <h2>
          {EVENT_KINDS[kind].icon} {displayName(emp)}を{EVENT_KINDS[kind].label}
          <small>③ 中身</small>
        </h2>
        <EventForm
          key={`${emp.id}:${kind}`}
          state={state}
          emp={emp}
          kind={kind}
          onDone={() => router.push(kind === "disposed" ? "/appliances" : `/appliance?id=${emp.id}`)}
        />
        <div className="stack">
          <button className="btn block" type="button" onClick={() => router.push(`/record?emp=${emp.id}`)}>
            ‹ できごとをえらびなおす
          </button>
        </div>
      </section>
    </main>
  );
}
