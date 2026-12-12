// 画面の下に一瞬出す知らせ(丸いボタンにかからない高さ)。
export function Toast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="status" className="fixed bottom-28 left-1/2 z-40 -translate-x-1/2 rounded-full bg-[var(--ink)] px-5 py-2.5 text-sm text-[var(--bg)] shadow-lg">
      {message}
    </p>
  );
}
