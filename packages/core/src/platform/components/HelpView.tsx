import Link from "next/link";

// 設定 › 使い方(#648)。本文はアプリごとのデータ(src/data/help.ts)に置き、見出し・リンクの形だけ共通にする。

export interface HelpContent {
  /** 毎日の基本の流れ。 */
  flow: readonly string[];
  /** そのアプリの言葉の意味。 */
  terms: readonly { term: string; meaning: string }[];
  /** 困ったときの行き先。 */
  trouble: readonly { label: string; href: string }[];
}

export function HelpView({ content }: { content: HelpContent }) {
  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2">
        <h2 className="text-[15px] font-bold">基本の流れ</h2>
        <ol className="list-decimal space-y-1 pl-5 text-sm leading-relaxed">
          {content.flow.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ol>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-[15px] font-bold">言葉の意味</h2>
        <dl className="flex flex-col gap-2 text-sm leading-relaxed">
          {content.terms.map(({ term, meaning }) => (
            <div key={term}>
              <dt className="font-bold">{term}</dt>
              <dd className="text-[var(--sub)]">{meaning}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-[15px] font-bold">困ったとき</h2>
        <ul className="flex flex-col gap-1 text-sm">
          {content.trouble.map(({ label, href }) => (
            <li key={href + label}>
              <Link href={href} className="inline-flex min-h-11 items-center text-[var(--accent-text)] underline underline-offset-2">
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
