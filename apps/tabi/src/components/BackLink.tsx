import Link from "next/link";

/** 画面の上の「← 〇〇」(ノートの外に置く小さな戻り先)。 */
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="self-start py-1 text-sm text-[var(--ink)]">
      ← {label}
    </Link>
  );
}
