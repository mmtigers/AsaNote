"use client";

import { useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import { useToast } from "@note/core/platform/components/Toast";
import { Chip, FullPage } from "@/components/ui";
import { KIDS_LABELS, RATING_LABELS } from "@/components/Ticket";
import { addWatch, createMovie, deleteMovie, validateMovie, validateWatch, type MovieInput, type WatchInput } from "@/lib/db/store";
import { useEiga } from "@/lib/EigaProvider";
import { defaultPlace } from "@/lib/movies";
import { PLACE_LABELS, WITH_LABELS, type Place, type With } from "@/lib/types";
import { useUi } from "@/lib/UiProvider";

const WITH_BY_FILTER: Record<string, With> = { me: "alone", couple: "couple", family: "family" };

const freshMovie = (title: string): MovieInput => ({ title: title.trim(), genres: [], releaseOn: null, recommendFamily: false, kidRecommends: {}, memo: "" });

/**
 * 映画を作ってから観た記録を足す(「はじめての映画として記録」。#605)。
 * 記録で失敗したら、作った映画を消して戻す(記録のない映画を観たいに残さない。docs/MONOREPO.md「複数行の保存」・#487)。
 * 映画の id は watch.movieId(呼ぶ側で決めておく)。やり直しても同じ映画になる(二重にならない)。
 */
export async function createMovieWithWatch(title: string, watch: WatchInput, today: string): Promise<string> {
  const id = await createMovie(freshMovie(title), watch.movieId);
  try {
    await addWatch({ ...watch, movieId: id }, today);
  } catch (e) {
    try {
      await deleteMovie(id);
    } catch (undoError) {
      reportHandledError("eiga/fresh-movie-undo", undoError);
    }
    throw e;
  }
  return id;
}

// 観た記録を付ける全画面(docs/SPEC.md §5)。「誰と」の初期値は、観たいタブで選んでいた「誰と」に合わせる。
// 「どこで」の初期値は、公開中の映画なら映画館、ほかは家(#606)。
// movieId が null のときは「はじめての映画として記録」: 映画はまだ無く、「記録する」で映画と記録をまとめて作る(#605)。
export function RecordSheet({ movieId, newTitle = "" }: { movieId: string | null; newTitle?: string }) {
  const { data, today, reload } = useEiga();
  const { open, close, wantWith } = useUi();
  const toast = useToast();
  const movie = movieId ? data.movies.find((m) => m.id === movieId) : undefined;
  const title = movie?.title ?? newTitle.trim();
  // 新しく作る映画の id。保存をやり直しても同じ映画になる(二重にならない。#487)。
  const [freshId] = useState(() => crypto.randomUUID());
  const [initial] = useState<WatchInput>(() => ({
    movieId: movieId ?? freshId,
    watchedOn: today,
    place: defaultPlace(movie, today),
    venue: "",
    withWhom: WITH_BY_FILTER[wantWith] ?? "alone",
    rating: null,
    kidsReaction: null,
    comment: "",
  }));
  const [form, setForm] = useState<WatchInput>(initial);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (movieId ? !movie : !title) return null;

  async function save() {
    const p = (movieId ? null : validateMovie(freshMovie(title))) ?? validateWatch(form, today);
    if (p) return setProblem(p);
    setBusy(true);
    try {
      let id = movieId;
      if (id === null) id = await createMovieWithWatch(title, form, today);
      else await addWatch(form, today);
      await reload();
      toast("記録しました");
      // 初めて観た映画は、ランキングのどこに入れるか聞く。
      if (data.rank.includes(id)) close();
      else open({ kind: "rank", movieId: id });
    } catch (e) {
      console.error(e);
      reportHandledError("save/eiga-watch", e);
      setProblem(describeErrorForUser(e, "保存に失敗しました"));
    } finally {
      setBusy(false);
    }
  }

  const input = "mb-2 mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-[16px]";
  return (
    <FullPage title={`${title}を記録する`} onClose={close} dirty={!busy && JSON.stringify(form) !== JSON.stringify(initial)} error={problem} action={{ label: "記録する", onClick: () => void save(), disabled: busy }}>
      <h3 className="hand my-2 text-[26px] leading-[1.35]">{title}</h3>
      <label className="block text-[13px] text-[var(--sub)]">観た日</label>
      <input type="date" value={form.watchedOn} max={today} onChange={(e) => setForm({ ...form, watchedOn: e.target.value })} className={input} />
      <label className="block text-[13px] text-[var(--sub)]">どこで</label>
      <div className="mb-2.5 mt-1 flex gap-1.5">
        {(Object.keys(PLACE_LABELS) as Place[]).map((p) => (
          <Chip key={p} on={form.place === p} onClick={() => setForm({ ...form, place: p })}>
            {PLACE_LABELS[p]}
          </Chip>
        ))}
      </div>
      {form.place === "theater" && (
        <>
          <label className="block text-[13px] text-[var(--sub)]">映画館の名前(任意)</label>
          <input value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} className={input} />
        </>
      )}
      <label className="block text-[13px] text-[var(--sub)]">誰と</label>
      <div className="mb-2.5 mt-1 flex flex-wrap gap-1.5">
        {(Object.keys(WITH_LABELS) as With[]).map((w) => (
          <Chip key={w} on={form.withWhom === w} onClick={() => setForm({ ...form, withWhom: w })}>
            {WITH_LABELS[w]}
          </Chip>
        ))}
      </div>
      <label className="block text-[13px] text-[var(--sub)]">どうだった?</label>
      <div className="mb-2.5 mt-1 flex flex-wrap gap-1.5">
        {([3, 2, 1] as const).map((r) => (
          <Chip key={r} on={form.rating === r} onClick={() => setForm({ ...form, rating: form.rating === r ? null : r })}>
            {RATING_LABELS[r]}
          </Chip>
        ))}
      </div>
      {form.withWhom === "family" && (
        <>
          <label className="block text-[13px] text-[var(--sub)]">子どもの反応</label>
          <div className="mb-2.5 mt-1 flex flex-wrap gap-1.5">
            {([3, 2, 1] as const).map((r) => (
              <Chip key={r} on={form.kidsReaction === r} onClick={() => setForm({ ...form, kidsReaction: form.kidsReaction === r ? null : r })}>
                {KIDS_LABELS[r]}
              </Chip>
            ))}
          </div>
        </>
      )}
      <label className="block text-[13px] text-[var(--sub)]">ひとこと</label>
      <input value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} className={input} />
    </FullPage>
  );
}
