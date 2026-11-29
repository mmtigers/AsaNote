"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type TouchEvent } from "react";
import { ConfirmDialog } from "@note/core/components/ConfirmDialog";
import { reportHandledError } from "@note/core/clientErrors";
import { describeErrorForUser } from "@note/core/errors";
import { FramedImage, hueFromId } from "@/components/FramedImage";
import { workHref, type WorkListContext } from "@/components/gallery/WorkGrid";
import {
  FRAMES,
  MAX_MEMO_LENGTH,
  MAX_TITLE_LENGTH,
  WORK_KINDS,
  autoFrame,
  frameLabel,
  kindLabel,
  resolveFrame,
  type FrameChoice,
  type WorkKind,
} from "@/constants/works";
import { fiscalYear, formatAge, roomName } from "@/lib/age";
import type { ChildProfile } from "@/lib/db/childProfiles";
import { deleteWork, getPhotoUrls, updateWork, validateWork, type Work, type WorkPatch } from "@/lib/db/works";
import { todayString } from "@/lib/today";

const SWIPE_MIN_PX = 50;

const pill = (active: boolean) =>
  `flex-none rounded-full px-3.5 py-1.5 text-[13px] font-bold ${
    active ? "bg-[var(--accent)] text-[var(--accent-ink)]" : "bg-[var(--surface-2)] text-[var(--sub)]"
  }`;

function formatJapaneseDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return `${y}年${m}月${d}日`;
}

interface EditForm {
  childId: string;
  madeOn: string;
  title: string;
  kind: WorkKind;
  memo: string;
}

