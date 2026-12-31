// プライバシーポリシー・利用規約・お問い合わせ(全ノート共通)の、運営者の情報と、ノートごとの違い。
// 画面は components/LegalLinks・LegalPages。各アプリは app/privacy・app/terms・app/contact から、
// 自分の LegalProfile を渡して表示する。運営者名・連絡先を変えるときは、ここの1か所だけを直す。

export interface LegalOperator {
  /** 運営者として表示する名前(個人の名前、または屋号)。 */
  name: string;
  /** 問い合わせ先のメールアドレス。フォームだけにするなら null。 */
  email: string | null;
  /** 問い合わせフォーム(Google フォームなど)のURL。無ければ null。 */
  formUrl: string | null;
}

// 運営者名は屋号「めききラボ」、問い合わせは Google フォーム(どちらも 2026-12-22 に運営者が決定)。
export const LEGAL_OPERATOR: LegalOperator = {
  name: "めききラボ",
  email: null,
  formUrl: "https://docs.google.com/forms/d/e/1FAIpQLSdbrOhA-7aJHR5JjX1xW-5-q8VPKFZ7uwEI-xUCODMTUcvbuw/viewform",
};

/** 制定日(表示用)。プライバシーポリシーと利用規約で共通。 */
export const LEGAL_UPDATED_AT = "2026年12月22日";

/** プライバシーポリシーを最後に改定した日(表示用)。内容を変えたら更新する。改定していなければ null。 */
export const PRIVACY_REVISED_AT: string | null = "2026年12月31日";

/**
 * ノートごとに、集める情報・使う外部サービスが違うところ。
 * 新しく情報を預かる・外部のサービスに送るようにしたら、ここに旗を足し、LegalPages の「1.」「2.」「4.」に行を足す(#693)。
 */
export interface LegalProfile {
  /** 画面に出すノートの名前(例: 「かでんノート」)。 */
  appName: string;
  /** 写真を保存できる。 */
  photos: boolean;
  /** 使い方の統計(どの画面まで進んだかなど)を記録する。 */
  usageStats: boolean;
  /** 不具合の報告(エラーの内容・版・ブラウザの種類)を送る。 */
  errorReports: boolean;
  /** 場所の検索に Google Maps Platform を使う(たびノート)。 */
  placeSearch: boolean;
  /** 設定画面から、自分でアカウントを削除できる。 */
  selfAccountDeletion: boolean;
  /** Push 通知を送る(通知の宛先と設定を預かり、文面をブラウザの Push のサービスに送る。あさノート・よるノート)。 */
  pushNotifications: boolean;
  /** 連絡メモの下書きを AI(Anthropic の Claude)で作れる(あさノート・よるノート。#693)。 */
  aiLiaisonMemo: boolean;
  /** 服薬・体調など、健康に関する情報を記録する(おやノート)。 */
  healthInfo: boolean;
}

export function hasContact(op: LegalOperator = LEGAL_OPERATOR): boolean {
  return Boolean(op.email || op.formUrl);
}
