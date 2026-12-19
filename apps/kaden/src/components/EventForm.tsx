"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { CATALOG, EVENT_KINDS, type EventKind } from "@/lib/catalog";
import { ds } from "@/lib/dates";
import { PHOTO_MAX_SIDE, imageFiles, resizeImage } from "@/lib/images";
import { AMOUNT, EVENT_DATE, WARRANTY_DATE, inDateRange, rangeLabel } from "@/lib/limits";
import { addEvent, editEvent, removePhoto, type Emp, type KadenEvent, type KadenState } from "@/lib/state";
import { attachPhoto, currentState, updateState } from "@/lib/store";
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

/** できごとを残す・直すフォーム。新規は emp と kind を、直すときは event を渡す。 */
export function EventForm({ state, emp, kind, event, onDone }: { state: KadenState; emp: Emp; kind: EventKind; event?: KadenEvent; onDone: () => void }) {
  const shell = useShell();
  const t = today();
  const [date, setDate] = useState(event?.date ?? ds(t));
  const [memo, setMemo] = useState(event?.memo ?? "");
  const [amount, setAmount] = useState(event?.amount != null ? String(event.amount) : "");
  const [shop, setShop] = useState(event?.shop ?? "");
  const [careKey, setCareKey] = useState(event?.careKey ?? CATALOG[emp.key].care[0]?.k ?? "");
  const [warranty, setWarranty] = useState(event?.warrantyUntil ?? "");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  // 外す印を付けた保存済みの写真。「直す」を押したときに消す(押さずに閉じれば残る。#516)。
  const [removedPaths, setRemovedPaths] = useState<ReadonlySet<string>>(new Set());
  const fileRef = useRef<HTMLInputElement>(null);
  const hasMoney = kind === "bought" || kind === "repaired";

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
    try {
      if (event) {
        updateState((s) => editEvent(s, event.id, values));
        for (const p of saved) if (removedPaths.has(p.path)) updateState((s) => removePhoto(s, p.id));
        await send(event.id);
        shell.toast("直しました");
      } else {
        let id = "";
        updateState((s) => {
          const r = addEvent(s, { emp: emp.id, kind, ...values });
          id = r.event.id;
          return r.state;
        });
        await send(id);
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
        <button className="btn primary block" type="button" disabled={busy} onClick={() => void submit()} style={{ minHeight: 52 }}>
          {event ? "直す" : `${EVENT_KINDS[kind].label}を残す`}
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
