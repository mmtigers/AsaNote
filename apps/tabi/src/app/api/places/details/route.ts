import { handleDetails } from "@/lib/server/placesApi";

// 候補を選んだあと、都道府県・市区町村・国を取り出す(Google の Place Details)。キーはサーバーだけ。
export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return handleDetails(req);
}
