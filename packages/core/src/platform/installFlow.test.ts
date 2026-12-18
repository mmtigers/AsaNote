import { afterEach, describe, expect, it } from "vitest";
import { clearInstallResultFromUrl, installableApps, isIosDevice, nextInstallUrl, parseInstallParams, parseInstallResult, startInstallUrl } from "./installFlow";

afterEach(() => window.history.replaceState(null, "", "/"));

describe("installableApps", () => {
  it("おやノートは対象外で、URL 未定のものも入らない", () => {
    const ids = installableApps().map((a) => a.id);
    expect(ids).not.toContain("oya");
    expect(ids).toContain("asa");
    expect(installableApps().every((a) => a.url.startsWith("https://"))).toBe(true);
  });
});

describe("startInstallUrl", () => {
  it("一覧の順に並べ替え、最初のノートを install=1 つきで開く", () => {
    const url = new URL(startInstallUrl(["tabi", "yoru", "asa"], "gohan") ?? "");
    expect(url.origin).toBe("https://asa-note.vercel.app");
    expect(url.pathname).toBe("/");
    expect(url.searchParams.get("install")).toBe("1");
    expect(url.searchParams.get("back")).toBe("gohan");
    expect(url.searchParams.get("queue")).toBe("yoru,tabi");
  });

  it("選んだものが対象外・空なら null", () => {
    expect(startInstallUrl([], "asa")).toBeNull();
    expect(startInstallUrl(["oya"], "asa")).toBeNull();
  });
});

describe("parseInstallParams", () => {
  it("install=1 でなければ null", () => {
    expect(parseInstallParams("")).toBeNull();
    expect(parseInstallParams("?queue=yoru&back=asa")).toBeNull();
  });

  it("back が一覧になければ null(おやノート・不明な値)", () => {
    expect(parseInstallParams("?install=1")).toBeNull();
    expect(parseInstallParams("?install=1&back=oya")).toBeNull();
    expect(parseInstallParams("?install=1&back=https://evil.example")).toBeNull();
  });

  it("一覧にない ID・おやノート・重複は捨てる", () => {
    expect(parseInstallParams("?install=1&back=asa&queue=yoru,oya,https://evil.example,yoru,tabi&done=asa&skip=zzz")).toEqual({
      back: "asa",
      queue: ["yoru", "tabi"],
      done: ["asa"],
      skipped: [],
      entry: false,
    });
    expect(parseInstallParams("?install=1&back=asa&entry=1")?.entry).toBe(true);
  });
});

describe("nextInstallUrl", () => {
  const progress = { back: "asa", queue: ["yoru", "tabi"], done: [], skipped: [], entry: false } as const;

  it("入れたら done に足して、次のノートを開く", () => {
    const url = new URL(nextInstallUrl({ ...progress, queue: [...progress.queue], done: [], skipped: [] }, "gohan", "done") ?? "");
    expect(url.origin).toBe("https://yorunote-mm.vercel.app");
    expect(url.searchParams.get("queue")).toBe("tabi");
    expect(url.searchParams.get("done")).toBe("gohan");
    expect(url.searchParams.get("skip")).toBeNull();
    expect(url.searchParams.get("back")).toBe("asa");
  });

  it("飛ばしたら skip に足す", () => {
    const url = new URL(nextInstallUrl({ ...progress, queue: ["tabi"], done: ["yoru"], skipped: [] }, "gohan", "skip") ?? "");
    expect(url.origin).toBe("https://tabi-note-two.vercel.app");
    expect(url.searchParams.get("done")).toBe("yoru");
    expect(url.searchParams.get("skip")).toBe("gohan");
  });

  it("最後は、始めたノートの設定へ結果つきで戻る", () => {
    const url = new URL(nextInstallUrl({ back: "asa", queue: [], done: ["yoru"], skipped: ["eiga"], entry: false }, "tabi", "done") ?? "");
    expect(url.origin + url.pathname).toBe("https://asa-note.vercel.app/settings/apps");
    expect(url.searchParams.get("installDone")).toBe("yoru,tabi");
    expect(url.searchParams.get("installSkip")).toBe("eiga");
  });

  it("入口のページから始めたときは、最後まで entry を引き継ぎ、入口のページへ戻る", () => {
    const start = new URL(startInstallUrl(["yoru", "tabi"], "asa", true) ?? "");
    expect(start.searchParams.get("entry")).toBe("1");
    const next = new URL(nextInstallUrl(parseInstallParams(start.search)!, "yoru", "done") ?? "");
    expect(next.searchParams.get("entry")).toBe("1");
    const end = new URL(nextInstallUrl(parseInstallParams(next.search)!, "tabi", "done") ?? "");
    expect(end.origin + end.pathname).toBe("https://asa-note.vercel.app/install");
    expect(end.searchParams.get("installDone")).toBe("yoru,tabi");
  });

  it("かでんノートへは /settings に戻る", () => {
    const url = new URL(nextInstallUrl({ back: "kaden", queue: [], done: [], skipped: [], entry: false }, "asa", "skip") ?? "");
    expect(url.origin + url.pathname).toBe("https://kaden-note.vercel.app/settings");
  });
});

describe("parseInstallResult / clearInstallResultFromUrl", () => {
  it("結果がなければ null、あれば ID だけ読む", () => {
    expect(parseInstallResult("")).toBeNull();
    expect(parseInstallResult("?installDone=asa,oya,x&installSkip=yoru")).toEqual({ done: ["asa"], skipped: ["yoru"] });
  });

  it("URL から結果だけを消し、ほかの query と # は残す", () => {
    window.history.replaceState(null, "", "/settings/apps?installDone=asa&keep=1#top");
    clearInstallResultFromUrl();
    expect(window.location.pathname + window.location.search + window.location.hash).toBe("/settings/apps?keep=1#top");
  });
});

describe("isIosDevice", () => {
  it("iPhone・iPad(Mac を名乗る iPadOS も)を見分ける", () => {
    expect(isIosDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)")).toBe(true);
    expect(isIosDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5)).toBe(true);
    expect(isIosDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0)).toBe(false);
    expect(isIosDevice("Mozilla/5.0 (Linux; Android 14; Pixel 7) Chrome/120")).toBe(false);
  });
});
