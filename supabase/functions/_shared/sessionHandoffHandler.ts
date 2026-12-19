// session-handoff(ノート間のログインの引き継ぎ。#489・docs/session-handoff-design.md の (A))の本体。
// DB・Auth の操作を引数(store)で受け取るので、Vitest で「作る・交換する・断る」を確かめられる(sessionHandoffHandler.test.ts)。
// index.ts は環境変数・本物のクライアントの組み立てだけを行う。
//
// 流れ:
//   1. 作る(create): 開く側が、自分の access token(Authorization: Bearer)を付けて呼ぶ。本人を確かめ、ランダムなコードを作り、
//      DB(session_handoff_codes)にはコードの SHA-256 と本人・期限だけを置く。コードは開く側にだけ返す(URL の # に載せる)。
//   2. 交換する(exchange): 開いた先が、URL から読んだコードを送る。期限内で未使用の行を「使用済み」にできたときだけ(1回だけ)、
//      その人のマジックリンクを管理用の API で(メールを送らずに)作り、token_hash を返す。開いた先は verifyOtp で
//      **自分の新しいセッション**を作る(開く側と refresh token を分け合わない)。
// 失敗したときは、開いた先がログイン画面になるだけ(今の「引き継げないとき」と同じ)。
// ログに個人の情報(コード・メールアドレス・ID)を出さない。

/** コードの期限。短いほど安全で、通信が遅いと引き継げないことが増える(設計メモの案のとおり 2 分)。 */
export const CODE_TTL_MS = 2 * 60 * 1000;
/** 1人が短い間に作れるコードの数(まとめてインストールで続けて開いても足りる数)。 */
export const CREATE_LIMIT = 30;
export const CREATE_WINDOW_MS = 10 * 60 * 1000;
/** 期限が切れてからこの時間を過ぎた行は、作るときに消す。 */
export const STALE_AFTER_MS = 60 * 60 * 1000;
/** コードの形(base64url。作るのは 32 バイト = 43 文字)。 */
const CODE_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

export type VerificationType = "magiclink" | "email";

export interface MagicLinkToken {
  tokenHash: string;
  type: VerificationType;
}

export interface SessionHandoffStore {
  /** access token から、本人の ID を返す(確かめられなければ null)。 */
  userIdFromToken(token: string): Promise<string | null>;
  /** その人が since 以降に作ったコードの数。 */
  countCreatedSince(userId: string, since: string): Promise<number>;
  insertCode(row: { codeHash: string; userId: string; expiresAt: string }): Promise<void>;
  /** 期限が before より前の行を消す。 */
  deleteExpiredBefore(before: string): Promise<void>;
  /** 期限内(expires_at > now)で未使用の行を、使用済みにして本人の ID を返す。無ければ null。1回だけ成功すること。 */
  consumeCode(codeHash: string, now: string): Promise<string | null>;
  /** 本人のメールアドレス(無ければ null)。 */
  emailOf(userId: string): Promise<string | null>;
  /** メールを送らずに、その人のマジックリンクを作り、verifyOtp に渡す token_hash と type を返す。 */
  magicLink(email: string): Promise<MagicLinkToken>;
}

export interface HandoffDeps {
  /** ランダムなコード(base64url)。 */
  randomCode(): string;
  /** SHA-256 の16進。 */
  sha256Hex(text: string): Promise<string>;
}

export type HandoffResult =
  | { status: 200; body: { code: string; expiresAt: string } | { tokenHash: string; type: VerificationType } }
  | { status: 400 | 401 | 410 | 429 | 500; body: { error: string } };

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

/** 開く側: コードを作る。token は Authorization: Bearer の値(無ければ null)。 */
export async function runCreateHandoff(
  store: SessionHandoffStore,
  deps: HandoffDeps,
  token: string | null,
  now: Date,
): Promise<HandoffResult> {
  let step = "auth";
  try {
    const userId = token ? await store.userIdFromToken(token) : null;
    if (!userId) return { status: 401, body: { error: "unauthorized" } };

    step = "limit";
    const recent = await store.countCreatedSince(userId, new Date(now.getTime() - CREATE_WINDOW_MS).toISOString());
    if (recent >= CREATE_LIMIT) return { status: 429, body: { error: "rate_limited" } };

    step = "cleanup";
    try {
      await store.deleteExpiredBefore(new Date(now.getTime() - STALE_AFTER_MS).toISOString());
    } catch (error) {
      // 古い行が残るだけなので、コードは作る。
      console.error("session-handoff: 古いコードの掃除に失敗しました", errorName(error));
    }

    step = "insert";
    const code = deps.randomCode();
    const expiresAt = new Date(now.getTime() + CODE_TTL_MS).toISOString();
    await store.insertCode({ codeHash: await deps.sha256Hex(code), userId, expiresAt });
    return { status: 200, body: { code, expiresAt } };
  } catch (error) {
    console.error(`session-handoff: コードの作成(${step})に失敗しました`, errorName(error));
    return { status: 500, body: { error: "failed" } };
  }
}

/** 開いた先: コードを、自分のセッションを作るための token_hash に交換する。 */
export async function runExchangeHandoff(
  store: SessionHandoffStore,
  deps: HandoffDeps,
  code: unknown,
  now: Date,
): Promise<HandoffResult> {
  if (typeof code !== "string" || !CODE_PATTERN.test(code)) return { status: 400, body: { error: "bad_request" } };
  let step = "consume";
  try {
    const userId = await store.consumeCode(await deps.sha256Hex(code), now.toISOString());
    // 期限切れ・使用済み・存在しない、は区別しない(どれもログイン画面になるだけ)。
    if (!userId) return { status: 410, body: { error: "invalid_or_expired" } };

    step = "user";
    const email = await store.emailOf(userId);
    if (!email) return { status: 410, body: { error: "invalid_or_expired" } };

    step = "link";
    const link = await store.magicLink(email);
    return { status: 200, body: { tokenHash: link.tokenHash, type: link.type } };
  } catch (error) {
    console.error(`session-handoff: コードの交換(${step})に失敗しました`, errorName(error));
    return { status: 500, body: { error: "failed" } };
  }
}

/** generateLink が返す verification_type を、verifyOtp に渡せる値にそろえる(知らない値は使わない)。 */
export function toVerificationType(value: unknown): VerificationType | null {
  return value === "magiclink" || value === "email" ? value : null;
}
