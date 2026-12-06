import { notebook, type Recipe } from "@/lib/recipes";

/** 材料の書き込み(赤ペン)。前の分量に線を引き、赤で今の分量。定番までの道筋の変更だけ(SPEC §4)。 */
export function NotebookWrites({ recipe, quiet = false }: { recipe: Pick<Recipe, "versions" | "best">; quiet?: boolean }) {
  const { rows, memos } = notebook(recipe);
  if (rows.length === 0 && memos.length === 0) return quiet ? null : <p className="nb-sub">まだ書き込みはありません</p>;
  return (
    <>
      {rows.map((r) => (
        <p key={r.item} className="nb-line">
          <span>{r.item}</span>
          <span>
            {r.from && <s>{r.from}</s>} <span className="nb-pen">{r.to}</span>
          </span>
        </p>
      ))}
      {memos.map((m, i) => (
        <p key={`${i}-${m}`} className="nb-pen">
          {m}
        </p>
      ))}
    </>
  );
}
