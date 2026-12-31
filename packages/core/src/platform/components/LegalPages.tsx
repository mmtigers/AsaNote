import Link from "next/link";
import type { ReactNode } from "react";
import { LEGAL_OPERATOR, LEGAL_UPDATED_AT, PRIVACY_REVISED_AT, hasContact, type LegalOperator, type LegalProfile } from "../legal";

// プライバシーポリシー・利用規約・お問い合わせの画面(全ノート共通)。
// 各アプリの app/privacy・app/terms・app/contact から、そのノートの LegalProfile を渡して使う。
// ログインしなくても読めるよう、認証やデータの読み込みには触れない(サーバーで描画する)。

function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-5 px-4 pt-8 pb-4 text-sm leading-relaxed">
      <Link
        href="/"
        className="inline-flex min-h-11 w-fit items-center rounded-full border border-[var(--line)] bg-[var(--surface)] px-3.5 text-[13px] font-medium text-[var(--sub)]"
      >
        ← ホームへ
      </Link>
      <h1 className="text-lg font-bold">{title}</h1>
      {children}
    </main>
  );
}

function Section({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-base font-bold">{heading}</h2>
      {children}
    </section>
  );
}

function ContactLine({ op }: { op: LegalOperator }) {
  if (!hasContact(op)) return <Link href="/contact" className="underline underline-offset-2">お問い合わせ</Link>;
  return (
    <>
      {op.email && (
        <a href={`mailto:${op.email}`} className="underline underline-offset-2">
          {op.email}
        </a>
      )}
      {op.email && op.formUrl && " または "}
      {op.formUrl && (
        <a href={op.formUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
          問い合わせフォーム
        </a>
      )}
    </>
  );
}

export function PrivacyPolicyView({ profile, operator = LEGAL_OPERATOR }: { profile: LegalProfile; operator?: LegalOperator }) {
  const { appName } = profile;
  return (
    <LegalPage title="プライバシーポリシー">
      <p>
        {operator.name}(以下「運営者」)は、{appName}(以下「このノート」)で預かる情報を、次のとおり扱います。
      </p>
      <Section heading="1. 預かる情報">
        <ul className="list-disc pl-5">
          <li>ログインに使うメールアドレス</li>
          <li>このノートに記録した内容{profile.photos && "(写真を含みます)"}と、家族で共有するための設定</li>
          {profile.healthInfo && <li>記録には、服薬や体調など、健康に関する情報が含まれます</li>}
          {profile.aiLiaisonMemo && <li>連絡メモを使うときの設定・下書き・送った文面・伏せたい名前</li>}
          {profile.pushNotifications && <li>通知を許可したときの、通知の宛先(ブラウザが発行する宛先と鍵)と、通知の時刻などの設定</li>}
          {profile.usageStats && <li>使い方の統計(どの画面まで進んだか、など。記録の中身は含みません)</li>}
          {profile.errorReports && <li>不具合が起きたときの情報(エラーの内容、ノートの版、ブラウザの種類)</li>}
          <li>お問い合わせのときに書いていただいた内容と、返信用のメールアドレス</li>
        </ul>
      </Section>
      <Section heading="2. 使う目的">
        <ul className="list-disc pl-5">
          <li>記録を保存し、同じ家族グループの人と共有するため</li>
          <li>ログインのためのコードを、メールでお送りするため</li>
          {profile.pushNotifications && <li>リマインドや、家族の記録・コメントのお知らせを、通知でお送りするため</li>}
          {profile.aiLiaisonMemo && <li>連絡メモの下書きを作るため(連絡メモを使うと設定した場合だけ)</li>}
          <li>不具合を直し、このノートを使いやすくするため</li>
          <li>今後のサービスやアプリの開発・向上に役立てるため</li>
          <li>個人がわからない形に集計した統計を作るため</li>
          <li>不正な使い方を防ぎ、それに対応するため</li>
          <li>お問い合わせにお返事するため</li>
        </ul>
        <p>
          預かった情報を、これ以外の目的に使うことはありません。広告には使いません。目的を変えるときは法令にしたがい、法令で必要な場合は、ご本人の同意をいただきます。
        </p>
      </Section>
      <Section heading="3. 統計と、加工した情報の利用">
        <p>
          預かった情報から、個人がわからない形に集計した統計を作り、サービスの開発・向上に使ったり、公表したりすることがあります。
        </p>
        <p>
          サービスの開発・向上のために、ほかの情報と照らし合わせないと個人がわからないように加工した情報(仮名加工情報)を作り、運営者の中だけで使うことがあります。
        </p>
      </Section>
      <Section heading="4. 保存先と、使っている外部のサービス">
        <ul className="list-disc pl-5">
          <li>Supabase(データの保存とログイン。保存先は東京のサーバーです)</li>
          <li>Vercel(このノートの画面を配信するサービス。アクセスの記録が残ります)</li>
          <li>Google Fonts(文字の表示。読み込むときに、お使いのブラウザの情報が Google に送られます)</li>
          {operator.formUrl && <li>Google フォーム(お問い合わせの受け付け。書いていただいた内容は Google に保存されます)</li>}
          {profile.aiLiaisonMemo && (
            <li>
              Anthropic(米国の会社。連絡メモの下書きを作る AI、Claude。連絡メモを使うと設定した場合だけ、お子さまの直近1週間の記録(結果・タグ・メモ欄)と、試したこと・検討事項を送ります。お子さまの名前は「本人」などに置き換え、写真は送りません。送った内容は AI の学習に使われず、同社のサーバーからは通常30日以内に削除されます(同社の利用規約に反する疑いがあると自動で判定された場合は、最長2年保存されることがあります。同社の説明による))
            </li>
          )}
          {profile.pushNotifications && (
            <li>
              ブラウザの Push 通知のサービス(お使いのブラウザにより、Google・Apple・Mozilla など。通知を届けるために、通知の文面が送られます。文面の「〇〇さん」には、記録やコメントをした家族のメールアドレスの @ より前の部分が入ります)
            </li>
          )}
          {profile.placeSearch && (
            <li>Google Maps Platform(場所の検索。検索するときに、入力した地名が Google に送られます。「現在地から探す」を押したときは、現在地(緯度・経度)が送られます。このノートは現在地を保存しません)</li>
          )}
        </ul>
        <p>
          これらのサービスは、運営者の代わりにデータを保管・処理するために使っています。使う目的に必要な範囲で、情報の取り扱いの全部または一部をほかの事業者に任せることがあり、その場合は任せる先を適切に選び、監督します。
        </p>
      </Section>
      <Section heading="5. ブラウザの保存領域">
        <p>ログインの状態や画面の設定、書きかけの内容を保つため、お使いのブラウザの保存領域(ローカルストレージなど)を使います。</p>
      </Section>
      <Section heading="6. ほかの人に渡すこと">
        <p>預かった情報は、次の場合を除き、ほかの人や会社に渡しません。</p>
        <ul className="list-disc pl-5">
          <li>ご本人の同意がある場合</li>
          <li>法令にもとづく場合</li>
          <li>人の生命・身体・財産を守るために必要で、ご本人の同意をいただくのが難しい場合</li>
          <li>国や地方公共団体などの法令で定める事務に協力する必要があり、同意をいただくとその事務に支障が出るおそれがある場合</li>
          <li>4に書いたように、取り扱いを外部の事業者に任せる場合</li>
          <li>合併や事業の譲渡などで、このノートを引き継ぐ相手に渡す場合(引き継いだ相手も、このポリシーの目的の範囲で扱います)</li>
        </ul>
        <p>同じ家族グループの人には、共有を選んだ記録が見えます。</p>
      </Section>
      <Section heading="7. 保存する期間と、削除">
        <p>
          {profile.selfAccountDeletion
            ? "設定画面の「アカウント」から、アカウントと記録を削除できます。"
            : "アカウントと記録の削除は、下の問い合わせ先までお知らせください。"}
          削除した情報も、障害に備えた控え(バックアップ)からは、一定の期間がたってから消えます。不正な使い方への対応や法令のために必要な記録は、必要な期間だけ残すことがあります。
        </p>
      </Section>
      <Section heading="8. 開示などのお求め">
        <p>
          預かっている情報の開示・訂正・利用の停止などのお求めは、
          <ContactLine op={operator} />
          までご連絡ください。ご本人であることを確かめたうえで、法令にしたがって対応します。法令で応じなくてよい場合は、応じられないことがあります。開示のお求めには、法令の範囲で手数料をいただくことがあります。
        </p>
      </Section>
      <Section heading="9. 安全のための取り組み">
        <p>通信は暗号化し、記録は本人と同じ家族グループの人だけが読めるように、データベースで権限を分けています。</p>
      </Section>
      <Section heading="10. このポリシーの変更">
        <p>
          法令やサービスの内容に合わせて、このポリシーを変えることがあります。変えたときはこのページでお知らせし、法令でご本人の同意が必要な場合を除き、このページに載せた時点から変更後の内容が適用されます。
        </p>
      </Section>
      <p className="text-[var(--sub)]">
        運営者: {operator.name}
        <br />
        制定日: {LEGAL_UPDATED_AT}
        {PRIVACY_REVISED_AT && (
          <>
            <br />
            最終改定日: {PRIVACY_REVISED_AT}
          </>
        )}
      </p>
    </LegalPage>
  );
}

export function TermsView({ profile, operator = LEGAL_OPERATOR }: { profile: LegalProfile; operator?: LegalOperator }) {
  const { appName } = profile;
  return (
    <LegalPage title="利用規約">
      <p>
        この規約は、{operator.name}(以下「運営者」)が個人で運営する {appName}(以下「このノート」)の使い方の約束です。使い始めた時点で、この規約に同意したものとします。
      </p>
      <Section heading="1. このノートについて">
        <p>このノートは無料で使えます。家族などの身近な人と記録を残し、共有するためのものです。</p>
      </Section>
      <Section heading="2. してはいけないこと">
        <ul className="list-disc pl-5">
          <li>法令や公序良俗に反すること</li>
          <li>ほかの人のアカウントを使うこと、ほかの人の情報を許可なく記録・共有すること</li>
          <li>このノートや、その裏側のサービスに過大な負担をかけたり、動きを妨げたりすること</li>
        </ul>
      </Section>
      <Section heading="3. 記録の扱い">
        <p>
          記録した内容は、記録した人のものです。運営者は、このノートを動かすためと、プライバシーポリシーに書いた目的のためにだけ扱います。大事な記録は、手元にも控えを残しておくことをおすすめします。
        </p>
      </Section>
      <Section heading="4. 変更・休止・終了">
        <p>
          運営者は、内容を変えたり、休止・終了したりすることがあります。終了するときは、できるだけ前もってこのノートの中でお知らせします。
        </p>
      </Section>
      <Section heading="5. 保証と責任">
        <p>
          運営者は、このノートが止まらないこと、記録が失われないこと、目的に合うことを保証できません。このノートを使ったことで生じた損害について、運営者に故意または重大な過失がある場合を除き、責任を負いません。
        </p>
      </Section>
      <Section heading="6. この規約の変更">
        <p>規約を変えるときは、このページでお知らせします。変えた後に使い続けた場合は、変更後の規約に同意したものとします。</p>
      </Section>
      <Section heading="7. 準拠法">
        <p>この規約は日本の法律にしたがって解釈します。</p>
      </Section>
      <p className="text-[var(--sub)]">
        運営者: {operator.name}
        <br />
        制定日: {LEGAL_UPDATED_AT}
      </p>
    </LegalPage>
  );
}

export function ContactView({ profile, operator = LEGAL_OPERATOR }: { profile: LegalProfile; operator?: LegalOperator }) {
  return (
    <LegalPage title="お問い合わせ">
      <p>
        {profile.appName}についてのご質問、不具合のお知らせ、記録やアカウントの削除のお求めは、こちらへお寄せください。
      </p>
      {hasContact(operator) ? (
        <p className="rounded-2xl bg-[var(--surface-2)] px-4 py-4">
          <ContactLine op={operator} />
        </p>
      ) : (
        <p className="rounded-2xl bg-[var(--surface-2)] px-4 py-4 text-[var(--sub)]">問い合わせ先は準備中です。</p>
      )}
      <p className="text-[var(--sub)]">個人で運営しているため、お返事に数日かかることがあります。運営者: {operator.name}</p>
    </LegalPage>
  );
}
