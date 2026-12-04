"use client";

import { useState } from "react";
import { KadenAvatar } from "@/components/KadenAvatar";
import { copyText, Loading, SampleBanner, today } from "@/components/parts";
import { useShell } from "@/components/shellContext";
import { INCIDENTS, OPTIONS, PICK_MOOD } from "@/lib/catalog";
import { nameOf } from "@/lib/company";
import { ds, mdLabel } from "@/lib/dates";
import { markThanks } from "@/lib/state";
import { updateState, useKadenState } from "@/lib/store";
import { shareText, thanksItems, totalHours } from "@/lib/thanks";
import { fmtH, yen } from "@/lib/work";

// ありがとう: 家電が代わりにやってくれた家事の時間と金額(docs/SPEC.md §6)。
export default function ThanksPage() {
  const state = useKadenState();
  const shell = useShell();
  const [hop, setHop] = useState(false);
  const [copyFallback, setCopyFallback] = useState<string | null>(null);
  if (!state) return <Loading />;
  const t = today();
  const items = thanksItems(state, t);
  const total = totalHours(items);
  const wage = state.company.wage;
  const thanked = state.thanks[ds(t).slice(0, 7)] === true;
  const past = state.incidents.filter((i) => i.pick !== null).slice(-3).reverse();

  const sayThanks = () => {
    updateState((s) => markThanks(s, t));
    shell.confetti();
    setHop(true);
    shell.toast("みんな、うれしそう！");
  };
  const copy = () => {
    const text = shareText(state, t);
    copyText(text, (ok) => {
      if (ok) shell.toast("コピーしました");
      else {
        setCopyFallback(text);
        shell.toast("コピーできませんでした。下の文字を長押しで選んでください");
      }
    });
  };

  return (
    <main className="view">
      <SampleBanner state={state} />
      <section className="card enter">
        <h2>
          🧾 {t.getMonth() + 1}月の「代わりにやってくれた」<small>{t.getDate()}日まで</small>
        </h2>
        <div className="big">
          <small>家電のおかげで浮いた時間</small>
          <div className="n">{fmtH(total)}</div>
          <span className="yen">{yen(total * wage)}分</span>
          <small style={{ marginTop: 6 }}>時給{wage.toLocaleString("ja-JP")}円で計算</small>
        </div>
        {items.length ? (
          items.map((x, i) => (
            <div className="mrow" key={x.e.id}>
              <KadenAvatar kind={x.e.key} mood={i === 0 ? "proud" : "happy"} size={38} />
              <div>
                <b>{nameOf(x.e)}</b>
                <small>
                  {x.label} {fmtH(x.hours)}
                </small>
              </div>
              <span className="v">{yen(x.hours * wage)}</span>
            </div>
          ))
        ) : (
          <p className="note">洗濯機や食洗機など、家事を代わりにしてくれる家電がまだいません。</p>
        )}
      </section>

      {thanked ? (
        <div className="thanked">
          <KadenAvatar kind={items[0]?.e.key ?? "washer"} mood="proud" size={46} />
          <span>今月の「ありがとう」を伝えました。みんな、うれしそうです。</span>
        </div>
      ) : (
        <button className="btn primary block" type="button" onClick={sayThanks} style={{ minHeight: 54, fontSize: 16 }}>
          💛 みんなに「ありがとう」を伝える
        </button>
      )}
      <div className="parade">
        {items.slice(0, 6).map((x) => (
          <KadenAvatar key={x.e.id} kind={x.e.key} mood={thanked ? "proud" : "happy"} size={40} className={hop ? "hop" : ""} />
        ))}
      </div>
      <button className="btn block" type="button" onClick={copy}>
        家族に送る文章をコピー
      </button>
      {copyFallback && <textarea readOnly value={copyFallback} aria-label="家族に送る文章" onFocus={(e) => e.currentTarget.select()} />}

      {past.length > 0 && (
        <section className="card">
          <h2>📒 これまでのできごと</h2>
          {past.map((i) => {
            const e = state.emps.find((x) => x.id === i.emp);
            return (
              <div className="mrow" key={i.id}>
                <KadenAvatar kind={e?.key ?? "fridge"} mood={PICK_MOOD[i.pick!]} size={32} />
                <div>
                  <b>{INCIDENTS[i.tpl].title}</b>
                  <small>
                    {mdLabel(i.date)}・{OPTIONS[i.pick!]}
                  </small>
                </div>
                <span />
              </div>
            );
          })}
        </section>
      )}
      <p className="note" style={{ padding: "0 4px" }}>
        時間は目安です。手でやった場合にかかる時間から計算しています。時給は設定で変えられます。
      </p>
    </main>
  );
}
