"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { AutoGrowTextarea } from "@note/core/platform/components/AutoGrowTextarea";
import { describeErrorForUser } from "@note/core/platform/errors";
import { BalloonBall, balloonHex } from "@/components/Balloon";
import { LinkFields } from "@/components/LinkFields";
import { PhotoField, type PhotoThumb } from "@/components/PhotoField";
import { createDream, updateDream, validateDreamInput, type DreamInput } from "@/lib/db/dreams";
import { MAX_LINKS, MAX_PHOTOS, validateLink, type DreamLink, type DreamPhoto } from "@/lib/db/media";
import { NEW_DREAM_DRAFT, clearDreamDraft, loadDreamDraft, saveDreamDraft } from "@/lib/dreamDraft";
import {
  BALLOON_COLORS,
  LABELS,
  LABEL_COLORS,
  MAX_MEMO_LENGTH,
  MAX_TITLE_LENGTH,
  MAX_TRIGGER_LENGTH,
  ageOptions,
  findPerson,
  personKey,
  targetYearOf,
  yearOptions,
  type AgePerson,
  type DreamWhen,
  type WhenKind,
} from "@/lib/dreams";
import { EMOJI_LIST, firstGrapheme, suggestEmojis } from "@/lib/emoji";
import { ImageResizeError, resizeToJpeg, type ResizedImage } from "@/lib/image/resize";
import { diffLinks, hasMediaChanges, isBlankLink, saveDreamMedia, type LinkDraft, type MediaResult } from "@/lib/saveDreamMedia";

/** 直す画面を開いたときの、保存済みの写真とリンク。 */
export interface InitialMedia {
  photos: DreamPhoto[];
  links: DreamLink[];
  /** 写真の表示用 URL(写真のパス → 署名付き URL)。 */
  urls: ReadonlyMap<string, string>;
}

const NO_MEDIA: InitialMedia = { photos: [], links: [], urls: new Map() };

interface NewPhoto {
  key: string;
  image: ResizedImage;
  /** 端末の中の表示用 URL(URL.createObjectURL)。 */
  preview: string;
}

function toLinkDrafts(links: readonly DreamLink[]): LinkDraft[] {
  return links.map((l) => ({ id: l.id, url: l.url, title: l.title ?? "" }));
}

/** 保存したあとに開く詳細の URL。写真・リンクの一部を保存できなかったときは、その数を付ける(§11 Y37)。 */
export function detailHref(id: string, result: MediaResult | null): string {
  const params = new URLSearchParams({ id });
  if (result && result.photoFailed > 0) params.set("photoFailed", String(result.photoFailed));
  if (result && result.linkFailed > 0) params.set("linkFailed", String(result.linkFailed));
  return `/item?${params.toString()}`;
}

/** 「🎈 空へ放つ」のあと、風船が飛んでいく時間(globals.css の yume-flyaway と同じ)。 */
export const FLY_AWAY_MS = 1300;

const FIELD = "rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-base";
const INPUT = `w-full ${FIELD}`;
const PILL =
  "flex-none rounded-full bg-[var(--surface-2)] px-3.5 py-1.5 text-[13px] font-bold whitespace-nowrap text-[var(--sub)] aria-pressed:bg-[var(--accent)] aria-pressed:text-[var(--accent-ink)]";

const WHEN_KINDS: readonly { value: WhenKind; name: string }[] = [
  { value: "year", name: "年" },
  { value: "age", name: "年齢" },
  { value: "trigger", name: "きっかけ" },
  { value: "undecided", name: "未定" },
];

/** 書くほど、見本の風船がふくらむ(上限あり。SPEC §6.3)。 */
export function inflateScale(title: string, memo: string): number {
  const amount = Math.min(1, (title.trim().length + memo.trim().length / 8) / 24);
  return Math.round((0.75 + amount * 0.55) * 100) / 100;
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function Field({ label, note, htmlFor, children }: { label: string; note?: string; htmlFor?: string; children: ReactNode }) {
  const head = (
    <>
      {label}
      {note && <small className="ml-1.5 text-[11px] font-medium">{note}</small>}
    </>
  );
  return (
    <div className="flex flex-col gap-1.5">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="text-[13px] font-bold text-[var(--sub)]">
          {head}
        </label>
      ) : (
        <span className="text-[13px] font-bold text-[var(--sub)]">{head}</span>
      )}
      {children}
    </div>
  );
}

