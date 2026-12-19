"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { DraftResumeNotice } from "@note/core/platform/components/UnsavedChanges";
import { useFormDraft } from "@note/core/platform/formDraft";
import { CATALOG, EVENT_KINDS, type EventKind } from "@/lib/catalog";
import { ds } from "@/lib/dates";
import { PHOTO_MAX_SIDE, imageFiles, resizeImage } from "@/lib/images";
import { AMOUNT, EVENT_DATE, WARRANTY_DATE, inDateRange, rangeLabel } from "@/lib/limits";
import { addEvent, editEvent, randomId, removePhoto, type Emp, type KadenEvent, type KadenState } from "@/lib/state";
import { attachPhoto, commitState, currentState } from "@/lib/store";
import { PhotoThumbs, today } from "./parts";
import { useShell } from "./shellContext";

export const MAX_PHOTOS = 3;

const KIND_HINT: Record<EventKind, string> = {
  bought: "買った日・お店・金額・保証書の写真など",
  care: "どこをお手入れしたか",
  broke: "どんなふうに調子が悪いか",
  repaired: "直した人・かかったお金・修理明細の写真など",
  disposed: "買い替え・譲る・捨てるなど、手放した理由",
};

const MEMO_PLACEHOLDER: Record<EventKind, string> = {
  bought: "例：新生活で購入。5年保証つき",
  care: "例：フィルターを水洗いした",
  broke: "例：電源が入らない。エラー表示 E3",
  repaired: "例：メーカー修理。基板を交換",
  disposed: "例：新しいものに買い替え。リサイクルに出した",
};

type Fields = { date: string; memo: string; amount: string; shop: string; careKey: string; warranty: string };

const isFields = (v: unknown): v is Fields =>
  typeof v === "object" && v !== null && (["date", "memo", "amount", "shop", "careKey", "warranty"] as const).every((k) => typeof (v as Record<string, unknown>)[k] === "string");

