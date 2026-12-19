// client_errors.app を送るアプリ。supabase/schema.sql の client_errors_app_check と同じ一覧にする(#356。clientErrors.test.ts が一致を検査する)。
// 新しいアプリで報告を使うときは、ここと schema.sql の両方へ足し、そのアプリの appConfig.ts に CLIENT_ERROR_APP を置いて、
// layout.tsx に ClientErrorReporter を置く(apps/asa/src/lib/newAppChecklist.test.ts が配線を検査する。#485)。
//
// clientErrors.ts(送信の本体)と分けているのは、各アプリの appConfig.ts から読むため。clientErrors.ts はテストでよく
// vi.mock されるので、そこに置くと appConfig.ts を読むテストが、モックに無い関数で落ちる。
export const CLIENT_ERROR_APPS = ["asa", "yoru", "sakuhin", "yume", "gohan", "ie", "kaden", "osake", "eiga", "tabi"] as const;
export type ClientErrorApp = (typeof CLIENT_ERROR_APPS)[number];

const APP_ID_SUFFIX = "-note";

/**
 * アプリの APP_ID(`<アプリ>-note`)から、client_errors.app の値を求める(#485)。
 * 以前は error.tsx などに手で書いていて、いえノートから複製した3アプリが app="ie" のまま報告していた。
 * 一覧(CLIENT_ERROR_APPS)に無いアプリの APP_ID を渡すと、型検査で落ちる。
 */
export function clientErrorAppOf<A extends ClientErrorApp>(appId: `${A}${typeof APP_ID_SUFFIX}`): A {
  return appId.slice(0, -APP_ID_SUFFIX.length) as A;
}
