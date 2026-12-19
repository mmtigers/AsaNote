"use client";

import { useCallback, useEffect, useState } from "react";
import { ConfirmDialog } from "@note/core/platform/components/ConfirmDialog";
import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { toDateInputValue } from "@note/core/platform/date";
import { describeErrorForUser } from "@note/core/platform/errors";
import { useAuth } from "@/lib/auth/AuthProvider";
import { deleteWork, getPhotoUrls, listTrashedWorks, restoreWork, type Work } from "@/lib/db/works";

// 設定 › ゴミ箱。削除(ゴミ箱に入れた)作品を、元に戻す・完全に削除する。期限での自動削除はしない。
// 戻す・完全に削除するは、家族のメンバーなら誰でもできる(作品の削除と同じ権限)。
export default function TrashSettingsPage() {
  const { session, loading: authLoading } = useAuth();
  const signedIn = !!session;
  const [works, setWorks] = useState<Work[] | null>(null);
  const [thumbUrls, setThumbUrls] = useState<Map<string, string>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [purging, setPurging] = useState<Work | null>(null);

  const load = useCallback(
    () =>
      listTrashedWorks().then(
        async (list) => {
          setWorks(list);
          setError(null);
          try {
            setThumbUrls(await getPhotoUrls(list.map((w) => w.thumbPath)));
          } catch (e) {
            console.error(e);
            reportHandledError("sakuhin/trash-thumb-urls", e);
          }
        },
        (e: unknown) => {
          console.error(e);
          reportHandledError("list/sakuhin-trash", e);
          setError(describeErrorForUser(e, "ゴミ箱の読み込みに失敗しました"));
          setWorks((prev) => prev ?? []);
        },
      ),
    [],
  );

  useEffect(() => {
    if (authLoading || !signedIn) return;
    void load();
  }, [authLoading, signedIn, load]);

  async function run(work: Work, action: () => Promise<void>, failure: string) {
    setBusyId(work.id);
    setError(null);
    try {
      await action();
      await load();
    } catch (e) {
      console.error(e);
      reportHandledError("sakuhin/trash-action", e);
      setError(describeErrorForUser(e, failure));
    } finally {
      setBusyId(null);
    }
  }

  async function purge() {
    const work = purging;
    setPurging(null);
    if (work) await run(work, () => deleteWork(work), "完全に削除できませんでした");
  }

  return (
    <SettingsPage
      title="ゴミ箱"
      description="削除した作品は、写真ごとここに残ります。元に戻すか、完全に削除できます(自動では消えません)。"
      requireLogin
      signedIn={signedIn}
      loading={authLoading || (signedIn && works === null)}
    >
      {error && (
        <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
          {error}
        </p>
      )}
      {works && works.length === 0 && !error && <p className="text-sm text-[var(--sub)]">ゴミ箱は空です。</p>}
      <ul className="flex flex-col gap-3">
        {(works ?? []).map((work) => {
          const title = work.title || "無題";
          const url = thumbUrls.get(work.thumbPath);
          const busy = busyId === work.id;
          return (
            <li key={work.id} className="flex items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- 署名付き URL の小さなサムネイル */}
              {url ? <img src={url} alt="" className="h-16 w-16 flex-none rounded-lg object-cover" /> : <div className="h-16 w-16 flex-none rounded-lg bg-[var(--line)]" />}
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <p className="truncate text-sm font-bold">{title}</p>
                <p className="text-xs text-[var(--sub)]">削除した日: {work.deletedAt ? toDateInputValue(new Date(work.deletedAt)) : ""}</p>
                <div className="flex gap-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void run(work, () => restoreWork(work.id), "元に戻せませんでした")}
                    className="text-[13px] font-bold text-[var(--accent-text)] disabled:opacity-50"
                  >
                    元に戻す
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setPurging(work)}
                    className="text-[13px] font-bold text-[var(--danger)] disabled:opacity-50"
                  >
                    完全に削除する
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <ConfirmDialog
        title="完全に削除しますか"
        tone="danger"
        open={purging !== null}
        message={`『${purging?.title || "無題"}』を完全に削除しますか？写真も消え、元に戻せません。`}
        confirmLabel="完全に削除する"
        onConfirm={() => void purge()}
        onCancel={() => setPurging(null)}
      />
    </SettingsPage>
  );
}
