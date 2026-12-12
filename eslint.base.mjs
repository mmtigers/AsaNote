// あさノート・よるノート・packages/core が共通で使う ESLint の土台(#156)。
// 各パッケージの eslint.config.mjs が取り込み、それぞれ固有の ignore などを足す。
// `eslint.config.*` という名前にしないのは、ルートで eslint を実行したときに自動で拾われないようにするため。
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export const baseConfig = [...nextVitals, ...nextTs];

// ---- 依存の向きの強制(#365)。層は docs/MONOREPO.md の「共通コードの層」を参照。 ----
// `no-restricted-imports` は、同じファイルに効く設定が複数あると後のものが前のものを置き換える。
// そのため、ファイルの集合ごとにパターンを組み立てて、1つの設定にまとめる。
const APP_NAMES = "asa|yoru|oya|sakuhin|yume|kaden";
const LAYERS = "platform|family|childRecord|map";

const rule = (regex, message) => ({ regex, message });
const restrict = (patterns) => ({ "no-restricted-imports": ["error", { patterns }] });

// アプリ: ほかのアプリ・core の内部パスには触れない。core は層の公開パス(@note/core/<層>/...)だけから取り込む。
const APP_PATTERNS = [
  rule(`^(?:\\.\\./)+(?:${APP_NAMES})(?:/|$)|(?:^|/)apps/`, "ほかのアプリのコードは import しない。共通にしたいものは packages/core へ移す。"),
  rule("^@note/core/src(?:/|$)|(?:^|/)packages/core(?:/|$)", "core は @note/core/<層>/... の公開パスから取り込む(src や相対パスで届かない)。"),
  rule(`^@note/core/(?!(?:${LAYERS})/)`, "core の import は platform・family・childRecord・map のいずれかの層のパスにする。"),
];
// 子どもの記録(childRecord)は、記録を持つあさノート・よるノートのもの。ほかのアプリは取り込まない。
const CHILD_RECORD_PATTERN = rule("^@note/core/childRecord(?:/|$)", "childRecord は子どもの記録を持つアプリ(あさノート・よるノート)用。ほかのアプリは使わない。");

// core: アプリへ依存しない。層は platform → family → childRecord の向きだけに依存する(逆向きは禁止)。
const CORE_PATTERNS = [
  rule("^@/|^@note/core(?:/|$)|(?:^|/)apps/", "core はアプリ(@/・apps/)にも、自分自身の公開パス(@note/core)にも依存しない。同じ core 内は相対パスで参照する。"),
];
const PLATFORM_PATTERNS = [
  rule(`^(?:\\.\\./)+(?:family|childRecord)(?:/|$)|^\\./(?:family|childRecord)(?:/|$)`, "platform は family・childRecord に依存しない(依存の向きは childRecord → family → platform)。"),
];
const FAMILY_PATTERNS = [rule("^(?:\\.\\./)+childRecord(?:/|$)", "family は childRecord に依存しない(依存の向きは childRecord → family → platform)。")];
// map(日本地図など、データと計算だけの層)は、ほかの層に依存しない。
const MAP_PATTERNS = [rule("^(?:\\.\\./)+(?:platform|family|childRecord)(?:/|$)|^\\./(?:platform|family|childRecord)(?:/|$)", "map は platform・family・childRecord に依存しない(データと計算だけの独立した層)。")];
const NO_COMPONENTS = rule("(?:^|/)components(?:/|$)", "データ・ロジック層(db・group)は、UI(components)に依存しない。");

/** apps/* の eslint.config.mjs が足す。`childRecord: false` のアプリは childRecord も禁止する(かでん・ゆめ・おや・さくひん)。 */
export const appBoundaries = ({ childRecord }) => [
  { files: ["**/*.{ts,tsx,mjs}"], rules: restrict(childRecord ? APP_PATTERNS : [...APP_PATTERNS, CHILD_RECORD_PATTERN]) },
];

/** packages/core の eslint.config.mjs が足す。 */
export const coreBoundaries = [
  { files: ["src/**/*.{ts,tsx}"], rules: restrict(CORE_PATTERNS) },
  { files: ["src/platform/**/*.{ts,tsx}"], rules: restrict([...CORE_PATTERNS, ...PLATFORM_PATTERNS]) },
  { files: ["src/family/**/*.{ts,tsx}"], rules: restrict([...CORE_PATTERNS, ...FAMILY_PATTERNS]) },
  { files: ["src/map/**/*.{ts,tsx}"], rules: restrict([...CORE_PATTERNS, ...MAP_PATTERNS]) },
  { files: ["src/family/db/**/*.{ts,tsx}", "src/family/group/**/*.{ts,tsx}"], rules: restrict([...CORE_PATTERNS, ...FAMILY_PATTERNS, NO_COMPONENTS]) },
];