// 作品の詳細(docs/SPEC.md §5.5)。額に入れて大きく表示し、キャプション・前後の作品・額縁・常設展・実物保管、
// 情報の編集と削除。拡大はブラウザのピンチ(このアプリは拡大を禁止していない)。
export function WorkDetail({
  work,
  siblings,
  context,
  profiles,
  onChanged,
  fallbackUrl,
}: {
  work: Work;
  /** 前後をたどる範囲の作品(並び順どおり)。 */
  siblings: Work[];
  context: WorkListContext;
  profiles: ChildProfile[];
  /** 保存・削除のあとに、一覧を読み直す。 */
  onChanged: () => Promise<void>;
  /** 大きな写真を読めないとき(通信できないときなど)に代わりに出す、一覧のサムネイル。 */
  fallbackUrl?: string;
}) {
  const router = useRouter();
  const today = todayString();
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<EditForm | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const child = profiles.find((p) => p.id === work.childId);
  const index = siblings.findIndex((w) => w.id === work.id);
  const prev = index > 0 ? siblings[index - 1] : undefined;
  const next = index >= 0 && index < siblings.length - 1 ? siblings[index + 1] : undefined;
  const title = work.title || "無題";

  useEffect(() => {
    let cancelled = false;
    getPhotoUrls([work.imagePath]).then(
      (urls) => {
        if (cancelled) return;
        const url = urls.get(work.imagePath) ?? fallbackUrl ?? null;
        setImageUrl(url);
        setImageFailed(!url);
      },
      (e: unknown) => {
        console.error(e);
        if (cancelled) return;
        // 通信できないときは、端末に残してあるサムネイルを代わりに出す(小さいので粗く見える)。
        setImageUrl(fallbackUrl ?? null);
        setImageFailed(!fallbackUrl);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [work.imagePath, fallbackUrl]);

  function go(target: Work | undefined) {
    if (target) router.replace(workHref(target.id, context));
  }

  async function save(patch: WorkPatch, after?: () => void) {
    setError(null);
    setSaving(true);
    try {
      await updateWork(work.id, patch);
      await onChanged();
      after?.();
    } catch (e) {
      console.error(e);
      reportHandledError("sakuhin/update-work", e);
      setError(describeErrorForUser(e, "保存できませんでした"));
    } finally {
      setSaving(false);
    }
  }

  async function saveEdit() {
    if (!editing) return;
    const problem = validateWork({ ...editing, id: work.id, frame: work.frame, isFeatured: work.isFeatured, keepOriginal: work.keepOriginal }, today);
    if (problem) {
      setError(problem);
      return;
    }
    await save(editing, () => setEditing(null));
  }

  async function remove() {
    setConfirmingDelete(false);
    setError(null);
    setSaving(true);
    try {
      await deleteWork(work);
      // 消した作品の次(無ければ前)へ移ってから、一覧を読み直す(先に読み直すと「見つかりません」が一瞬出る)。
      // どちらも無ければ一覧へ戻る。
      const target = next ?? prev;
      if (target) router.replace(workHref(target.id, context));
      else router.replace(context === "featured" ? "/featured" : "/");
      await onChanged();
    } catch (e) {
      console.error(e);
      reportHandledError("sakuhin/delete-work", e);
      setError(describeErrorForUser(e, "削除できませんでした"));
      setSaving(false);
    }
  }

  function onTouchStart(event: TouchEvent) {
    touchStartX.current = event.touches[0]?.clientX ?? null;
  }

  function onTouchEnd(event: TouchEvent) {
    const start = touchStartX.current;
    touchStartX.current = null;
    const end = event.changedTouches[0]?.clientX;
    if (start === null || end === undefined) return;
    if (end - start > SWIPE_MIN_PX) go(prev);
    else if (start - end > SWIPE_MIN_PX) go(next);
  }

  const frame = resolveFrame(work.frame, work.kind);
  const isLandscape = work.width >= work.height;

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4 pb-6">
      {error && (
        <p role="alert" className="rounded-xl bg-[var(--holiday-soft)] px-4 py-3 text-sm text-[var(--holiday)]">
          {error}
        </p>
      )}

      <div className="grid place-items-center rounded-[20px] bg-[var(--surface-2)] px-5 py-6" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {imageUrl ? (
          <FramedImage
            src={imageUrl}
            alt={title}
            width={work.width}
            height={work.height}
            frame={frame}
            hue={hueFromId(work.id)}
            large
            style={{ width: `min(100%, ${isLandscape ? 400 : 290}px)` }}
          />
        ) : (
          <span
            className="frame frame-large"
            data-frame={frame}
            style={{ ["--frame-hue" as string]: hueFromId(work.id), width: `min(100%, ${isLandscape ? 400 : 290}px)` }}
          >
            <span className="frame-mat">
              <span
                className="grid place-items-center bg-[var(--surface-2)] text-xs text-[var(--sub)]"
                style={{ aspectRatio: `${work.width} / ${work.height}` }}
              >
                {imageFailed ? "写真を読み込めませんでした" : "読み込んでいます…"}
              </span>
            </span>
          </span>
        )}
      </div>

      {siblings.length > 1 && index >= 0 && (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => go(prev)}
            disabled={!prev}
            className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-3.5 py-1.5 text-[13px] font-bold disabled:opacity-35"
          >
            ← 前の作品
          </button>
          <span className="text-xs tabular-nums text-[var(--sub)]">
            {index + 1} / {siblings.length}
          </span>
          <button
            type="button"
            onClick={() => go(next)}
            disabled={!next}
            className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-3.5 py-1.5 text-[13px] font-bold disabled:opacity-35"
          >
            次の作品 →
          </button>
        </div>
      )}

      {editing ? (
        <section className="flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-4">
          <h2 className="text-[15px] font-bold">情報を直す</h2>
          {profiles.length > 1 && (
            <fieldset>
              <legend className="mb-1.5 text-[13px] font-bold">作者</legend>
              <div className="flex flex-wrap gap-1.5">
                {profiles.map((p) => (
                  <button key={p.id} type="button" aria-pressed={p.id === editing.childId} onClick={() => setEditing({ ...editing, childId: p.id })} className={pill(p.id === editing.childId)}>
                    {p.name}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          <label className="flex flex-col gap-1.5 text-[13px] font-bold">
            制作日
            <input
              type="date"
              value={editing.madeOn}
              max={today}
              onChange={(e) => setEditing({ ...editing, madeOn: e.target.value })}
              className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-base font-normal"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-bold">
            タイトル
            <input
              value={editing.title}
              maxLength={MAX_TITLE_LENGTH}
              placeholder="無題"
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
              className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-base font-normal placeholder:text-[var(--sub)]"
            />
          </label>
          <fieldset>
            <legend className="mb-1.5 text-[13px] font-bold">種類</legend>
            <div className="flex flex-wrap gap-1.5">
              {WORK_KINDS.map((k) => (
                <button key={k.value} type="button" aria-pressed={k.value === editing.kind} onClick={() => setEditing({ ...editing, kind: k.value })} className={pill(k.value === editing.kind)}>
                  {k.label}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="flex flex-col gap-1.5 text-[13px] font-bold">
            ひとことメモ
            <textarea
              value={editing.memo}
              maxLength={MAX_MEMO_LENGTH}
              onChange={(e) => setEditing({ ...editing, memo: e.target.value })}
              className="min-h-[70px] rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-base font-normal"
            />
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void saveEdit()}
              disabled={saving}
              className="flex-1 rounded-full bg-[var(--accent)] py-2.5 text-sm font-bold text-[var(--accent-ink)] disabled:opacity-60"
            >
              {saving ? "保存中..." : "保存"}
            </button>
            <button type="button" onClick={() => setEditing(null)} className="flex-none rounded-full px-4 py-2.5 text-sm text-[var(--sub)]">
              キャンセル
            </button>
          </div>
        </section>
      ) : (
        <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3.5">
          <h2 className="text-lg font-bold text-balance">『{title}』</h2>
          <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
            <dt className="pt-0.5 text-xs text-[var(--sub)]">作者</dt>
            <dd>
              {child?.name ?? "(見られないお子さま)"}
              {child?.birth_date ? `(${formatAge(child.birth_date, work.madeOn)})` : ""}
            </dd>
            <dt className="pt-0.5 text-xs text-[var(--sub)]">制作日</dt>
            <dd>{formatJapaneseDate(work.madeOn)}</dd>
            <dt className="pt-0.5 text-xs text-[var(--sub)]">種類</dt>
            <dd>{kindLabel(work.kind)}</dd>
            <dt className="pt-0.5 text-xs text-[var(--sub)]">部屋</dt>
            <dd>{roomName(child?.birth_date, fiscalYear(work.madeOn))}</dd>
          </dl>
          {work.memo && <p className="mt-3 rounded-xl bg-[var(--surface-2)] px-3 py-2.5 text-sm">{work.memo}</p>}
        </section>
      )}

      <section className="flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3.5">
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-bold">額縁</legend>
          <div className="flex flex-wrap gap-1.5">
            {(["auto", ...FRAMES.map((f) => f.value)] as FrameChoice[]).map((value) => (
              <button
                key={value}
                type="button"
                disabled={saving}
                aria-pressed={value === work.frame}
                onClick={() => value !== work.frame && void save({ frame: value })}
                className={pill(value === work.frame)}
              >
                {value === "auto" ? `自動(${frameLabel(autoFrame(work.kind))})` : frameLabel(value)}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="flex items-center justify-between gap-3 text-sm font-medium">
          <span>
            常設展に飾る<small className="block text-xs font-normal text-[var(--sub)]">お気に入りの部屋に並べます</small>
          </span>
          <input
            type="checkbox"
            checked={work.isFeatured}
            disabled={saving}
            onChange={(e) => void save({ isFeatured: e.target.checked })}
            className="h-5 w-5 accent-[var(--accent)]"
          />
        </label>
        <label className="flex items-center justify-between gap-3 text-sm font-medium">
          <span>
            実物保管<small className="block text-xs font-normal text-[var(--sub)]">実物も手元に残している印</small>
          </span>
          <input
            type="checkbox"
            checked={work.keepOriginal}
            disabled={saving}
            onChange={(e) => void save({ keepOriginal: e.target.checked })}
            className="h-5 w-5 accent-[var(--accent)]"
          />
        </label>
      </section>

      {!editing && (
        <button
          type="button"
          onClick={() => setEditing({ childId: work.childId, madeOn: work.madeOn, title: work.title, kind: work.kind, memo: work.memo })}
          className="rounded-full border border-[var(--line)] bg-[var(--surface)] py-3 text-sm font-bold"
        >
          ✏️ 情報を直す
        </button>
      )}
      <button type="button" onClick={() => setConfirmingDelete(true)} disabled={saving} className="self-center px-2 py-2 text-[13px] font-bold text-[var(--holiday)]">
        この作品を削除する
      </button>
      <Link href={context === "featured" ? "/featured" : "/"} className="self-center text-xs text-[var(--accent)] underline underline-offset-2">
        {context === "featured" ? "常設展へもどる" : "美術館へもどる"}
      </Link>

      <ConfirmDialog
        open={confirmingDelete}
        message={`『${title}』を削除しますか？写真も消え、元に戻せません。`}
        confirmLabel="削除する"
        onConfirm={() => void remove()}
        onCancel={() => setConfirmingDelete(false)}
      />
    </main>
  );
}
