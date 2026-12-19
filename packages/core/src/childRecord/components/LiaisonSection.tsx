"use client";

import { ChildAvatar } from "../../family/components/ChildAvatar";
import { useChildAvatarUrls } from "../../family/db/childAvatars";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Child } from "../../family/types/group";
import { WEEKDAYS } from "../../platform/date";
import { useToast } from "../../platform/components/Toast";
import { runAction } from "../../family/group/runAction";
import { fetchLiaisonSettings, saveLiaisonSettings } from "../db/liaisonMemos";
import {
  HOUR_OPTIONS,
  MASKED_NAMES_MAX_COUNT,
  RECIPIENT_LABEL_MAX,
  STYLE_EXAMPLE_MAX,
  STYLE_EXAMPLES_MAX_COUNT,
  TARGET_CHARS_OPTIONS,
  parseMaskedNames,
  type LiaisonSettings,
} from "../liaisonMemo";

// 「連絡メモ」セクション(docs/liaison-memo.md §3)。療育先などへ毎週送るメモの下書きを、記録から AI で作る設定。
// 設定は子どもごとに家族で共有する(どちらの親が変えても同じ)。オンにするときに、AI に送る内容を示して同意を取る。
export const CONSENT_TEXT = [
  "オンにすると、毎週、この子の直近1週間のあさノート・よるノートの記録(結果・タグ・メモ欄)と、試したこと・検討事項を、AI(Anthropic 社の Claude)に送って下書きを作ります。",
  "家族の方が書いた記録も使います。子どもの名前は「本人」に置き換えて送ります。写真は送りません。",
  // Anthropic の公式の説明で確かめた内容だけを書く(2026-11-27 確認。出典は docs/liaison-memo.md §10)。
  "送った内容は、AI の学習には使われません。Anthropic 社のサーバーからは通常30日以内に削除されます(同社の利用規約に反する疑いがあると自動で判定された場合は、最長2年保存されることがあります)。",
  "メモ欄に書いた友だち・先生などの名前は、「伏せたい名前」に登録すると「〇〇」に置き換えます。登録していない名前は送られることがあります(「メモ欄も使う」をオフにすると、メモ欄は送りません)。",
];

function formatDay(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}

interface Props {
  childList: Child[];
  currentUserId: string;
  onError: (message: string | null) => void;
  // オンにしたとき、この端末で連絡メモの通知を受け取れるようにする(Push の許可を求める)。
  onEnabled: () => Promise<void>;
  // 下書きの画面(/memo)へのリンク。その画面の中で使うときは渡さない(案内文のリンクを出さない)。
  memoHref?: string;
  // 設定を保存したとき(オン・オフを含む)。置かれた画面が、下書きの表示を読み直すために使う。
  onSaved?: (next: LiaisonSettings) => void;
}

export function LiaisonSection({ childList, currentUserId, onError, onEnabled, memoHref, onSaved }: Props) {
  const avatarUrls = useChildAvatarUrls(childList);
  const [settings, setSettings] = useState<Map<string, LiaisonSettings> | null>(null);
  const childIds = childList.map((c) => c.id).join(",");

  useEffect(() => {
    let active = true;
    const ids = childIds ? childIds.split(",") : [];
    runAction(() => fetchLiaisonSettings(ids), "連絡メモの設定の取得に失敗しました", onError).then((result) => {
      if (active && result.ok) setSettings(result.value);
    });
    return () => {
      active = false;
    };
  }, [childIds, onError]);

  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-[var(--surface-2)] p-4" aria-labelledby="liaison-heading">
      <h2 id="liaison-heading" className="text-sm font-semibold text-[var(--sub)]">
        連絡メモ
      </h2>
      <p className="text-xs text-[var(--sub)]">
        療育先などへ毎週送るメモの下書きを、直近1週間の記録から作って、決めた曜日・時刻にお知らせします。
        {memoHref ? (
          <>
            下書きは<Link href={memoHref} className="underline">連絡メモ</Link>の画面で直して使えます。
          </>
        ) : (
          "下書きは、この画面の上で直して使えます。"
        )}
      </p>
      {childList.length === 0 && <p className="text-xs text-[var(--sub)]">先にお子さまを登録してください。</p>}
      {settings &&
        childList.map((child) => {
          const value = settings.get(child.id);
          if (!value) return null;
          return (
            <LiaisonChildCard
              key={child.id}
              child={child}
              showName={childList.length > 1}
              avatarUrls={avatarUrls}
              value={value}
              currentUserId={currentUserId}
              onError={onError}
              onSaved={(next) => {
                setSettings(new Map(settings).set(child.id, next));
                onSaved?.(next);
              }}
              onEnabled={onEnabled}
            />
          );
        })}
    </section>
  );
}

