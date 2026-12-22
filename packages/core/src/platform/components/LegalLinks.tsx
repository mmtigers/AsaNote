import Link from "next/link";

// どの画面の下にも出す、プライバシーポリシー・利用規約・お問い合わせへのリンク。
// ルートレイアウト(サーバー側)に置くので、ログイン前に開いた画面の HTML にも入る。
// 押せる高さは 24px 以上(Lighthouse の target-size)。文字は --sub(本文の補足と同じ、4.5:1 以上)。
export function LegalLinks() {
  const linkClass = "inline-flex min-h-6 items-center px-1 underline underline-offset-2";
  return (
    <nav aria-label="このノートについて" className="mx-auto flex max-w-md flex-wrap justify-center gap-x-2 px-4 pt-10 pb-4 text-xs text-[var(--sub)]">
      <Link href="/privacy" className={linkClass}>
        プライバシーポリシー
      </Link>
      <Link href="/terms" className={linkClass}>
        利用規約
      </Link>
      <Link href="/contact" className={linkClass}>
        お問い合わせ
      </Link>
    </nav>
  );
}
