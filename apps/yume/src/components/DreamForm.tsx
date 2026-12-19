"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { DiscardChangesDialog } from "@note/core/platform/components/UnsavedChanges";
import { AutoGrowTextarea } from "@note/core/platform/components/AutoGrowTextarea";
import { describeErrorForUser } from "@note/core/platform/errors";
import { BackBar } from "@/components/BackBar";
import { balloonHex } from "@/components/Balloon";
import { LinkFields } from "@/components/LinkFields";
import { PhotoField } from "@/components/PhotoField";
import { createDream, updateDream, validateDreamInput, type DreamInput } from "@/lib/db/dreams";
import { MAX_LINKS, MAX_PHOTOS, splitPhotos, validateLink, type DreamLink, type DreamPhoto } from "@/lib/db/media";
import { NEW_DREAM_DRAFT, clearDreamDraft, loadDreamDraft, saveDreamDraft } from "@/lib/dreamDraft";
import {
  BALLOON_COLORS,
  LABELS,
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
import { suggestEmojis } from "@/lib/emoji";
import { detailHref, diffLinks, hasMediaChanges, isBlankLink, saveDreamMedia, type LinkDraft, type MediaResult } from "@/lib/saveDreamMedia";
import { usePhotoDraft } from "@/lib/usePhotoDraft";

/** 直す画面を開いたときの、保存済みの写真とリンク。叶ったときの感想の写真も含む(この画面では扱わず、枚数だけ数える)。 */
export interface InitialMedia {
  photos: DreamPhoto[];
  links: DreamLink[];
  /** 写真の表示用 URL(写真のパス → 署名付き URL)。 */
  urls: ReadonlyMap<string, string>;
}

const NO_MEDIA: InitialMedia = { photos: [], links: [], urls: new Map() };

function toLinkDrafts(links: readonly DreamLink[]): LinkDraft[] {
  return links.map((l) => ({ id: l.id, url: l.url, title: l.title ?? "" }));
}

const FIELD = "rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-base";
const INPUT = `w-full ${FIELD}`;
// 選んでいるピルは、塗り色に加えて濃い枠線でも分かるようにする(#528。色の差が分かりにくくても形で見分けられる)。押せる高さは 44px(#527)。
const PILL =
  "inline-flex min-h-11 flex-none items-center rounded-full border-2 border-transparent bg-[var(--surface-2)] px-3.5 text-[13px] font-bold whitespace-nowrap text-[var(--sub)] aria-pressed:border-[var(--ink)] aria-pressed:bg-[var(--accent-strong)] aria-pressed:text-[var(--accent-ink)]";

const WHEN_KINDS: readonly { value: WhenKind; name: string }[] = [
  { value: "year", name: "年" },
  { value: "age", name: "年齢" },
  { value: "trigger", name: "きっかけ" },
  { value: "undecided", name: "未定" },
];

function Field({ label, note, htmlFor, children }: { label: string; note?: string; htmlFor?: string; children: ReactNode }) {
  const head = (
    <>
      {label}
      {note && <small className="ml-1.5 text-[12px] font-medium">{note}</small>}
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
 * 足すときは、保存できたら一覧へ戻る。直すときは、詳細へ戻る。
 * 「もどる」と保存のボタンは、画面の下に固定する(親指で押しやすいように。BackBar)。
 */
export function DreamForm({
  mode,
  dreamId,
  initial,
  initialMedia = NO_MEDIA,
  me,
  people,
  currentYear,
  backHref = "/",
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
  /** 「もどる」で戻る先(履歴が無いときだけ使う)。 */
  backHref?: string;
}) {
  const router = useRouter();
  const draftKey = mode === "edit" && dreamId ? dreamId : NEW_DREAM_DRAFT;
  const [restored] = useState(() => loadDreamDraft(me, draftKey));
  const [form, setForm] = useState<DreamInput>(() => restored?.form ?? initial);
  const [newId] = useState(() => restored?.newId ?? crypto.randomUUID());
  // 「最初からにする」は、ほかの画面と同じ確認を出してから消す(#514)。
  const [confirmStartOver, setConfirmStartOver] = useState(false);
  const [showRestored, setShowRestored] = useState(!!restored);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [links, setLinks] = useState<LinkDraft[]>(() => restored?.links ?? toLinkDrafts(initialMedia.links));
  // 叶ったときの感想の写真は、叶った画面で扱う。ここでは枚数だけ数え、合わせて5枚になるようにする(§11 Y44)。
  const [{ dream: dreamPhotos, fulfilled: fulfilledPhotos }] = useState(() => splitPhotos(initialMedia.photos));
  const photoMax = Math.max(0, MAX_PHOTOS - fulfilledPhotos.length);
  const photos = usePhotoDraft(
    dreamPhotos,
    initialMedia.urls,
    photoMax,
    fulfilledPhotos.length > 0 ? `写真は、叶ったときの写真と合わせて${MAX_PHOTOS}枚までです。` : undefined,
  );
  const [savingMedia, setSavingMedia] = useState(false);
  // 書き換えたら、端末に残す(画面を閉じても、保存に失敗しても、続きから書けるように)。写真は残さない(Y33)。
  useEffect(() => {
    if (!dirty || saving) return;
    saveDreamDraft(me, draftKey, { form, links, newId: mode === "new" ? newId : undefined, savedAt: new Date().toISOString() });
  }, [dirty, saving, form, links, me, draftKey, mode, newId]);

  function changeLinks(next: LinkDraft[]) {
    setLinks(next);
    setDirty(true);
    setError(null);
  }

  async function addPhotos(files: File[]) {
    setError(null);
    const problem = await photos.add(files);
    if (problem) setError(problem);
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
    photos.reset();
    setDirty(false);
    setShowRestored(false);
    setError(null);
  }

  const person = findPerson(people, form.when);
  const canUseAge = people.length > 0 || form.when.kind === "age";
  // 風船の絵は選ばせない。書いた言葉から、端末の中で自動で選ぶ(直すときは、今の絵のまま)。
  const suggestions = suggestEmojis(`${form.title} ${form.memo}`);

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
      removePhotos: photos.removed,
      addPhotos: photos.addedImages,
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
    router.replace(next);
  }

  const busy = saving || photos.preparing;
  const needsTitle = !form.title.trim();
  const target = targetYearOf(form.when, people);

  return (
    <>
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-4">
      {showRestored ? (
        <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--amber-soft)] px-3 py-1.5 text-xs font-bold text-[var(--amber-text)]">
          <span>前に入力していた途中の内容を出しています(写真は残っていません)</span>
          <button type="button" onClick={() => setConfirmStartOver(true)} className="flex-none underline">
            最初からにする
          </button>
          <DiscardChangesDialog
            open={confirmStartOver}
            message="前に入力していた途中の内容を消して、最初から書きます。"
            onDiscard={() => {
              setConfirmStartOver(false);
              startOver();
            }}
            onCancel={() => setConfirmStartOver(false)}
          />
        </div>
      ) : null}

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
      </Field>

      <Field label="風船の色" note="選ばなければ「誰の夢か」の色">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="風船の色">
          <button
            type="button"
            aria-pressed={form.color === null}
            onClick={() => update({ color: null })}
            className="h-[30px] rounded-full bg-[var(--surface-2)] px-2.5 text-[12px] font-bold text-[var(--sub)] ring-1 ring-[var(--line)] aria-pressed:ring-2 aria-pressed:ring-[var(--accent)]"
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

      <Field label="メモ" htmlFor="dream-memo">
        <AutoGrowTextarea
          id="dream-memo"
          rows={3}
          maxLength={MAX_MEMO_LENGTH}
          value={form.memo}
          onChange={(e) => update({ memo: e.target.value })}
          className={`${INPUT} leading-relaxed`}
        />
      </Field>

      <Field label="写真" note={`${photos.count}/${photoMax}`}>
        <PhotoField
          photos={photos.thumbs}
          max={photoMax}
          preparing={photos.preparing}
          disabled={saving}
          onAdd={(files) => void addPhotos(files)}
          onRemove={photos.remove}
        />
        {/* 写真は下書きに残さない(Y33)。選んだ写真があるときに、そう書く(#586。叶った画面と同じ言葉)。 */}
        {photos.addedImages.length > 0 && <p className="text-xs text-[var(--sub)]">写真は、入力の途中の内容としては残りません。</p>}
        {fulfilledPhotos.length > 0 && (
          <p className="text-xs text-[var(--sub)]">
            叶ったときの写真({fulfilledPhotos.length}枚)と合わせて{MAX_PHOTOS}枚までです。叶ったときの写真は「感想を直す」で直せます。
          </p>
        )}
      </Field>

      <Field label="リンク" note={`${links.length}/${MAX_LINKS}`}>
        <LinkFields links={links} max={MAX_LINKS} disabled={saving} onChange={changeLinks} />
      </Field>

      {error && (
        <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
          {error}
        </p>
      )}
    </main>
      <BackBar
        backHref={backHref}
        notice={
          // 押せない理由を、ボタンのすぐ上に出す(題名の欄は画面の上で、ボタンから離れているため。#585)。
          needsTitle ? (
            <p id="dream-save-hint" className="text-center text-[13px] text-[var(--sub)]">
              {mode === "new" ? "やりたいことを書くと、空へ放てます" : "やりたいことを書くと、保存できます"}
            </p>
          ) : null
        }
      >
        <button
          type="button"
          onClick={() => void save()}
          disabled={busy || needsTitle}
          aria-describedby={needsTitle ? "dream-save-hint" : undefined}
          className="h-[52px] rounded-xl bg-[var(--accent-strong)] font-bold text-[var(--accent-ink)] disabled:opacity-50"
        >
          {savingMedia && saving ? "写真とリンクを保存しています…" : saving ? "保存しています…" : mode === "new" ? "🎈 空へ放つ" : "保存"}
        </button>
      </BackBar>
    </>
  );
}
