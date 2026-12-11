import { AppHeader } from "@/components/AppHeader";

// まだ作っていない画面の入れ物(実装タスクの順に、中身を足していく。docs/SPEC.md §13)。
export function ComingSoon({ title, note }: { title: string; note: string }) {
  return (
    <>
      <AppHeader />
      <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-6">
        <h2 className="hand text-2xl">{title}</h2>
        <p className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-5 text-sm leading-relaxed text-[var(--sub)]">{note}</p>
      </main>
    </>
  );
}
