import { clientErrorAppOf } from "@note/core/platform/clientErrorApps";

// このアプリを識別する ID。@note/core の共通コードへ渡し、localStorage のキーやイベント名の
// 接頭辞(`${APP_ID}:...`)を組み立てるのに使う。
// **公開後は値を変えないこと**: ユーザー端末に保存済みの値(家電の記録・最後に見たリリース等)が読めなくなる。
export const APP_ID = "kaden-note";

// 画面に出る、このアプリの名前。
export const APP_NAME = "かでんノート";

// エラーの報告(client_errors.app)に使う、このアプリの名前。APP_ID から求める(手で書くと、複製したアプリで取り違える。#485)。
export const CLIENT_ERROR_APP = clientErrorAppOf(APP_ID);
