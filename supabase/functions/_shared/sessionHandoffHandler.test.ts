// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CODE_TTL_MS,
  CREATE_LIMIT,
  runCreateHandoff,
  runExchangeHandoff,
  STALE_AFTER_MS,
  toVerificationType,
  type HandoffDeps,
  type SessionHandoffStore,
} from "./sessionHandoffHandler";

const NOW = new Date("2026-12-19T12:00:00.000Z");
const CODE = "c".repeat(43);

interface Row {
  codeHash: string;
  userId: string;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
}

function makeStore(overrides: Partial<SessionHandoffStore> = {}) {
  const rows: Row[] = [];
  const store: SessionHandoffStore = {
    userIdFromToken: vi.fn(async (token: string) => (token === "good-token" ? "user-1" : null)),
    countCreatedSince: vi.fn(async (userId: string, since: string) =>
      rows.filter((r) => r.userId === userId && r.createdAt >= since).length,
    ),
    insertCode: vi.fn(async (row) => {
      rows.push({ ...row, usedAt: null, createdAt: NOW.toISOString() });
    }),
    deleteExpiredBefore: vi.fn(async () => {}),
    consumeCode: vi.fn(async (codeHash: string, now: string) => {
      const row = rows.find((r) => r.codeHash === codeHash && r.usedAt === null && r.expiresAt > now);
      if (!row) return null;
      row.usedAt = now;
      return row.userId;
    }),
    emailOf: vi.fn(async () => "taro@example.com"),
    magicLink: vi.fn(async () => ({ tokenHash: "hashed-1", type: "magiclink" as const })),
    ...overrides,
  };
  return { store, rows };
}

const deps: HandoffDeps = {
  randomCode: () => CODE,
  sha256Hex: async (text) => `hash(${text})`,
};

let errorSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  errorSpy.mockRestore();
});

describe("runCreateHandoff(開く側がコードを作る)", () => {
  it("本人を確かめ、ハッシュと期限だけを保存して、コードを返す", async () => {
    const { store, rows } = makeStore();
    const result = await runCreateHandoff(store, deps, "good-token", NOW);
    expect(result).toEqual({
      status: 200,
      body: { code: CODE, expiresAt: new Date(NOW.getTime() + CODE_TTL_MS).toISOString() },
    });
    expect(rows).toEqual([expect.objectContaining({ codeHash: `hash(${CODE})`, userId: "user-1" })]);
    // コードそのものは DB に渡さない。
    expect(JSON.stringify(vi.mocked(store.insertCode).mock.calls)).not.toContain(`"${CODE}"`);
    expect(store.deleteExpiredBefore).toHaveBeenCalledWith(new Date(NOW.getTime() - STALE_AFTER_MS).toISOString());
  });

  it("ログインしていない・token が無効なら 401(作らない)", async () => {
    const { store, rows } = makeStore();
    expect(await runCreateHandoff(store, deps, null, NOW)).toEqual({ status: 401, body: { error: "unauthorized" } });
    expect(await runCreateHandoff(store, deps, "bad-token", NOW)).toEqual({ status: 401, body: { error: "unauthorized" } });
    expect(rows).toHaveLength(0);
  });

  it("短い間に作りすぎたら 429", async () => {
    const { store } = makeStore({ countCreatedSince: vi.fn(async () => CREATE_LIMIT) });
    expect(await runCreateHandoff(store, deps, "good-token", NOW)).toEqual({ status: 429, body: { error: "rate_limited" } });
    expect(store.insertCode).not.toHaveBeenCalled();
  });

  it("古い行の掃除に失敗しても、コードは作る", async () => {
    const { store } = makeStore({ deleteExpiredBefore: vi.fn(async () => Promise.reject(new Error("db"))) });
    const result = await runCreateHandoff(store, deps, "good-token", NOW);
    expect(result.status).toBe(200);
  });

  it("保存に失敗したら 500。ログにコードや ID を出さない", async () => {
    const { store } = makeStore({ insertCode: vi.fn(async () => Promise.reject(new Error(`boom user-1 ${CODE}`))) });
    expect(await runCreateHandoff(store, deps, "good-token", NOW)).toEqual({ status: 500, body: { error: "failed" } });
    const logged = JSON.stringify(errorSpy.mock.calls);
    expect(logged).not.toContain(CODE);
    expect(logged).not.toContain("user-1");
  });
});

describe("runExchangeHandoff(開いた先がコードを交換する)", () => {
  async function created() {
    const made = makeStore();
    await runCreateHandoff(made.store, deps, "good-token", NOW);
    return made;
  }

  it("期限内・未使用なら、使用済みにして token_hash を返す", async () => {
    const { store, rows } = await created();
    const result = await runExchangeHandoff(store, deps, CODE, new Date(NOW.getTime() + 30_000));
    expect(result).toEqual({ status: 200, body: { tokenHash: "hashed-1", type: "magiclink" } });
    expect(rows[0]?.usedAt).not.toBeNull();
    expect(store.magicLink).toHaveBeenCalledWith("taro@example.com");
  });

  it("2回目の交換は 410(1回だけ)", async () => {
    const { store } = await created();
    await runExchangeHandoff(store, deps, CODE, NOW);
    expect(await runExchangeHandoff(store, deps, CODE, NOW)).toEqual({ status: 410, body: { error: "invalid_or_expired" } });
    expect(store.magicLink).toHaveBeenCalledTimes(1);
  });

  it("期限が切れたら 410", async () => {
    const { store } = await created();
    const later = new Date(NOW.getTime() + CODE_TTL_MS + 1);
    expect(await runExchangeHandoff(store, deps, CODE, later)).toEqual({ status: 410, body: { error: "invalid_or_expired" } });
    expect(store.magicLink).not.toHaveBeenCalled();
  });

  it("知らないコードは 410。形がおかしいコードは 400(DB を見ない)", async () => {
    const { store } = await created();
    expect(await runExchangeHandoff(store, deps, "d".repeat(43), NOW)).toEqual({ status: 410, body: { error: "invalid_or_expired" } });
    for (const bad of [undefined, 1, "", "short", "あ".repeat(43), "x".repeat(200)]) {
      expect(await runExchangeHandoff(store, deps, bad, NOW)).toEqual({ status: 400, body: { error: "bad_request" } });
    }
    expect(store.consumeCode).toHaveBeenCalledTimes(1);
  });

  it("メールアドレスが無い人は 410", async () => {
    const { store } = makeStore({ emailOf: vi.fn(async () => null) });
    await runCreateHandoff(store, deps, "good-token", NOW);
    expect(await runExchangeHandoff(store, deps, CODE, NOW)).toEqual({ status: 410, body: { error: "invalid_or_expired" } });
  });

  it("リンクの作成に失敗したら 500。ログにメールアドレスやコードを出さない", async () => {
    const { store } = makeStore({
      magicLink: vi.fn(async () => Promise.reject(new Error(`taro@example.com ${CODE}`))),
    });
    await runCreateHandoff(store, deps, "good-token", NOW);
    expect(await runExchangeHandoff(store, deps, CODE, NOW)).toEqual({ status: 500, body: { error: "failed" } });
    const logged = JSON.stringify(errorSpy.mock.calls);
    expect(logged).not.toContain("taro@example.com");
    expect(logged).not.toContain(CODE);
  });
});

describe("toVerificationType", () => {
  it("verifyOtp に渡せる値だけを通す", () => {
    expect(toVerificationType("magiclink")).toBe("magiclink");
    expect(toVerificationType("email")).toBe("email");
    expect(toVerificationType("recovery")).toBeNull();
    expect(toVerificationType(undefined)).toBeNull();
  });
});