/**
 * ゆめを足す・直す画面の入力(docs/SPEC.md §4〜§6・§9.3)。
 * 入力途中の内容は、利用者・ゆめごとにこの端末に残す。保存できたら下書きを消す。
 * 足すときは、保存できたら風船が空へ飛んでいく動きのあと一覧へ戻る。直すときは動きを出さず、詳細へ戻る。
 */
export function DreamForm({
  mode,
  dreamId,
  initial,
  initialMedia = NO_MEDIA,
  me,
  people,
  currentYear,
}: {
  mode: "new" | "edit";
  /** 直すときの、ゆめの id。 */
  dreamId?: string;
  initial: DreamInput;
  /** 直すときの、保存済みの写真とリンク。 */
  initialMedia?: InitialMedia;
  me: string;
  people: readonly AgePerson[];
  currentYear: number;
}) {
  const router = useRouter();
  const draftKey = mode === "edit" && dreamId ? dreamId : NEW_DREAM_DRAFT;
  const [restored] = useState(() => loadDreamDraft(me, draftKey));
  const [form, setForm] = useState<DreamInput>(() => restored?.form ?? initial);
  const [newId] = useState(() => restored?.newId ?? crypto.randomUUID());
  const [showRestored, setShowRestored] = useState(!!restored);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [flying, setFlying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moreEmojis, setMoreEmojis] = useState(false);
  const [freeEmoji, setFreeEmoji] = useState("");
  const [links, setLinks] = useState<LinkDraft[]>(() => restored?.links ?? toLinkDrafts(initialMedia.links));
  const [keptPhotos, setKeptPhotos] = useState<DreamPhoto[]>(initialMedia.photos);
  const [newPhotos, setNewPhotos] = useState<NewPhoto[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [savingMedia, setSavingMedia] = useState(false);
  const flyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previews = useRef<string[]>([]);

  useEffect(
    () => () => {
      if (flyTimer.current) clearTimeout(flyTimer.current);
      for (const url of previews.current) URL.revokeObjectURL(url);
    },
    [],
  );

  // 書き換えたら、端末に残す(画面を閉じても、保存に失敗しても、続きから書けるように)。写真は残さない(Y33)。
  useEffect(() => {
    if (!dirty || saving || flying) return;
    saveDreamDraft(me, draftKey, { form, links, newId: mode === "new" ? newId : undefined, savedAt: new Date().toISOString() });
  }, [dirty, saving, flying, form, links, me, draftKey, mode, newId]);

  const photoCount = keptPhotos.length + newPhotos.length;
  const thumbs: PhotoThumb[] = [
    ...keptPhotos.map((p) => ({ key: p.id, url: initialMedia.urls.get(p.path) })),
    ...newPhotos.map((p) => ({ key: p.key, url: p.preview })),
  ];

  function changeLinks(next: LinkDraft[]) {
    setLinks(next);
    setDirty(true);
    setError(null);
  }

  async function addPhotos(files: File[]) {
    setError(null);
    const room = MAX_PHOTOS - photoCount;
    const accepted = files.slice(0, Math.max(0, room));
    const problems: string[] = [];
    if (files.length > accepted.length) problems.push(`写真は${MAX_PHOTOS}枚までです。`);
    setPreparing(true);
    const added: NewPhoto[] = [];
    for (const file of accepted) {
      try {
        const image = await resizeToJpeg(file);
        const preview = URL.createObjectURL(image.blob);
        previews.current.push(preview);
        added.push({ key: crypto.randomUUID(), image, preview });
      } catch (e) {
        if (!(e instanceof ImageResizeError)) {
          console.error(e);
          reportHandledError("form/yume-photo-resize", e);
        }
        const message =
          e instanceof ImageResizeError && e.reason === "too-large" ? "大きすぎる写真がありました。" : "読み込めない写真がありました。";
        if (!problems.includes(message)) problems.push(message);
      }
    }
    setNewPhotos((prev) => [...prev, ...added]);
    setPreparing(false);
    if (problems.length > 0) setError(problems.join(""));
  }

  function removePhoto(key: string) {
    setKeptPhotos((prev) => prev.filter((p) => p.id !== key));
    setNewPhotos((prev) => {
      const target = prev.find((p) => p.key === key);
      if (target) URL.revokeObjectURL(target.preview);
      return prev.filter((p) => p.key !== key);
    });
  }

  function update(patch: Partial<DreamInput>) {
    setForm((prev) => ({ ...prev, ...patch }));
    setDirty(true);
    setError(null);
  }

  function updateWhen(patch: Partial<DreamWhen>) {
    setForm((prev) => ({ ...prev, when: { ...prev.when, ...patch } }));
    setDirty(true);
    setError(null);
  }

  function startOver() {
    clearDreamDraft(me, draftKey);
    setForm(initial);
    setLinks(toLinkDrafts(initialMedia.links));
    setKeptPhotos(initialMedia.photos);
    setNewPhotos([]);
    setDirty(false);
    setShowRestored(false);
    setError(null);
  }

  const person = findPerson(people, form.when);
  const canUseAge = people.length > 0 || form.when.kind === "age";
  const suggestions = suggestEmojis(`${form.title} ${form.memo}`);
  const shownEmoji = form.emoji ?? suggestions[0] ?? "✨";
  const shownColor = form.color ?? LABEL_COLORS[form.label];

  function chooseKind(kind: WhenKind) {
    if (kind === "year") updateWhen({ kind, year: form.when.year ?? currentYear });
    else if (kind === "age") {
      const p = person ?? people[0];
      const ages = ageOptions(p, null);
      updateWhen({
        kind,
        childId: p?.kind === "child" ? p.id : null,
        userId: p?.kind === "user" ? p.id : null,
        age: form.when.age !== null && ages.includes(form.when.age) ? form.when.age : (ages[0] ?? null),
      });
    } else updateWhen({ kind });
  }

  function choosePerson(key: string) {
    const p = people.find((x) => personKey(x) === key);
    if (!p) return;
    const ages = ageOptions(p, null);
    updateWhen({
      childId: p.kind === "child" ? p.id : null,
      userId: p.kind === "user" ? p.id : null,
      age: form.when.age !== null && ages.includes(form.when.age) ? form.when.age : (ages[0] ?? null),
    });
  }

  async function save() {
    const input: DreamInput = { ...form, emoji: form.emoji ?? suggestions[0] ?? null };
    const filled = links.filter((l) => !isBlankLink(l));
    const problem =
      validateDreamInput(input) ??
      (filled.length > MAX_LINKS ? `リンクは${MAX_LINKS}件までです` : null) ??
      filled.map((l) => validateLink(l)).find((p) => p !== null) ??
      null;
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (mode === "new") await createDream(newId, input);
      else if (dreamId) await updateDream(dreamId, input);
    } catch (e) {
      console.error(e);
      reportHandledError(mode === "new" ? "save/yume-item-create" : "save/yume-item-update", e);
      // 入力は残したまま(下書きにも残る)知らせる。
      setError(describeErrorForUser(e, "保存できませんでした。もう一度お試しください。"));
      setSaving(false);
      return;
    }
    // ゆめの文字は保存できた。写真・リンクの変化をまとめて反映し、一部が失敗しても先へ進んで知らせる(Y37)。
    const itemId = mode === "new" ? newId : (dreamId ?? "");
    const { removeIds, add } = diffLinks(initialMedia.links, links);
    const changes = {
      removePhotos: initialMedia.photos.filter((p) => !keptPhotos.some((k) => k.id === p.id)),
      addPhotos: newPhotos.map((p) => p.image),
      removeLinkIds: removeIds,
      addLinks: add,
    };
    let result: MediaResult | null = null;
    if (hasMediaChanges(changes)) {
      setSavingMedia(true);
      result = await saveDreamMedia(me, itemId, changes);
    }
    clearDreamDraft(me, draftKey);
    const failed = result !== null && result.photoFailed + result.linkFailed > 0;
    const next = mode === "edit" || failed ? detailHref(itemId, result) : "/";
    if (mode === "edit" || prefersReducedMotion()) {
      router.replace(next);
      return;
    }
    setFlying(true);
    flyTimer.current = setTimeout(() => router.replace(next), FLY_AWAY_MS);
  }

  const busy = saving || flying || preparing;
  const target = targetYearOf(form.when, people);

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-4">
      <div
        className={`yume-inflate relative grid h-[150px] place-items-end justify-center overflow-hidden rounded-2xl bg-[linear-gradient(180deg,color-mix(in_srgb,var(--accent)_22%,var(--bg)),var(--bg))]${flying ? " is-flying" : ""}`}
        aria-hidden="true"
      >
        <span className="yume-bl mb-2.5">
          <BalloonBall color={shownColor} emoji={shownEmoji} scale={inflateScale(form.title, form.memo)} />
          <span className="yume-str" />
        </span>
      </div>
      <p className="-mt-2 text-center text-[13px] text-[var(--sub)]">
        {flying ? "空へ放ちました!" : mode === "new" ? "書くほど、風船がふくらみます。タイトルだけで足せます" : "書くほど、風船がふくらみます"}
      </p>

      {showRestored ? (
        <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--amber-soft)] px-3 py-1.5 text-xs font-bold text-[var(--amber)]">
          <span>前に入力していた途中の内容を出しています</span>
          <button type="button" onClick={startOver} className="flex-none underline">
            最初からにする
          </button>
        </div>
      ) : (
        <p className="rounded-xl bg-[var(--amber-soft)] px-3 py-1.5 text-xs font-bold text-[var(--amber)]">入力の途中は、この端末に残ります</p>
      )}

      <Field label="やりたいこと" note="必須" htmlFor="dream-title">
        <input
          id="dream-title"
          type="text"
          maxLength={MAX_TITLE_LENGTH}
          value={form.title}
          onChange={(e) => update({ title: e.target.value })}
          placeholder="例: 家族でディズニーランドに行く"
          className={INPUT}
        />
      </Field>

      <Field label="いつごろ" note="あとで決めてもOK">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="時期の種類">
          {WHEN_KINDS.filter((k) => k.value !== "age" || canUseAge).map((k) => (
            <button key={k.value} type="button" aria-pressed={form.when.kind === k.value} onClick={() => chooseKind(k.value)} className={PILL}>
              {k.name}
            </button>
          ))}
        </div>
        {form.when.kind === "year" && (
          <div className="flex items-center gap-2">
            <select
              aria-label="年"
              value={form.when.year ?? ""}
              onChange={(e) => updateWhen({ year: Number(e.target.value) })}
              className={`${FIELD} w-28`}
            >
              {yearOptions(currentYear, form.when.year).map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <span className="whitespace-nowrap">年ごろ</span>
          </div>
        )}
        {form.when.kind === "age" && (
          <div className="flex flex-col gap-2">
            <select aria-label="誰が" value={person ? personKey(person) : ""} onChange={(e) => choosePerson(e.target.value)} className={INPUT}>
              {!person && <option value="">選んでください</option>}
              {people.map((p) => (
                <option key={personKey(p)} value={personKey(p)}>
                  {p.name}({p.birthYear}年生まれ)
                </option>
              ))}
            </select>
            <div className="flex items-center gap-2">
              <select
                aria-label="年齢"
                value={form.when.age ?? ""}
                onChange={(e) => updateWhen({ age: Number(e.target.value) })}
                className={`${FIELD} w-28`}
              >
                {ageOptions(person, form.when.age).map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
              <span className="whitespace-nowrap">歳になったら</span>
            </div>
            {target !== null && <p className="text-[13px] text-[var(--sub)]">→ {target}年ごろ(誕生日や生まれ年を直すと、自動でずれます)</p>}
          </div>
        )}
        {form.when.kind === "trigger" && (
          <input
            type="text"
            aria-label="きっかけ"
            maxLength={MAX_TRIGGER_LENGTH}
            value={form.when.trigger ?? ""}
            onChange={(e) => updateWhen({ trigger: e.target.value })}
            placeholder="例: ボーナスが入ったら"
            className={INPUT}
          />
        )}
        {!canUseAge && (
          <p className="text-xs leading-relaxed text-[var(--sub)]">
            「〇歳になったら」で書くには、設定でお子さまの誕生日か、自分の生まれ年を入れてください。
          </p>
        )}
      </Field>

      <Field label="誰の夢か">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="誰の夢か">
          {LABELS.map((l) => (
            <button key={l.value} type="button" aria-pressed={form.label === l.value} onClick={() => update({ label: l.value })} className={PILL}>
              {l.name}
            </button>
          ))}
        </div>
        <p className="text-[13px] text-[var(--sub)]">見える人は変わりません。一覧の絞り込みに使います。</p>
      </Field>

      <Field label="風船の色" note="選ばなければ「誰の夢か」の色">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="風船の色">
          <button
            type="button"
            aria-pressed={form.color === null}
            onClick={() => update({ color: null })}
            className="h-[30px] rounded-full bg-[var(--surface-2)] px-2.5 text-[11px] font-bold text-[var(--sub)] ring-1 ring-[var(--line)] aria-pressed:ring-2 aria-pressed:ring-[var(--accent)]"
          >
            おまかせ
          </button>
          {BALLOON_COLORS.map((c) => (
            <button
              key={c.value}
              type="button"
              aria-label={c.name}
              aria-pressed={form.color === c.value}
              onClick={() => update({ color: c.value })}
              className="size-[30px] rounded-full border-[3px] border-[var(--surface)] ring-1 ring-[var(--line)] aria-pressed:ring-2 aria-pressed:ring-[var(--accent)]"
              style={{ backgroundColor: balloonHex(c.value) }}
            />
          ))}
        </div>
      </Field>

      <Field label="風船の絵" note="書いた言葉から選んだ候補">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="風船の絵">
          {suggestions.map((emoji) => (
            <button
              key={emoji}
              type="button"
              aria-pressed={shownEmoji === emoji}
              onClick={() => update({ emoji })}
              className="size-[38px] rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[19px] aria-pressed:border-[var(--accent)] aria-pressed:ring-2 aria-pressed:ring-[var(--accent-soft)]"
            >
              {emoji}
            </button>
          ))}
          {!suggestions.includes(shownEmoji) && (
            <button
              type="button"
              aria-pressed="true"
              className="size-[38px] rounded-[10px] border border-[var(--accent)] bg-[var(--surface)] text-[19px] ring-2 ring-[var(--accent-soft)]"
            >
              {shownEmoji}
            </button>
          )}
          <button
            type="button"
            aria-expanded={moreEmojis}
            onClick={() => setMoreEmojis((v) => !v)}
            className="h-[38px] rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-2.5 text-xs text-[var(--sub)]"
          >
            ほかの絵…
          </button>
        </div>
        {moreEmojis && (
          <div className="flex flex-col gap-2 rounded-xl bg-[var(--surface-2)] p-2.5">
            <div className="flex flex-wrap gap-1" role="group" aria-label="ほかの絵">
              {EMOJI_LIST.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  aria-pressed={shownEmoji === emoji}
                  onClick={() => update({ emoji })}
                  className="size-[34px] rounded-lg bg-[var(--surface)] text-[18px] aria-pressed:ring-2 aria-pressed:ring-[var(--accent)]"
                >
                  {emoji}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-xs text-[var(--sub)]">
              <span className="flex-none">ほかの絵文字</span>
              <input
                type="text"
                value={freeEmoji}
                onChange={(e) => {
                  setFreeEmoji(e.target.value);
                  const emoji = firstGrapheme(e.target.value);
                  if (emoji) update({ emoji });
                }}
                placeholder="絵文字を1つ入れる"
                className={`${INPUT} py-1.5`}
              />
            </label>
          </div>
        )}
      </Field>

      <Field label="メモ" note="金額もここに" htmlFor="dream-memo">
        <AutoGrowTextarea
          id="dream-memo"
          rows={3}
          maxLength={MAX_MEMO_LENGTH}
          value={form.memo}
          onChange={(e) => update({ memo: e.target.value })}
          className={`${INPUT} leading-relaxed`}
        />
      </Field>

      <Field label="写真" note={`${photoCount}/${MAX_PHOTOS}`}>
        <PhotoField photos={thumbs} max={MAX_PHOTOS} preparing={preparing} disabled={saving || flying} onAdd={(files) => void addPhotos(files)} onRemove={removePhoto} />
        <p className="text-xs text-[var(--sub)]">写真は、入力の途中の内容としては残りません。</p>
      </Field>

      <Field label="リンク" note={`${links.length}/${MAX_LINKS}`}>
        <LinkFields links={links} max={MAX_LINKS} disabled={saving || flying} onChange={changeLinks} />
      </Field>

      {error && (
        <p role="alert" className="rounded-xl bg-[var(--holiday-soft)] px-4 py-3 text-sm text-[var(--holiday)]">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={() => void save()}
        disabled={busy || !form.title.trim()}
        className="flex w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-4 py-3.5 text-base font-bold text-[var(--accent-ink)] shadow-[0_8px_18px_-8px_var(--shadow)] disabled:opacity-60"
      >
        {savingMedia && saving
          ? "写真とリンクを保存しています…"
          : saving
            ? "保存しています…"
            : mode === "new"
              ? flying
                ? "空へ放ちました"
                : "🎈 空へ放つ"
              : "保存"}
      </button>
    </main>
  );
}
