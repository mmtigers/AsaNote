"use client";

import { Chip } from "@/components/ui";
import { STAGES, STAGE_LABELS, type Child, type Movie, type Stage } from "@/lib/types";

// 札に出すオススメ(「👪 家族にオススメ」「🧒 智矢・涼花にいつでも」)。同じ時期の子どもは1枚にまとめる。
export function recTags(m: Pick<Movie, "recommendFamily" | "kidRecommends">, kids: readonly Child[], inGroup: boolean): string[] {
  const by = new Map<Stage, string[]>();
  for (const k of kids) {
    const st = m.kidRecommends[k.id];
    if (st) by.set(st, [...(by.get(st) ?? []), k.name]);
  }
  const out: string[] = [];
  if (inGroup && m.recommendFamily) out.push("👪 家族にオススメ");
  for (const st of STAGES) {
    const names = by.get(st);
    if (names) out.push(`🧒 ${names.join("・")}に${st === "any" ? "いつでも" : ` ${STAGE_LABELS[st]}から`}`);
  }
  return out;
}

function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="my-1.5 flex min-h-11 items-center justify-between gap-2.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3.5">
      <span>{label}</span>
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="h-5 w-5 accent-[var(--accent)]" />
    </label>
  );
}

/** オススメの欄(家族・子どもごとのスイッチと、子どもの「いつ観るのがいい?」)。 */
export function RecBlock({ kids, inGroup, family, kidRecs, onFamily, onKids }: { kids: readonly Child[]; inGroup: boolean; family: boolean; kidRecs: Record<string, Stage>; onFamily: (v: boolean) => void; onKids: (v: Record<string, Stage>) => void }) {
  return (
    <div>
      {inGroup && <Switch label="👪 家族にもオススメ" on={family} onChange={onFamily} />}
      {kids.map((k) => {
        const on = kidRecs[k.id] != null;
        return (
          <div key={k.id}>
            <Switch
              label={`🧒 ${k.name}にもオススメ`}
              on={on}
              onChange={(v) => {
                const next = { ...kidRecs };
                if (v) next[k.id] = "any";
                else delete next[k.id];
                onKids(next);
              }}
            />
            {on && (
              <div className="mb-2.5 ml-3">
                <span className="text-[13px] text-[var(--sub)]">いつ観るのがいい?</span>
                <div role="group" aria-label={`${k.name}にいつ観るのがいい?`} className="mt-1 flex flex-wrap gap-1.5">
                  {STAGES.map((st) => (
                    <Chip key={st} on={kidRecs[k.id] === st} onClick={() => onKids({ ...kidRecs, [k.id]: st })}>
                      {STAGE_LABELS[st]}
                    </Chip>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}
      {inGroup && <p className="mt-1.5 text-[13px] text-[var(--sub)]">オススメすると家族にも見えます</p>}
    </div>
  );
}
