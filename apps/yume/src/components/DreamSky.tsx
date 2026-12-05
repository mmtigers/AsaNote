import Link from "next/link";
import { Balloon } from "@/components/Balloon";
import {
  BAND_KEYS,
  bandScale,
  colorOf,
  emojiOf,
  layoutSky,
  sectionTitle,
  whenText,
  type AgePerson,
  type BandKey,
  type SkyPlan,
} from "@/lib/dreams";

const BAND_HEIGHT = 62;
const GROUND_HEIGHT = 64;

function bandBottom(band: BandKey): number {
  return GROUND_HEIGHT + BAND_HEIGHT * BAND_KEYS.indexOf(band);
}

/** 揺れの始まりをずらす(全部が同じ動きにならないように)。id から決めるので、描き直しても変わらない。 */
function delayOf(id: string): number {
  let n = 0;
  for (const ch of id) n = (n * 31 + ch.charCodeAt(0)) % 997;
  return -((n % 42) / 10);
}

/**
 * 一覧の上の段の「空」(docs/SPEC.md §6.3)。目安の年の区切りを下から上へ5つの帯にし、ゆめを風船で浮かべる。
 * 時期の無いゆめは地面に、ひもでつないで並べる。押すと詳細へ。
 */
export function DreamSky({
  plan,
  people,
  currentYear,
  onOpenFulfilled,
}: {
  plan: SkyPlan;
  people: readonly AgePerson[];
  currentYear: number;
  onOpenFulfilled: () => void;
}) {
  const spots = layoutSky([
    ...plan.ground.map((d) => ({ id: d.id, row: -1 as const })),
    ...plan.sky.map(({ dream, band }) => ({ id: dream.id, row: BAND_KEYS.indexOf(band) as 0 | 1 | 2 | 3 | 4 })),
  ]);

  return (
    <div className="yume-sky -mx-4" role="group" aria-label="ゆめの空">
      {BAND_KEYS.map((band) => (
        <div key={band} className="yume-band" style={{ bottom: bandBottom(band) }}>
          <span className="absolute top-0.5 left-2.5 text-[10px] font-bold text-[var(--sub)]">
            {sectionTitle(band)}
            <small className="ml-0.5 font-medium">{bandScale(band, currentYear)}</small>
          </span>
        </div>
      ))}
      <div className="yume-cloud" style={{ left: "38%", top: 58, width: 64, height: 16 }} />
      <div className="yume-cloud" style={{ left: "46%", top: 158, width: 50, height: 13 }} />

      <button
        type="button"
        onClick={onOpenFulfilled}
        className="absolute top-2.5 right-3 z-[2] h-[34px] w-[116px] border-0 bg-transparent p-0"
        aria-label={`叶った雲 ${plan.fulfilled}こ。叶ったことを見る`}
      >
        <span className="yume-cloud inset-0 opacity-95" />
        <b className="absolute inset-0 z-[1] grid place-items-center pt-1 text-[11px] text-[#26384a]">叶った雲 ☁️ {plan.fulfilled}こ</b>
      </button>

      {plan.sky.map(({ dream, band }) => {
        const { leftPercent, lift } = spots.get(dream.id) ?? { leftPercent: 50, lift: 0 };
        return (
          <Link
            key={dream.id}
            href={`/item?id=${dream.id}`}
            aria-label={dream.title}
            className="absolute -translate-x-1/2 rounded-xl"
            style={{ left: `${leftPercent}%`, bottom: bandBottom(band) - 4 + lift, zIndex: 6 - BAND_KEYS.indexOf(band) }}
          >
            <Balloon color={colorOf(dream)} emoji={emojiOf(dream)} motion="floating" name={dream.title} delaySeconds={delayOf(dream.id)} />
          </Link>
        );
      })}

      <div className="yume-ground">
        <span className="absolute top-1 left-2.5 text-[10px] font-bold text-[color-mix(in_srgb,var(--mint)_70%,var(--ink))]">
          地面(きっかけ待ち・未定)
        </span>
      </div>
      {plan.ground.map((dream) => (
        <Link
          key={dream.id}
          href={`/item?id=${dream.id}`}
          aria-label={dream.title}
          className="absolute bottom-0.5 -translate-x-1/2 rounded-xl"
          style={{ left: `${spots.get(dream.id)?.leftPercent ?? 50}%`, zIndex: 1 }}
        >
          <Balloon
            color={colorOf(dream)}
            emoji={emojiOf(dream)}
            motion="tied"
            small
            delaySeconds={delayOf(dream.id)}
            name={
              <>
                {dream.title}
                <small className="block text-center text-[9px] font-medium text-[var(--sub)]">
                  {whenText(dream.when, people)}
                </small>
              </>
            }
          />
        </Link>
      ))}

      {plan.hidden > 0 && <p className="absolute right-3 bottom-[70px] text-[10px] text-[var(--sub)]">ほか {plan.hidden}こ は下のリストに</p>}
    </div>
  );
}
