import type { Category, Recipe } from "@/lib/recipes";

// はじめの20品(docs/SPEC.md §4.1)。図鑑には最初から並び、書き込むとき(記録・直す・隠す)に初めて DB の行を作る。
// key は DB の gohan_recipes.builtin_key に入る(**公開後は変えない**)。番号は並べた順に 1〜20。
export interface Builtin {
  key: string;
  no: number;
  name: string;
  category: Category;
}

export const BUILTINS: readonly Builtin[] = [
  { key: "nikujaga", no: 1, name: "肉じゃが", category: "main" },
  { key: "tamagoyaki", no: 2, name: "卵焼き", category: "side" },
  { key: "hotcake", no: 3, name: "ホットケーキ", category: "sweets" },
  { key: "curry", no: 4, name: "カレーライス", category: "staple" },
  { key: "hamburg", no: 5, name: "ハンバーグ", category: "main" },
  { key: "karaage", no: 6, name: "鶏の唐揚げ", category: "main" },
  { key: "shogayaki", no: 7, name: "生姜焼き", category: "main" },
  { key: "gyoza", no: 8, name: "餃子", category: "main" },
  { key: "yakizakana", no: 9, name: "焼き魚", category: "main" },
  { key: "mabo", no: 10, name: "麻婆豆腐", category: "main" },
  { key: "omurice", no: 11, name: "オムライス", category: "staple" },
  { key: "chahan", no: 12, name: "チャーハン", category: "staple" },
  { key: "takikomi", no: 13, name: "炊き込みご飯", category: "staple" },
  { key: "meatsauce", no: 14, name: "ミートソース", category: "staple" },
  { key: "udon", no: 15, name: "うどん", category: "staple" },
  { key: "misoshiru", no: 16, name: "味噌汁", category: "soup" },
  { key: "tonjiru", no: 17, name: "豚汁", category: "soup" },
  { key: "potesala", no: 18, name: "ポテトサラダ", category: "side" },
  { key: "kinpira", no: 19, name: "きんぴらごぼう", category: "side" },
  { key: "ohitashi", no: 20, name: "ほうれん草のおひたし", category: "side" },
];

export const BUILTIN_ID_PREFIX = "builtin:";

export function builtinIdOf(key: string): string {
  return `${BUILTIN_ID_PREFIX}${key}`;
}

/** `builtin:<key>` なら key、そうでなければ null。 */
export function builtinKeyOfId(id: string): string | null {
  if (!id.startsWith(BUILTIN_ID_PREFIX)) return null;
  const key = id.slice(BUILTIN_ID_PREFIX.length);
  return BUILTINS.some((b) => b.key === key) ? key : null;
}

/** まだ行が無い、はじめの料理(virtual)。 */
export function virtualRecipe(b: Builtin): Recipe {
  return {
    id: builtinIdOf(b.key),
    builtinKey: b.key,
    no: b.no,
    name: b.name,
    category: b.category,
    body: "",
    url: null,
    source: "",
    best: 1,
    next: "",
    hidden: false,
    versions: [{ n: 1, base: null, change: "はじめの作り方", edits: [] }],
    shots: [],
    virtual: true,
  };
}

/** DB の行に、まだ行の無いはじめの料理を足す(家族の誰かが行を作っていれば、それを使う)。 */
export function withBuiltins(rows: readonly Recipe[]): Recipe[] {
  const have = new Set(rows.map((r) => r.builtinKey).filter((k): k is string => !!k));
  return [...rows, ...BUILTINS.filter((b) => !have.has(b.key)).map(virtualRecipe)];
}
