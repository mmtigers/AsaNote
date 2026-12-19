"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useUnsavedChangesGuard } from "@note/core/platform/components/UnsavedChanges";
import { EventForm } from "./EventForm";
import { KadenAvatar } from "./KadenAvatar";
import { useShell } from "./shellContext";
import { EVENT_KINDS, EVENT_KIND_ORDER, MOOD, isEventKind, type EventKind } from "@/lib/catalog";
import { currentEmps, displayName } from "@/lib/events";
import { useKadenState } from "@/lib/store";
import { badgeOf, monthOf } from "@/lib/work";
import { Loading, today } from "./parts";

const KIND_NOTE: Record<EventKind, string> = {
  bought: "新しく買ったとき・買い替えたとき",
  care: "掃除・フィルター・点検など",
  broke: "動かない・調子が悪いとき",
  repaired: "修理に出した・自分で直した",
  disposed: "買い替え・譲る・捨てる",
};

// きろくする(ホーム「/」の中身): ①やることを選ぶ → ②家電を選ぶ → ③中身を入れる。
// URL: /(①) → /?kind=<種類>(②) → /?kind=<種類>&emp=<id>(③)。
// 家電の画面から来たときは ?emp=<id>(&kind=<種類>)で、選んだ状態から始める(?emp だけのときは種類えらびから)。
export function RecordFlow() {
  return (
    <Suspense fallback={<Loading />}>
      <Record />
    </Suspense>
  );
}

function KindPicker({ onPick }: { onPick: (k: EventKind) => void }) {
  return (
    <div className="kinds">
      {EVENT_KIND_ORDER.map((k) => (
        <button key={k} type="button" onClick={() => onPick(k)}>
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
  );
}

function Record() {
  const state = useKadenState();
  const params = useSearchParams();
  const router = useRouter();
  const shell = useShell();
  // ③ 中身の入力途中に「えらびなおす」・下のタブで離れるときは確かめる(#514)。
  const [dirty, setDirty] = useState(false);
  const guard = useUnsavedChangesGuard(dirty);
  if (!state) return <Loading />;
  const t = today();
  const empId = params.get("emp");
  const kindParam = params.get("kind");
  const emp = empId ? currentEmps(state).find((e) => e.id === empId) : undefined;
  const kind = isEventKind(kindParam) ? kindParam : null;

  // ③ 中身
  if (emp && kind) {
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
            onDone={() => {
              setDirty(false);
              router.push(kind === "disposed" ? "/appliances" : `/appliance?id=${emp.id}`);
            }}
            onDirtyChange={setDirty}
          />
          <div className="stack">
            <button className="btn block" type="button" onClick={() => guard.confirmLeave(() => router.push(`/?kind=${kind}`))}>
              ‹ 家電をえらびなおす
            </button>
          </div>
        </section>
        {guard.dialog}
      </main>
    );
  }

  // 家電の画面から来た(家電だけ分かっている): 種類を選んで③へ
  if (emp) {
    return (
      <main className="view">
        <section className="card enter">
          <h2>📝 {displayName(emp)}<small>やることをえらぶ</small></h2>
          <KindPicker onPick={(k) => router.push(`/?kind=${k}&emp=${emp.id}`)} />
          <div className="stack">
            <button className="btn block" type="button" onClick={() => router.push(`/appliance?id=${emp.id}`)}>
              ‹ {displayName(emp)}にもどる
            </button>
          </div>
        </section>
      </main>
    );
  }

  // ② 家電をえらぶ
  if (kind) {
    const list = currentEmps(state);
    return (
      <main className="view">
        <section className="card enter">
          <h2>
            {EVENT_KINDS[kind].icon} {EVENT_KINDS[kind].label}
            <small>② 家電をえらぶ</small>
          </h2>
          {list.length ? (
            <div className="pick">
              {list.map((e) => {
                const b = badgeOf(state, e, monthOf(state, e, t), t);
                return (
                  <button key={e.id} type="button" onClick={() => router.push(`/?kind=${kind}&emp=${e.id}`)}>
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
            <button className="btn block" type="button" onClick={kind === "bought" ? shell.openHireForBought : shell.openHire}>
              ＋ 新しい家電をふやす
            </button>
            <button className="btn block" type="button" onClick={() => router.push("/")}>
              ‹ やることをえらびなおす
            </button>
          </div>
        </section>
      </main>
    );
  }

  // ① やることをえらぶ
  return (
    <main className="view">
      <section className="card enter">
        <h2>📝 きろくする<small>① やることをえらぶ</small></h2>
        <KindPicker onPick={(k) => router.push(`/?kind=${k}`)} />
      </section>
    </main>
  );
}
