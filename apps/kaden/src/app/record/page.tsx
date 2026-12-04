"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { KadenAvatar } from "@/components/KadenAvatar";
import { Loading, today } from "@/components/parts";
import { useShell } from "@/components/shellContext";
import { CATALOG, MOOD } from "@/lib/catalog";
import { nameOf } from "@/lib/company";
import { ds } from "@/lib/dates";
import { addReport, type ReportKind } from "@/lib/state";
import { updateState, useKadenState } from "@/lib/store";
import { badgeOf, monthOf } from "@/lib/work";

// きろくする: 家電を選んで、きょうのようすを1タップで残す(docs/SPEC.md §6)。
// 家電の詳しい画面から来たときは ?emp=<id> で、その家電を選んだ状態から始める。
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
  const emp = empId ? state.emps.find((e) => e.id === empId && e.status !== "retired") : undefined;

  if (!emp) {
    const list = state.emps.filter((e) => e.status !== "retired" && e.status !== "storage");
    return (
      <main className="view">
        <section className="card enter">
          <h2>📝 きょうのきろく</h2>
          {list.length ? (
            <>
              <p className="hint">どの家電のことを残しますか？</p>
              <div className="pick">
                {list.map((e) => {
                  const b = badgeOf(state, e, monthOf(state, e, t), t);
                  return (
                    <button key={e.id} type="button" onClick={() => router.push(`/record?emp=${e.id}`)}>
                      <KadenAvatar kind={e.key} mood={MOOD[b.kind]} size={46} />
                      {CATALOG[e.key].name}
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <p className="note">家電がまだいません。右上の「＋ 家電をふやす」から登録してください。</p>
          )}
        </section>
      </main>
    );
  }

  const c = CATALOG[emp.key];
  const b = badgeOf(state, emp, monthOf(state, emp, t), t);
  const todays = state.reports.filter((r) => r.emp === emp.id && r.date === ds(t));
  const label = (k: ReportKind) => (k === "extra" ? "がんばった" : k === "off" ? "おやすみ" : "ひとこと");

  const record = (kind: ReportKind, tk?: string) => {
    let happened = false;
    updateState((s) => {
      const r = addReport(s, emp.id, kind, t, tk);
      happened = r.incident !== null;
      return r.state;
    });
    const tat = tk ? c.tattles.find((x) => x.k === tk) : undefined;
    if (happened) {
      shell.toast("できごとが起きました。「きょう」で確かめてね");
      router.push("/");
      return;
    }
    shell.toast(kind === "extra" ? `${nameOf(emp)}のがんばりを残しました` : kind === "off" ? "きょうはおやすみにしました" : tat?.good ? `${nameOf(emp)}、てれています` : "残しました");
    router.push("/");
  };

  return (
    <main className="view">
      <section className="card enter">
        <h2>
          📝 {nameOf(emp)}のきろく
          <button className="pillbtn" type="button" onClick={() => router.push("/record")}>
            ほかの家電
          </button>
        </h2>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <KadenAvatar kind={emp.key} mood={MOOD[b.kind]} size={60} className="bob" />
          <div className="bubble">
            {todays.length ? `きょうはもう「${todays.map((r) => label(r.kind)).join("・")}」をもらってるよ` : "きょうのぼく、どうだった？"}
          </div>
        </div>
        {!("alwaysOn" in c) && (
          <>
            <p className="sub2">きょうのはたらき</p>
            <div className="two">
              <button className="chip big2 good" type="button" onClick={() => record("extra")}>
                💪 がんばった
              </button>
              <button className="chip big2" type="button" onClick={() => record("off")}>
                💤 おやすみ
              </button>
            </div>
          </>
        )}
        <p className="sub2">いいところ</p>
        <div className="chips">
          {c.tattles
            .filter((x) => x.good)
            .map((x) => (
              <button key={x.k} className="chip good" type="button" onClick={() => record("tattle", x.k)}>
                {x.l}
              </button>
            ))}
        </div>
        <p className="sub2">ちょっと困った</p>
        <div className="chips">
          {c.tattles
            .filter((x) => !x.good)
            .map((x) => (
              <button key={x.k} className="chip" type="button" onClick={() => record("tattle", x.k)}>
                {x.l}
              </button>
            ))}
        </div>
      </section>
    </main>
  );
}
