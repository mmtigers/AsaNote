"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConfirmDialog } from "@note/core/platform/components/ConfirmDialog";
import { prepareNavigationFromModal } from "@note/core/platform/components/Dialog";
import { CATALOG, CATALOG_KEYS, DEPT, EVENT_KINDS, ROOMS, USAGE, type CatalogKey, type Room, type Usage } from "@/lib/catalog";
import { shortRank, yearsOf } from "@/lib/company";
import { ds } from "@/lib/dates";
import { currentEmps, displayName, goneEmps } from "@/lib/events";
import { EVENT_DATE, inDateRange, rangeLabel } from "@/lib/limits";
import { addEmp, addEvent, editEmp, randomId, removeEmp, removeEvent, startState, type Emp, type KadenState } from "@/lib/state";
import { commitState, saveState, updateState } from "@/lib/store";
import { EventForm } from "./EventForm";
import { KadenAvatar } from "./KadenAvatar";
import { Sheet, today } from "./parts";
import { useShell } from "./shellContext";

function YearOptions({ now }: { now: number }) {
  return (
    <>
      {Array.from({ length: 26 }, (_, i) => now - i).map((y) => (
        <option key={y} value={y}>
          {y}年
        </option>
      ))}
    </>
  );
}

/** できごとを直す・消す。 */
export function EventSheet({ state, id }: { state: KadenState; id: string }) {
  const shell = useShell();
  const [askDelete, setAskDelete] = useState(false);
  const ev = state.events.find((e) => e.id === id);
  const emp = ev ? state.emps.find((e) => e.id === ev.emp) : undefined;
  if (!ev || !emp) return null;
  return (
    <Sheet title={`${displayName(emp)}・${EVENT_KINDS[ev.kind].label}`}>
      <EventForm key={ev.id} state={state} emp={emp} kind={ev.kind} event={ev} onDone={shell.close} />
      <div className="stack">
        <button className="btn block" type="button" style={{ color: "var(--danger)" }} onClick={() => setAskDelete(true)}>
          このできごとを消す
        </button>
      </div>
      <ConfirmDialog
        open={askDelete}
        title="このできごとを消しますか?"
        message={`${displayName(emp)}の${ev.date.replaceAll("-", "/")}の「${EVENT_KINDS[ev.kind].label}」と、付けた写真が消えます。家族の画面からも消えます。元に戻せません。`}
        confirmLabel="できごとを消す"
        tone="danger"
        onConfirm={() => {
          setAskDelete(false);
          shell.close();
          void updateState((s) => removeEvent(s, ev.id), "消せませんでした").then((ok) => {
            if (ok) shell.toast("消しました");
          });
        }}
        onCancel={() => setAskDelete(false)}
      />
    </Sheet>
  );
}

type EmpValues = { key: CatalogKey; name: string; maker: string; model: string; year: number; usage: Usage; room: Room; boughtOn: string };

/**
 * 家電の欄。onSubmit はサーバーに保存し終えてから、送れなかったときの理由(送れたら null)を返す(#588)。
 * 送れなかったら、シートを閉じずに入れた内容を残し、理由と「もう一度送る」を出す。
 */
