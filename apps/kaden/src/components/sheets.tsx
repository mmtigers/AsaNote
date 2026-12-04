"use client";

import Link from "next/link";
import { useState } from "react";
import { CATALOG, CATALOG_KEYS, DEPT, MOOD, ROOMS, USAGE, type CatalogKey, type Room, type Usage } from "@/lib/catalog";
import { employeeNo, nameOf, shortRank, titleOf, yearsOf } from "@/lib/company";
import { hire, setStatus, startState, type Emp, type KadenState } from "@/lib/state";
import { saveState, updateState } from "@/lib/store";
import { badgeOf, fmtH, monthOf, sayOf, usualDay } from "@/lib/work";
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

/** 社員証(裏の設定が見えるところ。docs/SPEC.md §7)。 */
export function IdCard({ state, emp, mood }: { state: KadenState; emp: Emp; mood: Parameters<typeof KadenAvatar>[0]["mood"] }) {
  const t = today();
  const c = CATALOG[emp.key];
  return (
    <div className="idc">
      <div className="ih">
        <span>株式会社 {state.company.name}</span>
        <span>社員証 No.{employeeNo(emp)}</span>
      </div>
      <div className="ib">
        <KadenAvatar kind={emp.key} mood={mood} size={76} />
        <dl>
          <dt>名前</dt>
          <dd>
            <b>{nameOf(emp)}</b>
          </dd>
          <dt>肩書き</dt>
          <dd>{titleOf(emp, t)}</dd>
          <dt>しごと</dt>
          <dd>{c.role}</dd>
          <dt>入社</dt>
          <dd>
            {emp.year}年（勤続{yearsOf(emp, t)}年）
          </dd>
        </dl>
      </div>
      <span className="seal" aria-hidden="true">
        {state.company.name.slice(0, 2)}
        <br />
        家印
      </span>
    </div>
  );
}

