"use client";

import { KadenAvatar } from "@/components/KadenAvatar";
import { Loading, SampleBanner, today } from "@/components/parts";
import { useShell } from "@/components/shellContext";
import { CARE_LABEL, careItems } from "@/lib/care";
import { nameOf } from "@/lib/company";
import { daysBetween, ds } from "@/lib/dates";
import { markCare } from "@/lib/state";
import { updateState, useKadenState } from "@/lib/store";

const TAG = { due: "t-zangyo", soon: "t-futsu", ok: "t-kaikin", done: "t-kaikin" } as const;

// お手入れ: 家電ごとのお手入れの時期(docs/SPEC.md §6)。
export default function CarePage() {
  const state = useKadenState();
  const shell = useShell();
  if (!state) return <Loading />;
  const t = today();
  const items = careItems(state, t);
  const due = items.filter((x) => x.status === "due").length;
  const left = daysBetween(ds(t), `${t.getFullYear()}-12-31`);

  return (
    <main className="view">
      <SampleBanner state={state} />
      <section className="card enter">
        <div className="count">
          <div>
            <small style={{ color: "var(--sub)", fontSize: 12 }}>お手入れどき</small>
            <div className="n">
              {due}
              <span style={{ fontSize: 14 }}>台</span>
            </div>
          </div>
          <div style={{ textAlign: "right", fontSize: 12, color: "var(--sub)" }}>
            {t.getMonth() === 11 ? (
              <>
                大掃除まで
                <br />
                <b style={{ fontSize: 20, color: "var(--ink)" }}>あと{left}日</b>
              </>
            ) : (
              <>
                お手入れすると
                <br />
                家電がよろこびます
              </>
            )}
          </div>
        </div>
      </section>
      <section className="card enter">
        <h2>
          🧽 お手入れリスト<small>目安の間隔で表示</small>
        </h2>
        {items.length ? (
          items.map((it) => (
            <div className="crow" key={`${it.e.id}:${it.k}`}>
              <KadenAvatar kind={it.e.key} mood={it.status === "due" ? "sad" : it.status === "done" ? "clean" : "happy"} size={40} />
              <div>
                <b>
                  {nameOf(it.e)}
                  <span className={`tag ${TAG[it.status]}`}>{CARE_LABEL[it.status]}</span>
                </b>
                <small>
                  {it.label}・{it.last ? (it.since === 0 ? "きょう" : `${it.since}日前`) : "まだ記録なし"}（{it.every}日ごと）
                </small>
              </div>
              {it.status === "done" ? (
                <span className="stampdone" aria-label="きょうやった">
                  済
                </span>
              ) : (
                <button
                  className="btn small"
                  type="button"
                  onClick={() => {
                    updateState((s) => markCare(s, it.e.id, it.k, t));
                    shell.toast(`${nameOf(it.e)}、すっきり！`);
                  }}
                >
                  やった
                </button>
              )}
            </div>
          ))
        ) : (
          <p className="note">お手入れが必要な家電はいません。</p>
        )}
      </section>
      <p className="note" style={{ padding: "0 4px" }}>
        間隔は一般的な目安です。取扱説明書の指示があれば、そちらを優先してください。
      </p>
    </main>
  );
}
