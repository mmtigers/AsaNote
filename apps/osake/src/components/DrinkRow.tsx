import Link from "next/link";
import { KIND_ICON } from "@/lib/kinds";
import { flag, originText } from "@/lib/origins";
import type { DrinkSummary } from "@/lib/stats";

/** 飲んだお酒の1行(1行目に名前、2行目に国旗・産地・回数・最後に飲んだ日)。 */
export function DrinkRow({ item }: { item: DrinkSummary }) {
  const { drink, count, lastOn } = item;
  const origin = originText(drink.origin);
  return (
    <Link href={`/drink/${drink.id}`} className="flex items-center gap-3 border-b border-[var(--line)] px-1 py-3 last:border-b-0">
      <span aria-hidden className="text-xl">{KIND_ICON[drink.kind]}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium">{drink.name}</span>
        <span className="block truncate text-xs text-[var(--sub)]">
          {drink.origin.country ? `${flag(drink.origin.country)} ` : ""}
          {origin ? `${origin} · ` : ""}
          {count}回 · {lastOn.slice(5).replace("-", "/")}
        </span>
      </span>
      <span aria-hidden className="text-[var(--sub)]">›</span>
    </Link>
  );
}
