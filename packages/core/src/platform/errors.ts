// ブラウザのfetch自体が失敗した場合(オフライン・DNS解決失敗・CORS等)に投げられる
// エラーメッセージ。ブラウザ実装ごとに文言が異なるため代表的なものを列挙して判定する。
const NETWORK_ERROR_MESSAGES = [
  "failed to fetch", // Chrome/Edge
  "networkerror when attempting to fetch resource", // Firefox
  "load failed", // Safari
];

export function describeErrorDetail(error: unknown): string | null {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return null;
}

export function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  const message = describeErrorDetail(error)?.toLowerCase();
  if (!message) return false;
  return NETWORK_ERROR_MESSAGES.some((needle) => message.includes(needle));
}

export const NETWORK_ERROR_MESSAGE_JA =
  "通信エラーが発生しました。ネットワーク接続をご確認のうえ、もう一度お試しください。";

// 画面に出すエラー文(#523)。例外の原文(多くは英語の技術的な文)は画面に出さず、何が起きたかと次に何をすればよいかを日本語で出す。
// 原文は呼び出し元が reportHandledError でエラー報告に送る(画面から外しても、原因の調査に困らないように)。

export type ErrorKind = "network" | "auth-expired" | "forbidden" | "rate-limited" | "unknown";

const ERROR_HINTS_JA: Record<Exclude<ErrorKind, "network" | "auth-expired">, string> = {
  forbidden: "変更する権限がありませんでした。家族のグループから外れていないか確かめてください。",
  "rate-limited": "しばらく時間をおいてから、もう一度お試しください。",
  unknown: "時間をおいて、もう一度お試しください。",
};

export const AUTH_EXPIRED_MESSAGE_JA = "ログインの期限が切れました。もう一度ログインしてください。";

function field(error: unknown, key: string): unknown {
  return error && typeof error === "object" && key in error ? (error as Record<string, unknown>)[key] : undefined;
}

/** 例外の種類を、コード・状態・文から見分ける(Supabase の Auth・PostgREST・Storage の形を想定)。 */
export function classifyError(error: unknown): ErrorKind {
  if (isNetworkError(error)) return "network";
  const status = Number(field(error, "status") ?? field(error, "statusCode"));
  const code = String(field(error, "code") ?? "").toLowerCase();
  const name = String(field(error, "name") ?? "");
  const message = (describeErrorDetail(error) ?? "").toLowerCase();
  if (
    status === 429 ||
    code.includes("rate_limit") ||
    message.includes("rate limit") ||
    message.includes("too many requests") ||
    message.includes("you can only request this after")
  ) {
    return "rate-limited";
  }
  if (
    status === 401 ||
    code === "pgrst301" ||
    code === "pgrst303" ||
    code === "session_not_found" ||
    code === "refresh_token_not_found" ||
    name === "AuthSessionMissingError" ||
    message.includes("jwt expired") ||
    message.includes("auth session missing") ||
    message.includes("invalid refresh token") ||
    message.includes("refresh token not found")
  ) {
    return "auth-expired";
  }
  if (status === 403 || code === "42501" || message.includes("row-level security") || message.includes("permission denied")) {
    return "forbidden";
  }
  return "unknown";
}

// 日本語の文を含む例外は、アプリ(や DB の関数)が利用者向けに書いた文(例:「呼び名は20文字以内で入力してください」)なので、そのまま添える。
// 英語の原文・例外名・環境変数名などは添えない。
const JAPANESE = /[\u3040-\u30ff\u3400-\u9fff]/;

/** 利用者向けに書かれた例外の文(日本語)なら返す。技術的な原文なら null。 */
export function userFacingDetail(error: unknown): string | null {
  const detail = describeErrorDetail(error)?.trim();
  return detail && JAPANESE.test(detail) ? detail : null;
}

/**
 * 画面に出すエラー文。`fallback` は「保存に失敗しました」のような、何が失敗したかの文。
 * 種類に応じて次の行動を添え、例外の英語の原文は含めない。
 */
export function describeErrorForUser(error: unknown, fallback: string): string {
  const kind = classifyError(error);
  if (kind === "network") return NETWORK_ERROR_MESSAGE_JA;
  if (kind === "auth-expired") return AUTH_EXPIRED_MESSAGE_JA;
  const detail = userFacingDetail(error);
  if (detail && kind === "unknown") return `${fallback}(${detail})`;
  return `${fallback.replace(/[。.]$/, "")}。${ERROR_HINTS_JA[kind]}`;
}

/**
 * 例外の文が、そのまま画面に出す前提で書いた日本語の文(退会・写真の読み込み・連絡メモの作成などで投げる文)ならそれだけを、
 * そうでなければ describeErrorForUser の文を返す。
 */
export function userMessageOf(error: unknown, fallback: string): string {
  return userFacingDetail(error) ?? describeErrorForUser(error, fallback);
}
