// 子どもの丸い顔写真。写真が無い(読み込み中・取得できない)ときは、名前の頭文字を出す。
export function ChildAvatar({ name, url, size = 28 }: { name: string; url?: string | null; size?: number }) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.46) };
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element -- 署名付き URL の小さな丸い写真(最適化の対象にしない)
    return <img src={url} alt="" aria-hidden="true" style={style} className="flex-none rounded-full object-cover" />;
  }
  return (
    <span aria-hidden="true" style={style} className="grid flex-none place-items-center rounded-full bg-[var(--accent-soft)] font-bold text-[var(--accent-text)]">
      {Array.from(name.trim())[0] ?? "?"}
    </span>
  );
}
