import Link from "next/link";
import { prefName } from "@note/core/map/japan";
import { Stamp } from "@/components/Stamp";
import { countryName } from "@/lib/countries";
import { lastVisitedOn, visitCount } from "@/lib/places";
import type { Place } from "@/lib/types";

export const placeLabel = (p: Pick<Place, "country" | "pref" | "city">): string =>
  p.country === "JP" ? `${prefName(p.pref)}${p.city ? `・${p.city}` : ""}` : countryName(p.country);

const fmt = (d: string) => d.replace(/-/g, "/");

/** 一覧の1行(docs/SPEC.md §5.2): 左に小さなスタンプ、名前、都道府県・市区町村、〇回・最後に行った日。 */
export function PlaceRow({ place, me }: { place: Place; me: string | null }) {
  const last = lastVisitedOn(place);
  return (
    <Link href={`/place/${place.id}`} className="flex items-center gap-3 border-b border-[var(--line)] py-2.5 last:border-b-0">
      <Stamp place={place} me={me} size={52} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold">{place.name}</span>
        <span className="block truncate text-[13px] text-[var(--sub)]">
          {place.shared && me !== place.createdBy && <span className="mr-1 rounded-[6px] bg-[var(--accent-soft)] px-1.5 py-0.5 text-[12px] font-bold text-[var(--accent-text)]">共有</span>}
          {placeLabel(place)}
        </span>
        <span className="block truncate text-[13px] text-[var(--sub)]">
          {visitCount(place)}回{last ? `・最後 ${fmt(last)}` : ""}
        </span>
      </span>
      <span aria-hidden="true" className="text-[var(--sub)]">›</span>
    </Link>
  );
}
