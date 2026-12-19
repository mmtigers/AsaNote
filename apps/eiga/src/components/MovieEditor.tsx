"use client";

import { useId, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import { useToast } from "@note/core/platform/components/Toast";
import { ConfirmDialog } from "@note/core/platform/components/ConfirmDialog";
import { Chip, ChipGroup, FullPage, PlainButton, PrimaryButton } from "@/components/ui";
import { RecBlock, recTags } from "@/components/RecBlock";
import { Tag } from "@/components/ui";
import { createMovie, deleteMovie, updateMovie, validateMovie, type MovieInput } from "@/lib/db/store";
import { useEiga } from "@/lib/EigaProvider";
import { GENRES } from "@/lib/genres";
import { useUi } from "@/lib/UiProvider";

// 映画の画面(全画面。docs/SPEC.md §5)。自分の映画は直せる、家族の映画は見るだけ(直す・消すは登録した本人だけ)。
export function MovieEditor({ movieId, initialTitle }: { movieId: string | null; initialTitle?: string }) {
  const { data, children: kids, inGroup, userId, reload } = useEiga();
  const { open, close } = useUi();
  const toast = useToast();
  const movie = movieId ? data.movies.find((m) => m.id === movieId) : null;
  const mine = !movie || movie.createdBy === userId;
  const [initial] = useState<MovieInput>(() => ({
    title: movie?.title ?? initialTitle ?? "",
    genres: movie?.genres ?? [],
    releaseOn: movie?.releaseOn ?? null,
    recommendFamily: movie?.recommendFamily ?? false,
    kidRecommends: movie?.kidRecommends ?? {},
    memo: movie?.memo ?? "",
  }));
  // 新しく足す映画の id(保存をやり直しても同じ映画になり、二重にならない。#487)。
  const [newId] = useState(() => crypto.randomUUID());
  const [form, setForm] = useState<MovieInput>(initial);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const ids = { title: useId(), releaseOn: useId(), memo: useId() };

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      console.error(e);
      reportHandledError("save/eiga-movie", e);
      setProblem(describeErrorForUser(e, "保存に失敗しました"));
    } finally {
      setBusy(false);
    }
  }

  if (movieId && !movie) {
    return (
      <FullPage title="映画" onClose={close}>
        <p className="py-6 text-[var(--sub)]">この映画は見つかりません(消されたか、家族から見えなくなりました)。</p>
      </FullPage>
    );
  }

  if (movie && !mine) {
    return (
      <FullPage title={movie.title} onClose={close} action={{ label: "🎫 観た", onClick: () => open({ kind: "record", movieId: movie.id }) }}>
        <h3 className="hand my-2 text-[26px] leading-[1.35]">{movie.title}</h3>
        <div>
          {movie.genres.map((g) => (
            <Tag key={g} tone="gray">
              {g}
            </Tag>
          ))}
          {recTags(movie, kids, inGroup).map((t) => (
            <Tag key={t}>{t}</Tag>
          ))}
        </div>
        {movie.memo && <p className="my-2.5">{movie.memo}</p>}
        <p className="mt-2.5 text-[13px] text-[var(--sub)]">家族の映画です(直せるのは登録した本人だけ)</p>
      </FullPage>
    );
  }

  const save = () =>
    run(async () => {
      const p = validateMovie(form);
      if (p) return setProblem(p);
      if (movie) await updateMovie(movie.id, form, movie.kidRecommends);
      else await createMovie(form, newId);
      await reload();
      toast(movie ? "保存しました" : "観たいに足しました");
      close();
    });

  const watch = () =>
    run(async () => {
      const p = validateMovie(form);
      if (p || !movie) return setProblem(p);
      await updateMovie(movie.id, form, movie.kidRecommends);
      await reload();
      open({ kind: "record", movieId: movie.id });
    });

  const remove = () => {
    setConfirmRemove(false);
    if (!movie) return;
    void run(async () => {
      await deleteMovie(movie.id);
      await reload();
      toast("消しました");
      close();
    });
  };

  return (
    <FullPage title={movie ? movie.title : "観たい映画を足す"} onClose={close} dirty={!busy && JSON.stringify(form) !== JSON.stringify(initial)} error={problem} action={{ label: movie ? "保存する" : "観たいに足す", onClick: () => void save(), disabled: busy }}>
      <h3 className="hand my-2 text-[26px] leading-[1.35]">{movie ? movie.title : "観たい映画を足す"}</h3>
      <label htmlFor={ids.title} className="mt-1.5 block text-[13px] text-[var(--sub)]">
        題名
      </label>
      <input
        id={ids.title}
        value={form.title}
        onChange={(e) => setForm({ ...form, title: e.target.value })}
        placeholder="例 星を数える人"
        className="mb-2 mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-[16px]"
      />
      <ChipGroup legend="ジャンル(いくつでも)" className="mt-1.5">
        {GENRES.map((g) => (
          <Chip key={g} on={form.genres.includes(g)} onClick={() => setForm({ ...form, genres: form.genres.includes(g) ? form.genres.filter((x) => x !== g) : [...form.genres, g] })}>
            {g}
          </Chip>
        ))}
      </ChipGroup>
      <details open={!!movie && (!!movie.releaseOn || !!movie.memo)} className="my-2">
        <summary className="flex min-h-8 cursor-pointer items-center text-[13px] text-[var(--accent-text)]">くわしく(公開日・メモ)</summary>
        <label htmlFor={ids.releaseOn} className="mt-1.5 block text-[13px] text-[var(--sub)]">
          公開日(映画館で観たいとき)
        </label>
        <input id={ids.releaseOn} type="date" value={form.releaseOn ?? ""} onChange={(e) => setForm({ ...form, releaseOn: e.target.value || null })} className="mb-2 mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-[16px]" />
        <label htmlFor={ids.memo} className="mt-1.5 block text-[13px] text-[var(--sub)]">
          メモ
        </label>
        <input id={ids.memo} value={form.memo} onChange={(e) => setForm({ ...form, memo: e.target.value })} placeholder="誰のおすすめか、など" className="mb-2 mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-[16px]" />
      </details>
      <div className="mb-1.5 mt-6 border-b border-dashed border-[var(--line)] pb-0.5">
        <span className="hand text-[20px] text-[var(--sub)]">オススメ</span>
      </div>
      <RecBlock kids={kids} inGroup={inGroup} family={form.recommendFamily} kidRecs={form.kidRecommends} onFamily={(v) => setForm({ ...form, recommendFamily: v })} onKids={(v) => setForm({ ...form, kidRecommends: v })} />
      {movie && (
        <div className="mt-[18px] flex flex-wrap gap-2">
          <PrimaryButton ghost disabled={busy} onClick={() => void watch()}>
            🎫 観た
          </PrimaryButton>
          <PlainButton onClick={() => setConfirmRemove(true)}>映画を消す</PlainButton>
        </div>
      )}
      {movie && (
        <ConfirmDialog
          open={confirmRemove}
          title="この映画を消しますか?"
          message={removeMovieMessage(movie.title, data.watches.filter((w) => w.movieId === movie.id).length)}
          confirmLabel="映画を消す"
          tone="danger"
          onConfirm={remove}
          onCancel={() => setConfirmRemove(false)}
        />
      )}
    </FullPage>
  );
}

/** 映画を消す確認文(#516)。一緒に消える観た記録の件数を書く。 */
export function removeMovieMessage(title: string, watchCount: number): string {
  return `「${title}」を消します。${watchCount > 0 ? `観た記録${watchCount}件も消えます。` : ""}元に戻せません。`;
}