export function EmpSheet({ state, id, fresh }: { state: KadenState; id: string; fresh?: boolean }) {
  const shell = useShell();
  const [askRetire, setAskRetire] = useState(false);
  const emp = state.emps.find((e) => e.id === id);
  if (!emp) return null;
  const t = today();
  const c = CATALOG[emp.key];
  const m = monthOf(state, emp, t);
  const b = badgeOf(state, emp, m, t);
  const max = Math.max(1, ...m.days);
  const always = "alwaysOn" in c;

  const toggleHospital = () => {
    if (emp.status === "hospital") {
      updateState((s) => setStatus(s, emp.id, "active", t));
      shell.toast(`おかえり！${nameOf(emp)}`);
    } else {
      updateState((s) => setStatus(s, emp.id, "hospital", t));
      shell.toast("修理中にしました。おだいじに");
    }
    shell.close();
  };
  const retire = () => {
    updateState((s) => setStatus(s, emp.id, "retired", t));
    shell.close();
    shell.confetti();
    shell.toast(`${nameOf(emp)}、${yearsOf(emp, t)}年間ありがとう`);
  };

  return (
    <Sheet title={fresh ? "ようこそ！" : nameOf(emp)}>
      <IdCard state={state} emp={emp} mood={fresh ? "proud" : MOOD[b.kind]} />
      <div className="bubble" style={{ margin: "12px 0 0 8px" }}>
        {fresh ? "きょうから、よろしくね！" : sayOf(emp, b.kind, t)}
      </div>
      <section className="card" style={{ marginTop: 12 }}>
        <h2>
          今月のはたらき<span className={`tag t-${b.kind}`}>{b.label}</span>
        </h2>
        <div className="big" style={{ padding: 0, textAlign: "left" }}>
          <div className="n" style={{ fontSize: 30 }}>
            {fmtH(m.sum, always)}
          </div>
        </div>
        <div className="days" aria-label="今月の日ごとのはたらき">
          {m.days.map((h, i) => {
            const d = new Date(t.getFullYear(), t.getMonth(), i + 1, 12);
            return <i key={i} className={h > usualDay(state, emp, d) * 1.2 ? "x2" : ""} style={{ height: `${Math.max(2, (h / max) * 100)}%` }} title={`${i + 1}日 ${fmtH(h)}`} />;
          })}
        </div>
        <p className="note" style={{ marginTop: 6 }}>
          日ごとの目安。赤い日はがんばりすぎた日。
        </p>
      </section>
      <div className="stack">
        <Link className="btn primary block" href={`/record?emp=${emp.id}`} onClick={shell.close}>
          📝 きょうのきろくをする
        </Link>
        <div className="two">
          <button className="btn" type="button" onClick={toggleHospital}>
            {emp.status === "hospital" ? "🔧 修理から戻った" : "🔧 故障・修理中"}
          </button>
          <button className="btn" type="button" onClick={() => setAskRetire(true)}>
            👋 買い替えた
          </button>
        </div>
        {askRetire && (
          <div className="confirm">
            買い替えると、一覧からいなくなります（うらメニューの名簿に記録は残ります）。
            <div className="two">
              <button className="btn small" type="button" onClick={() => setAskRetire(false)}>
                やめる
              </button>
              <button className="btn small primary" type="button" onClick={retire}>
                おつかれさまでした
              </button>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}

export function HireSheet() {
  const shell = useShell();
  const now = new Date().getFullYear();
  const [key, setKey] = useState<CatalogKey | null>(null);
  const [year, setYear] = useState(now - 3);
  const [usage, setUsage] = useState<Usage>("normal");
  const [room, setRoom] = useState<Room>("kitchen");
  const doHire = () => {
    if (!key) return;
    let created: Emp | null = null;
    updateState((s) => {
      const r = hire(s, { key, year, usage, room });
      created = r.emp;
      return r.state;
    });
    if (created) {
      shell.openEmp((created as Emp).id, true);
      shell.confetti();
    }
  };
  return (
    <Sheet title="家電をふやす">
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
      <div className="two">
        <div className="field" style={{ marginTop: 12 }}>
          <label htmlFor="hYear">うちに来た年</label>
          <select id="hYear" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            <YearOptions now={now} />
          </select>
        </div>
        <div className="field" style={{ marginTop: 12 }}>
          <label htmlFor="hUse">よく使う？</label>
          <select id="hUse" value={usage} onChange={(e) => setUsage(e.target.value as Usage)}>
            {(Object.keys(USAGE) as Usage[]).map((u) => (
              <option key={u} value={u}>
                {USAGE[u].label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="hRoom">いる場所</label>
        <select id="hRoom" value={room} onChange={(e) => setRoom(e.target.value as Room)}>
          {(Object.keys(ROOMS) as Room[]).map((r) => (
            <option key={r} value={r}>
              {ROOMS[r]}
            </option>
          ))}
        </select>
      </div>
      <div className="stack">
        <button className="btn primary block" type="button" disabled={!key} onClick={doHire}>
          {key ? `${CATALOG[key].name}をむかえる` : "家電をえらんでください"}
        </button>
      </div>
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
  const start = () => {
    const name = surname.trim();
    if (!name) {
      document.getElementById("oName")?.focus();
      shell.toast("苗字を入れてください");
      return;
    }
    const picks = CATALOG_KEYS.filter((k) => picked[k] !== undefined).map((k) => ({ key: k, year: yearOf(k) }));
    saveState(startState({ surname: name, family, picks }));
    shell.close();
    shell.confetti();
    shell.toast(`${name}家のかでんノート、はじまりました`);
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
        <button className="btn primary block" type="button" onClick={start} style={{ minHeight: 52 }}>
          はじめる
        </button>
      </div>
    </Sheet>
  );
}

/** うらメニュー: 株式会社〇〇家の組織図。 */
export function CompanySheet({ state }: { state: KadenState }) {
  const t = today();
  const active = state.emps.filter((e) => e.status !== "retired");
  const retired = state.emps.filter((e) => e.status === "retired");
  const rooms = (Object.keys(DEPT) as Room[]).filter((r) => active.some((e) => e.room === r));
  return (
    <Sheet title={`株式会社 ${state.company.name}`}>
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
                      {CATALOG[e.key].name}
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
    </Sheet>
  );
}
