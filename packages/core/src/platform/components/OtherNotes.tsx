import Link from "next/link";
import { noteApps, type NoteAppId } from "../noteApps";

const cardClass = "flex h-full flex-col gap-1 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-sm";

// 「ほかのノート」の一覧(ノートシリーズ共通)。ほかのノートは新しいタブで開く。
// 自分自身は「いま開いているノート」と表示してリンクにしない。URL 未定のものは「更新予定」。
export function OtherNotes({ current }: { current: NoteAppId }) {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-6">
      <header className="flex flex-col gap-2">
        <Link href="/settings" className="self-start text-sm text-[var(--sub)] focus:ring-2 focus:ring-[var(--accent)]">
          ← 設定
        </Link>
        <h1 className="text-lg font-bold">ほかのノート</h1>
        <p className="text-xs text-[var(--sub)]">ノートシリーズのほかのアプリです。押すと新しいタブで開きます。</p>
      </header>
      <ul className="grid grid-cols-2 gap-3">
        {noteApps.map((app) => (
          <li key={app.id}>
            <OtherNoteCard app={app} current={app.id === current} />
          </li>
        ))}
      </ul>
    </main>
  );
}

function OtherNoteCard({ app, current }: { app: (typeof noteApps)[number]; current: boolean }) {
  const body = (
    <>
      <span aria-hidden="true" className="text-3xl leading-none">
        {app.icon}
      </span>
      <span className="mt-3 text-[15px] font-bold">{app.title}</span>
      <span className="text-xs text-[var(--sub)]">{app.description}</span>
    </>
  );
  if (current) {
    return (
      <div className={`${cardClass} bg-[var(--surface-2)]`} aria-current="page">
        {body}
        <span className="mt-1 text-xs font-bold text-[var(--accent)]">いま開いているノート</span>
      </div>
    );
  }
  if (app.url === null) {
    return (
      <div className={`${cardClass} opacity-60`}>
        {body}
        <span className="mt-1 text-xs font-bold text-[var(--sub)]">更新予定</span>
      </div>
    );
  }
  return (
    <a
      href={app.url}
      target="_blank"
      rel="noopener noreferrer"
      className={`${cardClass} focus:ring-2 focus:ring-[var(--accent)] active:bg-[var(--surface-2)]`}
    >
      {body}
      <span className="mt-1 text-xs font-bold text-[var(--accent)]">開く ↗</span>
    </a>
  );
}
