import Link from "next/link";
import { BalloonBall } from "@/components/Balloon";
import {
  colorOf,
  emojiOf,
  fulfilledText,
  labelText,
  sectionRange,
  sectionTitle,
  whenText,
  type AgePerson,
  type Dream,
  type DreamSection,
} from "@/lib/dreams";

function LabelTag({ dream, names }: { dream: Dream; names: ReadonlyMap<string, string> }) {
  const tone = dream.label === "family" ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" : "bg-[var(--amber-soft)] text-[var(--amber-text)]";
  return <span className={`rounded-full px-2 py-px text-[12px] font-bold ${tone}`}>{labelText(dream, names)}</span>;
}

function DreamRow({ dream, people, names }: { dream: Dream; people: readonly AgePerson[]; names: ReadonlyMap<string, string> }) {
  return (
    <li>
      <Link href={`/item?id=${dream.id}`} className="flex items-start gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3.5 py-3">
        <span className="grid w-[52px] flex-none place-items-center">
          <BalloonBall color={colorOf(dream)} emoji={emojiOf(dream)} size="thumb" />
        </span>
        <span className="min-w-0">
          <span className="block text-base leading-snug font-bold break-words">{dream.title}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--sub)]">
            <span>{whenText(dream.when, people)}</span>
            <LabelTag dream={dream} names={names} />
          </span>
        </span>
      </Link>
    </li>
  );
}

/**
 * 一覧の下の段のリスト(docs/SPEC.md §6.1)。時期の区切りの見出しで並べ、いちばん下に「叶ったこと」を折りたたんで出す。
 * 風船とリストのどちらを押しても詳細へ。
 */
export function DreamList({
  sections,
  fulfilled,
  people,
  names,
  currentYear,
  fulfilledOpen,
  onFulfilledToggle,
}: {
  sections: DreamSection[];
  fulfilled: Dream[];
  people: readonly AgePerson[];
  names: ReadonlyMap<string, string>;
  currentYear: number;
  fulfilledOpen: boolean;
  onFulfilledToggle: (open: boolean) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      {sections.map((section) => {
        const range = sectionRange(section.key, currentYear);
        return (
          <section key={section.key} className="flex flex-col gap-2" aria-label={sectionTitle(section.key)}>
            <h2 className="mx-0.5 mt-2 flex items-baseline gap-2 text-[13px] font-bold text-[var(--sub)]">
              {sectionTitle(section.key)}
              {range && <small className="text-[12px] font-medium opacity-85">{range}</small>}
            </h2>
            <ul className="flex flex-col gap-2">
              {section.dreams.map((dream) => (
                <DreamRow key={dream.id} dream={dream} people={people} names={names} />
              ))}
            </ul>
          </section>
        );
      })}

      {fulfilled.length > 0 && (
        <details
          id="fulfilled"
          open={fulfilledOpen}
          onToggle={(e) => onFulfilledToggle(e.currentTarget.open)}
          className="mt-2 scroll-mt-24 rounded-2xl border border-[var(--line)] bg-[var(--surface-2)]"
        >
          <summary className="flex cursor-pointer list-none justify-between px-4 py-3 text-sm font-bold text-[var(--sub)] [&::-webkit-details-marker]:hidden">
            <span>叶ったこと</span>
            {/* 開け閉めできることが見て分かるよう、件数の右に印を出す(#587)。開閉の状態は details が読み上げに伝えるので、印は読ませない。 */}
            <span className="flex items-center gap-2">
              <span>{fulfilled.length}</span>
              <span aria-hidden="true" data-testid="fulfilled-marker">
                {fulfilledOpen ? "▾" : "▸"}
              </span>
            </span>
          </summary>
          <ul className="flex flex-col gap-2 border-t border-[var(--line)] p-3">
            {fulfilled.map((dream) => (
              <li key={dream.id}>
                <Link href={`/item?id=${dream.id}`} className="block rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3.5 py-3">
                  <span className="block text-base leading-snug font-bold break-words">
                    <span className="text-[var(--accent-text)]">✓ </span>
                    {dream.title}
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--sub)]">
                    {dream.fulfilledOn && <span>{fulfilledText(dream.fulfilledOn)}</span>}
                    <LabelTag dream={dream} names={names} />
                  </span>
                  {dream.fulfilledNote && <span className="mt-1.5 block text-[13px] whitespace-pre-wrap">{dream.fulfilledNote}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
