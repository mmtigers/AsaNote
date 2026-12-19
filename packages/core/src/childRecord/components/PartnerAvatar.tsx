"use client";

// パートナー(自分以外のグループメンバー)が作成した記録に付与する、誰の記録かの目印。
// 呼び名(#545)があれば呼び名の先頭1文字、無ければメールアドレスの先頭1文字を丸バッジで表示する軽量な代替アバター。
export function PartnerAvatar({ email, name }: { email: string | null | undefined; name?: string | null }) {
  const nickname = (name ?? "").trim();
  const trimmed = (email ?? "").trim();
  const label = nickname || trimmed;
  // 絵文字・サロゲートペアを1文字として扱う。
  const initial = label ? Array.from(label)[0]!.toUpperCase() : "?";

  return (
    <span
      title={label || "パートナーの記録"}
      aria-label={label ? `${label}の記録` : "パートナーの記録"}
      className="flex h-5 w-5 flex-none items-center justify-center rounded-full bg-[var(--accent-soft)] text-[12px] font-bold text-[var(--accent-text)]"
    >
      {initial}
    </span>
  );
}
