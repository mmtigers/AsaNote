import { defineConfig, globalIgnores } from "eslint/config";
import { baseConfig, coreBoundaries } from "../../eslint.base.mjs";

// アプリと同じルールで検査する(共通コードだけ緩くならないように)。
const eslintConfig = defineConfig([
  ...baseConfig,
  // 依存の向き(#365): core はアプリに依存しない。platform → family → childRecord の逆向きを禁止する。
  ...coreBoundaries,
  // Next.js のアプリではないため pages/ ディレクトリが無い。この規則は pages/ 前提で、警告が出るだけなので切る。
  { rules: { "@next/next/no-html-link-for-pages": "off" } },
  globalIgnores(["coverage/**"]),
]);

export default eslintConfig;
