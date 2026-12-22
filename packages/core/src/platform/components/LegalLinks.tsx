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

// 設定画面に出す、同じ3つのページへの入口(#676)。どの画面の下にもある LegalLinks とは別に、
// 設定から探す人にも見つかるよう、設定の入口(SettingsMenu)と、おやノートの「家族」の画面に置く。
// 押せる高さは 44px 以上(設定のほかの行とそろえる)。
export function SettingsLegalSection() {
  const rows = [
    { href: "/privacy", label: "プライバシーポリシー" },
    { href: "/terms", label: "利用規約" },
    { href: "/contact", label: "お問い合わせ" },
  ];
  return (
    <section aria-labelledby="settings-legal-heading" className="flex flex-col gap-2">
      <h2 id="settings-legal-heading" className="text-sm font-bold text-[var(--sub)]">
        このノートについて
      </h2>
      <ul className="overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)]">
        {rows.map((row, i) => (
          <li key={row.href} className={i > 0 ? "border-t border-[var(--line)]" : undefined}>
            <Link href={row.href} className="flex min-h-11 items-center justify-between px-4 text-sm active:bg-[var(--surface-2)]">
              <span>{row.label}</span>
              <span aria-hidden="true" className="text-[var(--sub)]">
                ›
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
