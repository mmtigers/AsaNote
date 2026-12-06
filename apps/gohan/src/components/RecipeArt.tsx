import { ART } from "@/lib/art";
import { categoryOf, type Recipe } from "@/lib/recipes";

// レシピの絵。スクショがあれば1枚目、無ければはじめの料理のイラスト、それも無ければ分類の絵文字(SPEC §5)。
export function RecipeArt({ recipe, shotUrl, emojiSize = 44 }: { recipe: Pick<Recipe, "builtinKey" | "category">; shotUrl?: string; emojiSize?: number }) {
  if (shotUrl) {
    // eslint-disable-next-line @next/next/no-img-element -- 期限つきの URL(Supabase Storage)をそのまま出す
    return <img src={shotUrl} alt="" className="h-full w-full rounded-lg object-cover" />;
  }
  const svg = recipe.builtinKey ? ART[recipe.builtinKey] : undefined;
  if (svg) return <span aria-hidden="true" className="zukan-art block h-full w-full" dangerouslySetInnerHTML={{ __html: svg }} />;
  return (
    <span aria-hidden="true" className="flex h-full w-full items-center justify-center" style={{ fontSize: emojiSize }}>
      {categoryOf(recipe.category).emoji}
    </span>
  );
}
