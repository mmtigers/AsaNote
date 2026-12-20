import Link from "next/link";
import { HelpView } from "@note/core/platform/components/HelpView";
import { helpContent } from "@/data/help";

// 使い方(#648)。おやノートは設定の形が別なので、ホームから開く。
export default function HelpPage() {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 px-4 pt-6">
      <header className="flex flex-col gap-2">
        <Link href="/" className="text-sm text-[var(--accent-text)] underline underline-offset-2">
          ← もどる
        </Link>
        <h1 className="text-lg font-bold">使い方</h1>
      </header>
      <HelpView content={helpContent} />
    </main>
  );
}
