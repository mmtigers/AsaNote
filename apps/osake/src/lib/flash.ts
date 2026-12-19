// 記録して「好み」の画面に戻ったとき、記録したお酒の種類に切り替えるための受け渡し(SPEC §5)。メモリの中だけで持つ。
// 「記録しました」の知らせは、レイアウトにある共通のトーストで出す(#524。どの画面に戻っても出る)。
// 戻った先が「好み」でなければ使われないので、少し経ったものは捨てる(あとで「好み」を開いたときに、古い種類へ切り替わらないように)。
import type { Kind } from "./kinds";

export const RECORDED_KIND_MAX_AGE_MS = 10_000;

let pending: { kind: Kind; at: number } | null = null;

export function setRecordedKind(kind: Kind, now: number = Date.now()): void {
  pending = { kind, at: now };
}

/** 直前に記録したお酒の種類を取り出す(取り出すと消える。古いものは null)。 */
export function takeRecordedKind(now: number = Date.now()): Kind | null {
  const p = pending;
  pending = null;
  return p && now - p.at <= RECORDED_KIND_MAX_AGE_MS ? p.kind : null;
}
