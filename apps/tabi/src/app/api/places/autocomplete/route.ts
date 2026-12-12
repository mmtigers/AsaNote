import { handleAutocomplete } from "@/lib/server/placesApi";

// 場所の候補(Google の Places API(New)のオートコンプリート)。キーはサーバーだけ(docs/SPEC.md §9.3)。
export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return handleAutocomplete(req);
}