// 設定を保存するときに送る形と、変わったかどうかを比べるための形(サーバーが空白を削る・空の見本を落とすのに合わせる)。
function withMaskedNames(draft: LiaisonSettings, namesText: string): LiaisonSettings {
  return { ...draft, maskedNames: parseMaskedNames(namesText) };
}
function comparable(s: LiaisonSettings): string {
  return JSON.stringify([
    s.enabled,
    s.weekday,
    s.hour,
    s.targetChars,
    s.recipientLabel.trim(),
    s.includeMemo,
    s.styleExamples.map((e) => e.trim()).filter(Boolean),
    s.maskedNames.map((n) => n.trim()).filter(Boolean),
  ]);
}

// 保存のしかたは「変えたらその場で保存」にそろえる(#548 の案A)。
// - オン/オフ・曜日・時刻・文字数・メモ欄も使う: 変えた瞬間に保存する(オンは同意の確認のあと)。
// - 宛先の呼び名・書き方の見本・伏せたい名前(文字の欄): 入力を終えて欄を離れたときに保存する(1文字ごとに送らない)。
//   欄を離れずに画面を移ったときも、この部品が外れるときに保存する。
// - 保存できたことは、毎回共通のトーストで知らせる。続けて変えたときは、保存を1つずつ順に送る(古い結果で上書きしない)。
function LiaisonChildCard({
  child,
  showName,
  avatarUrls,
  value,
  currentUserId,
  onError,
  onSaved,
  onEnabled,
}: {
  child: Child;
  showName: boolean;
  avatarUrls: Map<string, string>;
  value: LiaisonSettings;
  currentUserId: string;
  onError: (message: string | null) => void;
  onSaved: (next: LiaisonSettings) => void;
  onEnabled: () => Promise<void>;
}) {
  const showToast = useToast();
  const [draft, setDraft] = useState(value);
  // 伏せたい名前は、入力中の区切り(改行・読点)を崩さないよう、文字列のまま持ち、保存するときに配列にする。
  const [namesText, setNamesText] = useState(value.maskedNames.join("\n"));
  const [askingConsent, setAskingConsent] = useState(false);
  const [saving, setSaving] = useState(false);

  // 非同期の保存の途中でも最新の入力を読めるよう、画面の値を ref にも持つ。
  const localRef = useRef({ draft: value, namesText: value.maskedNames.join("\n") });
  const lastSavedRef = useRef(comparable(value));
  const inFlightRef = useRef(false);
  const queuedRef = useRef<string | null>(null);
  const callbacksRef = useRef({ onError, onSaved, showToast });
  useEffect(() => {
    callbacksRef.current = { onError, onSaved, showToast };
  });

  function update(patch: Partial<LiaisonSettings>) {
    const next = { ...localRef.current.draft, ...patch };
    localRef.current = { ...localRef.current, draft: next };
    setDraft(next);
  }
  function updateNames(text: string) {
    localRef.current = { ...localRef.current, namesText: text };
    setNamesText(text);
  }

  // いまの入力を保存する。保存中に呼ばれたら、終わったあとにもう一度だけ最新の入力を保存する。
  const commit = useCallback(async (message = "保存しました"): Promise<boolean> => {
    if (inFlightRef.current) {
      queuedRef.current = message;
      return true;
    }
    // 変わっていなければ送らない(選び直して元に戻した・欄を離れただけ、など)。
    if (comparable(withMaskedNames(localRef.current.draft, localRef.current.namesText)) === lastSavedRef.current) return true;
    inFlightRef.current = true;
    setSaving(true);
    let ok = true;
    let nextMessage: string | null = message;
    while (nextMessage !== null) {
      const sending = withMaskedNames(localRef.current.draft, localRef.current.namesText);
      const key = comparable(sending);
      if (key === lastSavedRef.current) break;
      const { onError: reportError } = callbacksRef.current;
      reportError(null);
      const result = await runAction(() => saveLiaisonSettings(sending), "連絡メモの設定の保存に失敗しました", reportError);
      if (!result.ok) {
        ok = false;
        break;
      }
      lastSavedRef.current = comparable(result.value);
      // 保存のあいだに入力が進んでいなければ、サーバーの値(空白を削ったもの・同意した人)で表示をそろえる。
      if (comparable(withMaskedNames(localRef.current.draft, localRef.current.namesText)) === key) {
        localRef.current = { draft: result.value, namesText: result.value.maskedNames.join("\n") };
        setDraft(result.value);
        setNamesText(result.value.maskedNames.join("\n"));
      } else {
        // 同意した人・日時だけは、表示中の入力に取り込む。
        update({ consentedAt: result.value.consentedAt, consentedBy: result.value.consentedBy });
      }
      callbacksRef.current.onSaved(result.value);
      callbacksRef.current.showToast(nextMessage);
      nextMessage = queuedRef.current;
      queuedRef.current = null;
    }
    inFlightRef.current = false;
    setSaving(false);
    return ok;
    // update は ref と setState だけを使うので、作り直さない。
  }, []);

  // 文字の欄を離れずに画面を移ったときも、入力を失わないよう保存する。
  useEffect(() => () => void commit(), [commit]);

  async function enable() {
    setAskingConsent(false);
    update({ enabled: true });
    if (await commit("オンにしました")) await onEnabled();
    else update({ enabled: false });
  }

  const label = showName ? `${child.name}の連絡メモ` : "連絡メモの下書き";
  const exampleSlots = Array.from({ length: STYLE_EXAMPLES_MAX_COUNT }, (_, i) => draft.styleExamples[i] ?? "");

  return (
    <div className="flex flex-col gap-3 rounded-xl bg-[var(--surface)] px-4 py-3 text-sm">
      <label className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 font-medium">
          {showName && <ChildAvatar name={child.name} url={child.avatar_path ? avatarUrls.get(child.avatar_path) : null} size={24} />}
          {label}
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label={label}
          checked={draft.enabled}
          disabled={saving}
          onChange={(event) => {
            if (event.target.checked) {
              setAskingConsent(true);
            } else {
              update({ enabled: false });
              void commit("オフにしました");
            }
          }}
          className="h-5 w-5 accent-[var(--accent)]"
        />
      </label>

      {askingConsent && (
        <div className="flex flex-col gap-2 rounded-lg border border-[var(--line)] p-3 text-xs" role="dialog" aria-label="AI に送る内容の確認">
          {CONSENT_TEXT.map((line) => (
            <p key={line}>{line}</p>
          ))}
          <div className="mt-1 flex gap-2">
            <button
              type="button"
              onClick={() => void enable()}
              className="flex-1 rounded-full bg-[var(--accent-strong)] py-2 font-semibold text-[var(--accent-ink)]"
            >
              同意してオンにする
            </button>
            <button type="button" onClick={() => setAskingConsent(false)} className="flex-1 rounded-full border border-[var(--line)] py-2">
              やめる
            </button>
          </div>
        </div>
      )}

      {draft.enabled && draft.consentedAt && (
        <p className="text-xs text-[var(--sub)]">
          {draft.consentedBy === currentUserId ? "あなた" : "家族の方"}が{formatDay(draft.consentedAt)}にオンにしました。
          家族のどなたでもオフにできます。
        </p>
      )}

      {draft.enabled && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-xs text-[var(--sub)]">
              曜日
              <select
                value={draft.weekday}
                onChange={(e) => {
                  update({ weekday: Number(e.target.value) });
                  void commit();
                }}
                className="rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-2 py-1.5 text-base text-[var(--ink)]"
              >
                {WEEKDAYS.map((w, i) => (
                  <option key={w} value={i}>
                    {w}曜日
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-[var(--sub)]">
              時刻
              <select
                value={draft.hour}
                onChange={(e) => {
                  update({ hour: Number(e.target.value) });
                  void commit();
                }}
                className="rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-2 py-1.5 text-base text-[var(--ink)]"
              >
                {HOUR_OPTIONS.map((h) => (
                  <option key={h} value={h}>
                    {h}:00
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-[var(--sub)]">
              文字数(おうちでのご様子)
              <select
                value={draft.targetChars}
                onChange={(e) => {
                  update({ targetChars: Number(e.target.value) });
                  void commit();
                }}
                className="rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-2 py-1.5 text-base text-[var(--ink)]"
              >
                {TARGET_CHARS_OPTIONS.map((n) => (
                  <option key={n} value={n}>
                    {n}字程度
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-[var(--sub)]">
              宛先の呼び名
              <input
                value={draft.recipientLabel}
                maxLength={RECIPIENT_LABEL_MAX}
                onChange={(e) => update({ recipientLabel: e.target.value })}
                onBlur={() => void commit()}
                className="rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-2 py-1.5 text-base text-[var(--ink)]"
              />
            </label>
          </div>

          <label className="flex items-center justify-between gap-3 text-xs">
            <span>メモ欄も使う(オフなら、結果とタグだけを送ります)</span>
            <input
              type="checkbox"
              checked={draft.includeMemo}
              onChange={(e) => {
                update({ includeMemo: e.target.checked });
                void commit();
              }}
              className="h-5 w-5 accent-[var(--accent)]"
            />
          </label>

          <details className="text-xs">
            <summary className="cursor-pointer text-[var(--sub)]">書き方の見本(任意)</summary>
            <p className="mt-2 text-[var(--sub)]">
              これまでに送った文面を貼っておくと、文体を合わせます。「送った」にした文面がたまると、そちらを優先します。
            </p>
            {exampleSlots.map((example, i) => (
              <textarea
                key={i}
                aria-label={`書き方の見本${i + 1}`}
                value={example}
                maxLength={STYLE_EXAMPLE_MAX}
                rows={3}
                onChange={(e) => {
                  const next = [...exampleSlots];
                  next[i] = e.target.value;
                  update({ styleExamples: next });
                }}
                onBlur={() => void commit()}
                className="mt-2 w-full rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-2 py-1.5 text-base"
              />
            ))}
          </details>

          <details className="text-xs">
            <summary className="cursor-pointer text-[var(--sub)]">伏せたい名前(任意)</summary>
            <p className="mt-2 text-[var(--sub)]">
              お子さまの呼び名・愛称や、メモ欄に書くことのある友だち・先生などの名前を、1行に1つ書いてください(最大{MASKED_NAMES_MAX_COUNT}件)。AI に送る前に「〇〇」に置き換えます。登録したお子さまの名前は、ここに書かなくても「本人」「きょうだい」に置き換えます。
            </p>
            <textarea
              aria-label="伏せたい名前"
              value={namesText}
              rows={3}
              placeholder={"例: ともくん\n田中"}
              onChange={(e) => updateNames(e.target.value)}
              onBlur={() => void commit()}
              className="mt-2 w-full rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-2 py-1.5 text-base"
            />
          </details>

          <p className="text-xs text-[var(--sub)]">
            変えた内容は、その場で保存されます(文字の欄は、入力を終えて欄を離れたときに保存します)。
          </p>
        </>
      )}
    </div>
  );
}
