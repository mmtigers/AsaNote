import { handleNearby } from "@/lib/server/placesApi";

// 現在地の周辺の場所を返す(Google の Nearby Search)。キーはサーバーだけ。
export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return handleNearby(req);
}
