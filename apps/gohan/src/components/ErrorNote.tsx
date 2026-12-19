/** 画面の上に出すエラーの知らせ。`onRetry` を渡すと「もう一度読み込む」を添える(#529)。 */
export function ErrorNote({ message, onRetry }: { message: string | null; onRetry?: () => void }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
      {message}
      {onRetry && (
        <>
          {" "}
          <button type="button" className="underline" onClick={onRetry}>
            もう一度読み込む
          </button>
        </>
      )}
    </p>
  );
}
