import { clientErrorAppOf } from "@note/core/platform/clientErrorApps";

// このアプリを識別する ID。@note/core の共通コードへ渡し、localStorage のキーやイベント名の
// 接頭辞(`${APP_ID}:...`)を組み立てるのに使う。
// **値を変えないこと**: ユーザー端末に保存済みの値(選択中の子ども・最後に見たリリース等)が読めなくなる。
export const APP_ID = "yoru-note";

// 画面や招待の文面に出る、このアプリの名前。
export const APP_NAME = "よるノート";

// エラーの報告(client_errors.app)に使う、このアプリの名前。APP_ID から求める(手で書くと、複製したアプリで取り違える。#485)。
export const CLIENT_ERROR_APP = clientErrorAppOf(APP_ID);
