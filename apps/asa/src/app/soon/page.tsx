// 下部ナビ4番目の「準備中」。将来の機能が入るまでの場所で、知らせるだけの画面。
export default function SoonPage() {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-6">
      <h1 className="text-lg font-bold">🔜 準備中</h1>
      <p className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 text-sm text-[var(--sub)] shadow-sm">
        この場所には、今後新しい機能が入ります。お楽しみに。
      </p>
    </main>
  );
}