/** できごとを残す・直すフォーム。新規は emp と kind を、直すときは event を渡す。 */
export function EventForm({
  state,
  emp,
  kind,
  event,
  onDone,
  onDirtyChange,
}: {
  state: KadenState;
  emp: Emp;
  kind: EventKind;
  event?: KadenEvent;
  onDone: () => void;
  /** 入力が初めの状態から変わったか(離れる前の確認に使う。#514)。 */
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const shell = useShell();
  const t = today();
  const [initial] = useState<Fields>(() => ({
    date: event?.date ?? ds(t),
    memo: event?.memo ?? "",
    amount: event?.amount != null ? String(event.amount) : "",
    shop: event?.shop ?? "",
    careKey: event?.careKey ?? CATALOG[emp.key].care[0]?.k ?? "",
    warranty: event?.warrantyUntil ?? "",
  }));
  const [date, setDate] = useState(initial.date);
  const [memo, setMemo] = useState(initial.memo);
  const [amount, setAmount] = useState(initial.amount);
  const [shop, setShop] = useState(initial.shop);
  const [careKey, setCareKey] = useState(initial.careKey);
  const [warranty, setWarranty] = useState(initial.warranty);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  // 送れなかったときの理由(#588)。入れた内容は残し、ボタンを「もう一度送る」にする。
  const [failed, setFailed] = useState<string | null>(null);
  // 新しく残すできごとの id。もう一度送るときも同じ id を使い、前の送信がサーバーに届いていたら二重に足さない(#588)。
  const [newEventId] = useState(() => randomId());
  // 外す印を付けた保存済みの写真。「直す」を押したときに消す(押さずに閉じれば残る。#516)。
  const [removedPaths, setRemovedPaths] = useState<ReadonlySet<string>>(new Set());
  const fileRef = useRef<HTMLInputElement>(null);
  const hasMoney = kind === "bought" || kind === "repaired";

  const fields = useMemo<Fields>(() => ({ date, memo, amount, shop, careKey, warranty }), [date, memo, amount, shop, careKey, warranty]);
  const fieldsDirty = (Object.keys(initial) as (keyof Fields)[]).some((k) => initial[k] !== fields[k]);
  const dirty = fieldsDirty || files.length > 0 || removedPaths.size > 0;
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  const setFields = (v: Fields) => {
    setDate(v.date);
    setMemo(v.memo);
    setAmount(v.amount);
    setShop(v.shop);
    setCareKey(v.careKey);
    setWarranty(v.warranty);
  };
  // 新しく残すときは、入力途中の内容を端末に残し、端末の「戻る」で離れても続きから再開できるようにする(#514。写真は残せない)。
  const draft = useFormDraft(event ? null : `kaden:event-draft:${emp.id}:${kind}`, fields, { dirty: fieldsDirty, isValid: isFields, onRestore: setFields });

  const saved = event ? state.photos.filter((p) => p.event === event.id) : [];
  const room = MAX_PHOTOS - saved.filter((p) => !removedPaths.has(p.path)).length - files.length;
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  const pick = (list: FileList | null) => {
    const imgs = imageFiles(list);
    if (!imgs.length) return;
    setFiles((prev) => [...prev, ...imgs].slice(0, MAX_PHOTOS - saved.filter((p) => !removedPaths.has(p.path)).length));
    if (fileRef.current) fileRef.current.value = "";
  };

  const send = async (eventId: string) => {
    for (const f of files) {
      try {
        const img = await resizeImage(f, PHOTO_MAX_SIDE);
        await attachPhoto(eventId, img.blob);
      } catch (e) {
        console.error(e);
        reportHandledError("kaden/photo-resize", e);
        shell.toast("写真を送れませんでした。あとから付け足せます");
      }
    }
  };

  const submit = async () => {
    const yenValue = amount.trim() === "" ? null : Math.round(Number(amount));
    if (hasMoney && yenValue !== null && (!Number.isFinite(yenValue) || yenValue < AMOUNT.min || yenValue > AMOUNT.max)) {
      shell.toast(`金額は${AMOUNT.min}〜${AMOUNT.max.toLocaleString("ja-JP")}円で入れてください`);
      return;
    }
    if (!date) {
      shell.toast("日付を入れてください");
      return;
    }
    // サーバーが受け付けない日付は、送る前に止める(入れた内容は残す。#482)。
    if (!inDateRange(date, EVENT_DATE)) {
      shell.toast(`日付は${rangeLabel(EVENT_DATE)}の間で入れてください`);
      return;
    }
    if (kind === "bought" && warranty && !inDateRange(warranty, WARRANTY_DATE)) {
      shell.toast(`保証の期限は${rangeLabel(WARRANTY_DATE)}の間で入れてください`);
      return;
    }
    const values = {
      date,
      memo: memo.trim() || null,
      amount: hasMoney ? yenValue : null,
      shop: shop.trim() || null,
      careKey: kind === "care" ? careKey || null : null,
      warrantyUntil: kind === "bought" && warranty ? warranty : null,
    };
    setBusy(true);
    setFailed(null);
    try {
      // サーバーに保存し終えてから「残しました」を出す。送れなかったら画面を移らず、入れた内容を残す(#588)。
      const id = event ? event.id : newEventId;
      const result = await commitState((s) => {
        if (event) return saved.filter((p) => removedPaths.has(p.path)).reduce((acc, p) => removePhoto(acc, p.id), editEvent(s, event.id, values));
        // 前の送信が届いていたら(読み直した状態にある)、足さずに中身を合わせる。
        if (s.events.some((e) => e.id === id)) return editEvent(s, id, values);
        return addEvent(s, { emp: emp.id, kind, ...values }, () => id).state;
      });
      if (!result.ok) {
        setFailed(result.message);
        return;
      }
      await send(id);
      if (event) {
        shell.toast("直しました");
      } else {
        draft.clear();
        shell.toast(`${EVENT_KINDS[kind].label}を残しました`);
        if (kind === "repaired") shell.confetti();
      }
      onDone();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {draft.restored && (
        <div style={{ marginBottom: 8 }}>
          <DraftResumeNotice
            message="前回の入力途中から再開しました。"
            onDiscard={() => {
              setFields(initial);
              draft.clear();
            }}
          />
        </div>
      )}
      <p className="hint" style={{ margin: "0 0 4px" }}>{KIND_HINT[kind]}</p>
      <div className="two">
        <div className="field">
          <label htmlFor="evDate">日付</label>
          <input id="evDate" type="date" value={date} min={EVENT_DATE.min} max={ds(new Date(t.getFullYear() + 1, 11, 31))} onChange={(e) => setDate(e.target.value)} />
        </div>
        {hasMoney ? (
          <div className="field">
            <label htmlFor="evAmount">金額（円・税込）</label>
            <input id="evAmount" type="number" inputMode="numeric" min={AMOUNT.min} max={AMOUNT.max} step={1} placeholder="わかれば" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
        ) : kind === "care" ? (
          <div className="field">
            <label htmlFor="evCare">お手入れの項目</label>
            <select id="evCare" value={careKey} onChange={(e) => setCareKey(e.target.value)}>
              {CATALOG[emp.key].care.map((c) => (
                <option key={c.k} value={c.k}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>
      {(hasMoney || kind === "disposed") && (
        <div className="field">
          <label htmlFor="evShop">{kind === "bought" ? "お店" : kind === "repaired" ? "直してくれたところ" : "引き取り先・譲った先"}</label>
          <input id="evShop" maxLength={40} placeholder="例：〇〇電器" value={shop} onChange={(e) => setShop(e.target.value)} />
        </div>
      )}
      {kind === "bought" && (
        <div className="field">
          <label htmlFor="evWarranty">保証の期限</label>
          <input id="evWarranty" type="date" value={warranty} min={WARRANTY_DATE.min} max={WARRANTY_DATE.max} onChange={(e) => setWarranty(e.target.value)} />
        </div>
      )}
      <div className="field">
        <label htmlFor="evMemo">メモ</label>
        <textarea id="evMemo" maxLength={500} placeholder={MEMO_PLACEHOLDER[kind]} value={memo} onChange={(e) => setMemo(e.target.value)} />
      </div>
      <div className="field">
        <label>写真<small style={{ fontWeight: 500, color: "var(--sub)" }}>（レシート・保証書など。{MAX_PHOTOS}枚まで）</small></label>
        <PhotoThumbs
          paths={saved.map((p) => p.path)}
          removed={removedPaths}
          onRemove={(path) => setRemovedPaths((prev) => new Set(prev).add(path))}
          onRestore={(path) =>
            setRemovedPaths((prev) => {
              const next = new Set(prev);
              next.delete(path);
              return next;
            })
          }
        />
        {previews.length > 0 && (
          <div className="thumbs">
            {previews.map((u, i) => (
              <span className="th" key={u}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={u} alt="えらんだ写真" />
                <button type="button" className="rm" aria-label="この写真をやめる" onClick={() => setFiles((f) => f.filter((_, j) => j !== i))}>
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        {room > 0 && (
          <>
            <input ref={fileRef} id="evPhoto" type="file" accept="image/*" multiple hidden onChange={(e) => pick(e.target.files)} />
            <button className="btn small" type="button" style={{ justifySelf: "start", marginTop: 6 }} onClick={() => fileRef.current?.click()}>
              📷 写真をえらぶ
            </button>
          </>
        )}
      </div>
      <div className="stack">
        {failed && (
          <p role="alert" className="notice" id="evFailed" style={{ display: "block" }}>
            {failed}
            <br />
            入れた内容は残っています。通信を確かめて、「もう一度送る」を押してください。
          </p>
        )}
        <button className="btn primary block" type="button" disabled={busy} aria-describedby={failed ? "evFailed" : undefined} onClick={() => void submit()} style={{ minHeight: 52 }}>
          {busy ? "保存しています…" : failed ? "もう一度送る" : event ? "直す" : `${EVENT_KINDS[kind].label}を残す`}
        </button>
      </div>
    </div>
  );
}

/** 画面の外から最新を読む(写真の送信中に状態が変わるため)。 */
export function latestEvent(id: string): KadenEvent | undefined {
  try {
    return currentState().events.find((e) => e.id === id);
  } catch {
    return undefined;
  }
}
