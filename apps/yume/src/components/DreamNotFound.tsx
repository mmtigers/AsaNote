import Link from "next/link";

/** 見られない・消されたゆめを開いたとき(または読み込めなかったとき)。 */
export function DreamNotFound({ error }: { error: string | null }) {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
      <p className="rounded-2xl bg-[var(--surface-2)] px-4 py-6 text-center text-sm leading-relaxed text-[var(--sub)]">
        {error ?? "このゆめは見つかりませんでした。削除されたか、見られなくなった可能性があります。"}
      </p>
      <Link href="/" className="self-center rounded-full bg-[var(--accent-strong)] px-5 py-2.5 text-sm font-bold text-[var(--accent-ink)]">
        一覧へもどる
      </Link>
    </main>
  );
}
