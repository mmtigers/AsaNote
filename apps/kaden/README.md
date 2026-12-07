# かでんノート 〜うちの家電の毎日〜

うちの家電(冷蔵庫・洗濯機・エアコンなど)が今月どれくらい働いてくれたかを眺めて、ときどき記録して、月に一度「ありがとう」を伝える、家族向けのスマホアプリ(PWA)。
表はノートシリーズ、裏は「株式会社〇〇家」(家電の社員証とうらメニューにだけ出る)。

> 状態: 公開中(`https://kaden-note.vercel.app`。Vercel プロジェクト `kaden-note`)。記録は端末の localStorage だけに保存する(ログイン・DB は無い)。家族で共有する段階は、要件 §13 の 6。

- 要件: [docs/SPEC.md](docs/SPEC.md)
- 見た目と動きの元: [docs/mock.html](docs/mock.html)(1ファイルで動くプロトタイプ。ブラウザで開くと操作できる)

## 画面

| パス | 中身 |
|---|---|
| `/` | きょう: きょうの主役・できごと・今月のはたらき |
| `/thanks` | ありがとう: 家電が代わりにやってくれた家事の時間と金額 |
| `/record` | きろくする(`?emp=<id>` でその家電から) |
| `/care` | お手入れ |
| `/settings` | 設定・データの書き出し/読み込み・うらメニュー |

家電の詳しい画面(社員証)・家電をふやす・はじめる・組織図は、どの画面からも開くシート(`src/components/sheets.tsx`)。

## コードの置き場所

- `src/lib/` 画面から切り離したロジック(単体テスト: `logic.test.ts`)
  - `catalog.ts` 家電カタログ・できごと・ひとこと
  - `work.ts` はたらき時間(目安)と札
  - `care.ts` / `thanks.ts` / `company.ts` お手入れ・ありがとう・裏の役職
  - `state.ts` 保存する状態の形・読み込み(旧形式の移し替え)・操作
  - `store.ts` localStorage(キー `kaden-note:state`。**公開後は変えない**)
- `src/components/` キャラクター(`KadenAvatar`)・ヘッダーと下のタブ(`Shell`)・シート

## コマンド(このディレクトリで)

```bash
npm run dev            # 開発サーバー
npm run build          # 本番ビルド
npm run lint
npm run test           # 単体テスト(Vitest)
npm run test:e2e       # E2E(Playwright。先に npm run build が要る)
node scripts/generate-icons.mjs   # design/icon.svg からアイコンの PNG を書き出す(sharp が要る)
```

依存の導入はリポジトリのルートで `npm ci`(package-lock.json はルートに1つ)。

## 更新履歴

`src/data/releases.ts` に新しい順で書く。ユーザーに見える変更を入れるときは追加して、`package.json` /
`package-lock.json` の version も同じ値に上げる(CI の Release notes check が検査する。ほかのアプリと同じ)。
