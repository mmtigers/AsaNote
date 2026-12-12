import { prefName } from "@note/core/map/japan";
import { countryName } from "@/lib/countries";
import { myRating, stampLabel, stampStyle, stampTilt } from "@/lib/stamps";
import { visitCount } from "@/lib/places";
import type { Place } from "@/lib/types";

const INK_VAR = { shu: "var(--shu)", ai: "var(--ai)", sumi: "var(--sumi)", sumiLight: "var(--sumi-light)" } as const;

/** 丸いスタンプ(docs/SPEC.md §5.5)。外側に都道府県(海外は国)、中央に場所の名前、下に回数。中は塗らない。 */
export function Stamp({ place, me, size = 72, countOverride }: { place: Place; me: string | null; size?: number; countOverride?: number }) {
  const rating = me ? myRating(place, me) : null;
  const { ink, ring } = stampStyle(rating);
  const color = INK_VAR[ink];
  const n = countOverride ?? visitCount(place);
  const label = place.country === "JP" ? prefName(place.pref) : countryName(place.country);
  const name = stampLabel(place.name);
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={`${place.name}のスタンプ`} style={{ transform: `rotate(${stampTilt(place.id)}deg)`, flex: "none" }}>
      <g fill={color} textAnchor="middle" fontFamily="Zen Maru Gothic, sans-serif" fontWeight={700}>
        {ring === "double" ? (
          <>
            <circle cx="50" cy="50" r="46" fill="none" stroke={color} strokeWidth="2.5" />
            <circle cx="50" cy="50" r="40" fill="none" stroke={color} strokeWidth="1.2" />
          </>
        ) : (
          <circle cx="50" cy="50" r="45" fill="none" stroke={color} strokeWidth="2.5" strokeDasharray={ring === "dashed" ? "4 4" : undefined} />
        )}
        <text x="50" y="30" fontSize="10">{label}</text>
        <text x="50" y={name.text.length > 4 ? 52 : 55} fontSize={name.size}>{name.text}</text>
        <text x="50" y="76" fontSize="11">{n > 1 ? `×${n}` : ""}</text>
      </g>
    </svg>
  );
}

/** まだ行っていない枠(点線の丸)。 */
export function EmptyStamp({ label, size = 72, sub }: { label: string; size?: number; sub?: string }) {
  return (
    <div
      aria-hidden="true"
      className="flex flex-none flex-col items-center justify-center rounded-full border-2 border-dashed text-center text-[11px] font-bold leading-tight text-[var(--sub)]"
      style={{ width: size, height: size, borderColor: "var(--vac)" }}
    >
      <span className="px-1">{label}</span>
      {sub && <span className="text-[10px] font-normal">{sub}</span>}
    </div>
  );
}
