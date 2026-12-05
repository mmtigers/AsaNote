// @vitest-environment node
//
// ワークスペース(apps/* と packages/core)の package.json で、同じパッケージを違う版で宣言していないかの検査(#367)。
// devDependencies は約15個が7か所で重複しているが、ルートへ寄せず、このテストで「ずれ 0」を保つ(docs/MONOREPO.md「共通の設定」)。
// dependabot の更新は minor/patch を1本にまとめるので、1か所だけ上がって他が取り残されると、ここで落ちる。
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));

type Pkg = { dependencies?: Record<string, string>; devDependencies?: Record<string, string>; peerDependencies?: Record<string, string> };

const workspaces = ["packages/core", ...readdirSync(`${ROOT}apps`).map((a) => `apps/${a}`)].filter((d) =>
  existsSync(`${ROOT}${d}/package.json`),
);
const read = (d: string) => JSON.parse(readFileSync(`${ROOT}${d}/package.json`, "utf8")) as Pkg;

describe("ワークスペースの依存の版(#367)", () => {
  it("同じパッケージ(dependencies / devDependencies)は、どのワークスペースでも同じ版で宣言している", () => {
    const byName = new Map<string, Map<string, string[]>>();
    for (const dir of workspaces) {
      const pkg = read(dir);
      for (const [name, version] of Object.entries({ ...pkg.devDependencies, ...pkg.dependencies })) {
        const versions = byName.get(name) ?? new Map<string, string[]>();
        versions.set(version, [...(versions.get(version) ?? []), dir]);
        byName.set(name, versions);
      }
    }
    const drift = [...byName].filter(([, v]) => v.size > 1).map(([name, v]) => `${name}: ${JSON.stringify(Object.fromEntries(v))}`);
    expect(drift).toEqual([]);
  });

  it("packages/core は、peerDependencies に挙げた react・next を devDependencies にも持つ(ホイストに頼らない)", () => {
    const core = read("packages/core");
    for (const name of Object.keys(core.peerDependencies ?? {})) {
      expect(core.devDependencies?.[name], name).toBeDefined();
    }
  });
});