function EmpFields({ init, onSubmit, label, extra }: { init?: Emp; onSubmit: (v: EmpValues) => Promise<string | null>; label: string; extra?: boolean }) {
  const shell = useShell();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const now = new Date().getFullYear();
  const [key, setKey] = useState<CatalogKey | null>(init?.key ?? null);
  const [name, setName] = useState(init?.name ?? "");
  const [maker, setMaker] = useState(init?.maker ?? "");
  const [model, setModel] = useState(init?.model ?? "");
  const [year, setYear] = useState(init?.year ?? now);
  const [usage, setUsage] = useState<Usage>(init?.usage ?? "normal");
  const [room, setRoom] = useState<Room>(init?.room ?? "kitchen");
  const [boughtOn, setBoughtOn] = useState("");
  return (
    <>
      {!init && (
        <div className="pick">
          {CATALOG_KEYS.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={key === k}
              onClick={() => {
                setKey(k);
                setRoom(CATALOG[k].room);
              }}
            >
              <KadenAvatar kind={k} size={42} />
              {CATALOG[k].name}
            </button>
          ))}
        </div>
      )}
      <div className="field" style={{ marginTop: init ? 0 : 12 }}>
        <label htmlFor="eName">呼び名<small style={{ fontWeight: 500, color: "var(--sub)" }}>（同じ家電が2台あるときに）</small></label>
        <input id="eName" maxLength={20} placeholder={key ? `例：リビングの${CATALOG[key].name}` : "例：リビングのエアコン"} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="two">
        <div className="field">
          <label htmlFor="eMaker">メーカー</label>
          <input id="eMaker" maxLength={40} value={maker} onChange={(e) => setMaker(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="eModel">型番</label>
          <input id="eModel" maxLength={40} value={model} onChange={(e) => setModel(e.target.value)} />
        </div>
      </div>
      <div className="two">
        <div className="field">
          <label htmlFor="eYear">うちに来た年</label>
          <select id="eYear" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            <YearOptions now={now} />
          </select>
        </div>
        <div className="field">
          <label htmlFor="eUse">よく使う？</label>
          <select id="eUse" value={usage} onChange={(e) => setUsage(e.target.value as Usage)}>
            {(Object.keys(USAGE) as Usage[]).map((u) => (
              <option key={u} value={u}>
                {USAGE[u].label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="eRoom">いる場所</label>
        <select id="eRoom" value={room} onChange={(e) => setRoom(e.target.value as Room)}>
          {(Object.keys(ROOMS) as Room[]).map((r) => (
            <option key={r} value={r}>
              {ROOMS[r]}
            </option>
          ))}
        </select>
      </div>
      {extra && (
        <div className="field">
          <label htmlFor="eBought">買った日<small style={{ fontWeight: 500, color: "var(--sub)" }}>（わかれば。「買った」を履歴に残します）</small></label>
          <input id="eBought" type="date" value={boughtOn} min={EVENT_DATE.min} max={ds(new Date())} onChange={(e) => setBoughtOn(e.target.value)} />
        </div>
      )}
      <div className="stack">
        {failed && (
          <p role="alert" className="notice" id="empFailed" style={{ display: "block" }}>
            {failed}
            <br />
            入れた内容は残っています。通信を確かめて、「もう一度送る」を押してください。
          </p>
        )}
        <button
          className="btn primary block"
          type="button"
          disabled={!key || busy}
          aria-describedby={failed ? "empFailed" : undefined}
          onClick={async () => {
            if (!key) return;
            // サーバーが受け付けない日付は、送る前に止める(入れた内容は残す。#482)。
            if (extra && boughtOn && !inDateRange(boughtOn, EVENT_DATE)) {
              shell.toast(`買った日は${rangeLabel(EVENT_DATE)}の間で入れてください`);
              return;
            }
            setBusy(true);
            setFailed(null);
            try {
              setFailed(await onSubmit({ key, name, maker, model, year, usage, room, boughtOn }));
            } finally {
              setBusy(false);
            }
          }}
        >
          {!key ? "家電をえらんでください" : busy ? "保存しています…" : failed ? "もう一度送る" : label}
        </button>
      </div>
    </>
  );
}

export function HireSheet({ forBought }: { forBought?: boolean }) {
  const shell = useShell();
  const router = useRouter();
  // 足す家電・「買った」の id。もう一度送るときも同じ id を使い、前の送信が届いていたら二重に足さない(#588)。
  const [ids] = useState(() => ({ emp: randomId(), bought: randomId() }));
  return (
    <Sheet title="家電をふやす">
      <EmpFields
        extra={!forBought}
        label="家電をふやす"
        onSubmit={async (v) => {
          let createdName = "家電";
          const result = await commitState((s) => {
            let next = s;
            if (!next.emps.some((e) => e.id === ids.emp)) next = addEmp(next, v, () => ids.emp).state;
            const created = next.emps.find((e) => e.id === ids.emp);
            if (created) createdName = displayName(created);
            if (v.boughtOn && !next.events.some((e) => e.id === ids.bought)) {
              next = addEvent(next, { emp: ids.emp, kind: "bought", date: v.boughtOn, memo: null, amount: null, shop: null, careKey: null, warrantyUntil: null }, () => ids.bought).state;
            }
            return next;
          });
          if (!result.ok) return result.message;
          // 記録する「買った」から来たときは、保存し終えてから「買った」の中身へ。
          // シートを閉じたあとの履歴の後片付けが画面の移動を取り消さないよう、閉じる前に知らせ、
          // シートの分の履歴をそのまま中身の画面に置き換える(戻るで「家電をえらぶ」へ戻る)。
          if (forBought) prepareNavigationFromModal();
          shell.close();
          shell.confetti();
          shell.toast(`${createdName}をふやしました`);
          if (forBought) router.replace(`/?kind=bought&emp=${ids.emp}`);
          return null;
        }}
      />
    </Sheet>
  );
}

/** 家電の呼び名・メーカー・型番などを直す。いなくなった(消した)ときは全部の履歴も消す。 */
export function EmpEditSheet({ state, id }: { state: KadenState; id: string }) {
  const shell = useShell();
  const router = useRouter();
  const [askDelete, setAskDelete] = useState(false);
  const emp = state.emps.find((e) => e.id === id);
  if (!emp) return null;
  const n = state.events.filter((e) => e.emp === emp.id).length;
  return (
    <Sheet title={`${displayName(emp)}のこと`}>
      <EmpFields
        init={emp}
        label="直す"
        onSubmit={async (v) => {
          const result = await commitState((s) => editEmp(s, emp.id, { name: v.name.trim() || null, maker: v.maker.trim() || null, model: v.model.trim() || null, year: v.year, usage: v.usage, room: v.room }));
          if (!result.ok) return result.message;
          shell.close();
          shell.toast("直しました");
          return null;
        }}
      />
      <div className="stack">
        <button className="btn block" type="button" style={{ color: "var(--danger)" }} onClick={() => setAskDelete(true)}>
          この家電を消す(まちがえて登録したとき)
        </button>
      </div>
      <ConfirmDialog
        open={askDelete}
        title={`${displayName(emp)}を消しますか?`}
        message={`${displayName(emp)}と、履歴${n}件・写真が消えます。家族の画面からも消えます。元に戻せません。手放したときは、消さずに「手放した」を残してください。`}
        confirmLabel="家電を消す"
        tone="danger"
        onConfirm={() => {
          setAskDelete(false);
          shell.close();
          router.push("/appliances");
          void updateState((s) => removeEmp(s, emp.id), "消せませんでした").then((ok) => {
            if (ok) shell.toast("消しました");
          });
        }}
        onCancel={() => setAskDelete(false)}
      />
    </Sheet>
  );
}

export function StartSheet() {
  const shell = useShell();
  const now = new Date().getFullYear();
  const [surname, setSurname] = useState("");
  const [family, setFamily] = useState(4);
  const [picked, setPicked] = useState<Partial<Record<CatalogKey, number>>>({ fridge: now - 4, aircon: now - 4, washer: now - 4 });
  const [years, setYears] = useState<Partial<Record<CatalogKey, number>>>({});
  const yearOf = (k: CatalogKey) => years[k] ?? now - 4;
  const [busy, setBusy] = useState(false);
  // サーバーに保存し終えてから、結果を出す(#483)。失敗したら、入れた内容を残したまま知らせる。
  const start = async () => {
    const name = surname.trim();
    if (!name) {
      document.getElementById("oName")?.focus();
      shell.toast("苗字を入れてください");
      return;
    }
    const picks = CATALOG_KEYS.filter((k) => picked[k] !== undefined).map((k) => ({ key: k, year: yearOf(k) }));
    setBusy(true);
    try {
      const saved = await saveState(startState({ surname: name, family, picks }), "はじめられませんでした");
      if (!saved.ok) {
        shell.toast(saved.message);
        return;
      }
      shell.close();
      shell.confetti();
      shell.toast(`${name}家のかでんノート、はじまりました`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet title="かでんノートをはじめる">
      <div style={{ display: "flex", gap: 4, justifyContent: "center" }}>
        {(["fridge", "aircon", "washer", "tv", "rice"] as const).map((k) => (
          <KadenAvatar key={k} kind={k} mood="proud" size={46} className="bob" />
        ))}
      </div>
      <p style={{ margin: "8px 0 0", textAlign: "center", fontWeight: 700 }}>うちの家電の毎日を、のぞいてみよう</p>
      <div className="two">
        <div className="field" style={{ marginTop: 12 }}>
          <label htmlFor="oName">苗字</label>
          <input id="oName" placeholder="例：山田" autoComplete="family-name" value={surname} onChange={(e) => setSurname(e.target.value)} />
        </div>
        <div className="field" style={{ marginTop: 12 }}>
          <label htmlFor="oFam">家族の人数</label>
          <select id="oFam" value={family} onChange={(e) => setFamily(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </div>
      </div>
      <p className="sub2">うちにいる家電と、来た年</p>
      <div className="onb">
        {CATALOG_KEYS.map((k) => (
          <label key={k}>
            <KadenAvatar kind={k} size={28} />
            <input
              type="checkbox"
              checked={picked[k] !== undefined}
              onChange={(e) => setPicked((p) => {
                const next = { ...p };
                if (e.target.checked) next[k] = yearOf(k);
                else delete next[k];
                return next;
              })}
            />
            <span className="nm">{CATALOG[k].name}</span>
            <select aria-label={`${CATALOG[k].name}がうちに来た年`} value={yearOf(k)} onChange={(e) => setYears((y) => ({ ...y, [k]: Number(e.target.value) }))}>
              <YearOptions now={now} />
            </select>
          </label>
        ))}
      </div>
      <div className="stack">
        <button className="btn primary block" type="button" disabled={busy} onClick={() => void start()} style={{ minHeight: 52 }}>
          {busy ? "はじめています…" : "はじめる"}
        </button>
      </div>
    </Sheet>
  );
}

/** うらメニュー: 株式会社〇〇家の組織図。 */
export function CompanyChart({ state }: { state: KadenState }) {
  const t = today();
  const active = currentEmps(state);
  const retired = goneEmps(state);
  const rooms = (Object.keys(DEPT) as Room[]).filter((r) => active.some((e) => e.room === r));
  return (
    <>
      <div className="org">
        <div className="boss">
          <span style={{ fontSize: 24 }} aria-hidden="true">⚡</span>
          <div>
            <small>会長</small>
            <b>ブレーカー</b>
          </div>
        </div>
        <div className="vline" />
        <div className="boss" style={{ borderColor: "var(--accent)" }}>
          <span style={{ fontSize: 24 }} aria-hidden="true">👑</span>
          <div>
            <small>社長</small>
            <b>{state.company.president}さん（あなた）</b>
          </div>
        </div>
        <div className="vline" />
        <div className="depts">
          {rooms.map((r) => (
            <div className="dept" key={r}>
              <h4>{DEPT[r]}</h4>
              <ul>
                {active
                  .filter((e) => e.room === r)
                  .map((e) => (
                    <li key={e.id}>
                      <KadenAvatar kind={e.key} size={22} />
                      {displayName(e)}
                      <span style={{ color: "var(--sub)" }}>{shortRank(e, t)}</span>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </div>
        {retired.length > 0 && (
          <p className="note" style={{ marginTop: 12 }}>
            卒業した社員：{retired.map((e) => `${CATALOG[e.key].name}（勤続${yearsOf(e, t)}年）`).join("、")}
          </p>
        )}
        <p className="note" style={{ marginTop: 12 }}>
          肩書きは、うちに来てからの年数で決まります。1年まで主任、3年まで課長、6年まで部長、7年から本部長。
        </p>
      </div>
    </>
  );
}
