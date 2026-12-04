import { CATALOG, type CatalogKey, type Mood } from "@/lib/catalog";

const K = "#3b3324";
const STROKE = { stroke: K, strokeWidth: 3, strokeLinecap: "round", strokeLinejoin: "round" } as const;

function Body({ shape, color }: { shape: string; color: string }) {
  if (shape === "tall")
    return (
      <>
        <rect x="20" y="5" width="60" height="90" rx="18" fill={color} {...STROKE} />
        <path d="M28 30h44" {...STROKE} opacity=".25" />
      </>
    );
  if (shape === "wide") return <rect x="5" y="18" width="90" height="68" rx="20" fill={color} {...STROKE} />;
  if (shape === "round") return <circle cx="50" cy="52" r="43" fill={color} {...STROKE} />;
  return <rect x="10" y="10" width="80" height="82" rx="24" fill={color} {...STROKE} />;
}

function Face({ mood, y }: { mood: Mood; y: number }) {
  const dots = (
    <>
      <circle cx="39" cy={y} r="4" fill={K} />
      <circle cx="61" cy={y} r="4" fill={K} />
    </>
  );
  const cheeks = (
    <>
      <circle cx="31" cy={y + 9} r="5" fill="#FF8A9A" opacity=".5" />
      <circle cx="69" cy={y + 9} r="5" fill="#FF8A9A" opacity=".5" />
    </>
  );
  const happyEyes = <path d={`M34 ${y + 1}q5-7 10 0M56 ${y + 1}q5-7 10 0`} fill="none" {...STROKE} />;
  switch (mood) {
    case "proud":
      return (
        <>
          {happyEyes}
          <path d={`M40 ${y + 9}q10 12 20 0z`} fill={K} {...STROKE} />
          {cheeks}
          <path d="M84 13l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" fill="#F2B21B" stroke={K} strokeWidth="1.5" />
        </>
      );
    case "busy":
      return (
        <>
          {dots}
          <path d={`M41 ${y + 13}q4-4 8 0t8 0`} fill="none" {...STROKE} />
          <path d="M80 21q6 9 0 14q-6-5 0-14z" fill="#7CC4FF" stroke={K} strokeWidth="2" />
        </>
      );
    case "sleepy":
      return (
        <>
          <path d={`M34 ${y}h10M56 ${y}h10`} fill="none" {...STROKE} />
          <circle cx="50" cy={y + 12} r="3.5" fill={K} />
          <text x="72" y="26" fontSize="16" fontWeight="700" fill={K} fontFamily="sans-serif">z</text>
        </>
      );
    case "off":
      return (
        <>
          <path d={`M34 ${y - 1}q5 6 10 0M56 ${y - 1}q5 6 10 0`} fill="none" {...STROKE} />
          <path d={`M45 ${y + 11}q5 4 10 0`} fill="none" {...STROKE} />
          <text x="68" y="24" fontSize="15" fontWeight="700" fill={K} fontFamily="sans-serif">Zz</text>
        </>
      );
    case "sad":
      return (
        <>
          {dots}
          <path d={`M42 ${y + 16}q8-8 16 0`} fill="none" {...STROKE} />
          <path d={`M62 ${y + 6}q3 5 0 8q-3-3 0-8z`} fill="#7CC4FF" stroke={K} strokeWidth="1.5" />
        </>
      );
    case "sick":
      return (
        <>
          <path d={`M35 ${y - 4}l8 8M43 ${y - 4}l-8 8M57 ${y - 4}l8 8M65 ${y - 4}l-8 8`} fill="none" {...STROKE} />
          <path d={`M44 ${y + 14}q6-5 12 0`} fill="none" {...STROKE} />
          <rect x="56" y={y - 26} width="22" height="9" rx="3" transform={`rotate(-25 67 ${y - 22})`} fill="#FFFFFF" {...STROKE} />
        </>
      );
    case "clean":
      return (
        <>
          {happyEyes}
          <path d={`M42 ${y + 10}q8 8 16 0`} fill="none" {...STROKE} />
          {cheeks}
          <circle cx="82" cy="20" r="6" fill="#FFFFFF" {...STROKE} />
          <circle cx="90" cy="34" r="4" fill="#FFFFFF" {...STROKE} />
        </>
      );
    default:
      return (
        <>
          {dots}
          <path d={`M42 ${y + 10}q8 8 16 0`} fill="none" {...STROKE} />
          {cheeks}
        </>
      );
  }
}

/** 家電のキャラクター。形と色は種類で、顔は気分で変わる。 */
export function KadenAvatar({ kind, mood = "happy", size, className }: { kind: CatalogKey; mood?: Mood; size: number; className?: string }) {
  const c = CATALOG[kind];
  return (
    <svg className={`ava ${className ?? ""}`} viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
      <Body shape={c.shape} color={c.color} />
      <Face mood={mood} y={c.shape === "tall" ? 48 : 52} />
    </svg>
  );
}
