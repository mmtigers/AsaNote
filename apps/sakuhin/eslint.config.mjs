import { defineConfig, globalIgnores } from "eslint/config";
import { appBoundaries, baseConfig } from "../../eslint.base.mjs";

const eslintConfig = defineConfig([
  ...baseConfig,
  // 依存の向き(#365): ほかのアプリ・core の内部に触れない。childRecord も使わない。
  ...appBoundaries({ childRecord: false }),
  // coverage/ は npm run test:coverage の生成物(gitignore 済み)。
  globalIgnores([".next/**", "out/**", "build/**", "coverage/**", "next-env.d.ts"]),
]);

export default eslintConfig;
