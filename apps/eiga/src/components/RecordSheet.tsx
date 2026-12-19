"use client";

import { useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import { useToast } from "@note/core/platform/components/Toast";
import { Chip, FullPage } from "@/components/ui";
import { KIDS_LABELS, RATING_LABELS } from "@/components/Ticket";
import { addWatch, deleteMovie, validateWatch, type WatchInput } from "@/lib/db/store";
import { useEiga } from "@/lib/EigaProvider";
import { PLACE_LABELS, WITH_LABELS, type Place, type With } from "@/lib/types";
import { useUi } from "@/lib/UiProvider";

const WITH_BY_FILTER: Record<string, With> = { me: "alone", couple: "couple", family: "family" };

// 観た記録を付ける全画面(docs/SPEC.md §5)。「誰と」の初期値は、観たいタブで選んでいた「誰と」に合わせる。
export function RecordSheet({ movieId, fresh }: { movieId: string; fresh?: boolean }) {
  const { data, today, reload } = useEiga();
  const { open, close, wantWith } = useUi();
  const toast = useToast();
  const movie = data.movies.find((m) => m.id === movieId);
  const [initial] = useState<WatchInput>(() => ({
    movieId,
    watchedOn: today,
    place: "theater",
    venue: "",
    withWhom: WITH_BY_FILTER[wantWith] ?? "alone",
    rating: null,
    kidsReaction: null,
    comment: "",
  }));
  const [form, setForm] = useState<WatchInput>(initial);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (!movie) return null;

  // 「はじめての映画として記録」で作った映画は、記録せずに戻ったら消す。
  async function cancel() {
    if (fresh) {
      try {
        await deleteMovie(movieId);
        await reload();
      } catch (e) {
        reportHandledError("delete/eiga-fresh-movie", e);
      }
    }
    close();
  }

  async function save() {
    const p = validateWatch(form, today);
    if (p) return setProblem(p);
    setBusy(true);
    try {
      await addWatch(form, today);
      await reload();
      toast("記録しました");
      // 初めて観た映画は、ランキングのどこに入れるか聞く。
      if (data.rank.includes(movieId)) close();
      else open({ kind: "rank", movieId });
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
    <FullPage title={`${movie.title}を記録する`} onClose={() => void cancel()} dirty={!busy && JSON.stringify(form) !== JSON.stringify(initial)} action={{ label: "記録する", onClick: () => void save(), disabled: busy }}>
      <h3 className="hand my-2 text-[26px] leading-[1.35]">{movie.title}</h3>
      {problem && (
        <p role="alert" className="mb-2 rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
          {problem}
        </p>
      )}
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
