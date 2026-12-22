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
          {profile.usageStats && <li>使い方の統計(どの画面まで進んだか、など。記録の中身は含みません)</li>}
          {profile.errorReports && <li>不具合が起きたときの情報(エラーの内容、ノートの版、ブラウザの種類)</li>}
          <li>お問い合わせのときに書いていただいた内容と、返信用のメールアドレス</li>
        </ul>
      </Section>
      <Section heading="2. 使う目的">
        <ul className="list-disc pl-5">
          <li>記録を保存し、同じ家族グループの人と共有するため</li>
          <li>ログインのためのコードを、メールでお送りするため</li>
          <li>不具合を直し、このノートを使いやすくするため</li>
          <li>今後のサービスやアプリの開発・向上に役立てるため</li>
          <li>お問い合わせにお返事するため</li>
        </ul>
        <p>これ以外の目的には使いません。広告には使いません。</p>
      </Section>
      <Section heading="3. 保存先と、使っている外部のサービス">
        <ul className="list-disc pl-5">
          <li>Supabase(データの保存とログイン。保存先は東京のサーバーです)</li>
          <li>Vercel(このノートの画面を配信するサービス。アクセスの記録が残ります)</li>
          <li>Google Fonts(文字の表示。読み込むときに、お使いのブラウザの情報が Google に送られます)</li>
          {operator.formUrl && <li>Google フォーム(お問い合わせの受け付け。書いていただいた内容は Google に保存されます)</li>}
          {profile.placeSearch && (
            <li>Google Maps Platform(場所の検索。検索するときに、入力した地名が Google に送られます)</li>
          )}
        </ul>
        <p>これらのサービスは、運営者の代わりにデータを保管・処理するために使っています。</p>
      </Section>
      <Section heading="4. ほかの人に渡すこと">
        <p>
          ご本人の同意がある場合と、法令にもとづく場合を除き、預かった情報をほかの人や会社に渡しません。同じ家族グループの人には、共有を選んだ記録が見えます。
        </p>
      </Section>
      <Section heading="5. 削除と、開示などのお求め">
        <p>
          {profile.selfAccountDeletion
            ? "設定画面の「アカウント」から、アカウントと記録を削除できます。"
            : "アカウントと記録の削除は、下の問い合わせ先までお知らせください。"}
          預かっている情報の開示・訂正・利用の停止などのお求めは、
          <ContactLine op={operator} />
          までご連絡ください。ご本人であることを確かめたうえで、対応します。
        </p>
      </Section>
      <Section heading="6. 安全のための取り組み">
        <p>通信は暗号化し、記録は本人と同じ家族グループの人だけが読めるように、データベースで権限を分けています。</p>
      </Section>
      <Section heading="7. このポリシーの変更">
        <p>内容を変えるときは、このページでお知らせします。</p>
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
