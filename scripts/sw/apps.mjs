// アプリごとの Service Worker(public/sw.js)の設定。雛形(sw.template.js・push.template.js)に差し込む(#358)。
//
//   cacheName: キャッシュ名。上げると、端末に残った旧キャッシュを activate のときに一掃する。
//              雛形の動きを変えたとき(端末のキャッシュを作り直したいとき)に、そのアプリの分を上げる。
//   header:    sw.js の先頭に出すコメント(1行ずつ。「// 」は付けなくてよい)。
//   push:      未入力日のリマインドなどの Push 通知を受ける(あさノート・よるノート)なら { title, body }(通知の既定の文言)。
//              受けないなら false(push・notificationclick の処理が入らない)。
//
// 新しいアプリを足すときは、ここへ足して `node scripts/sync-sw.mjs` を実行する(docs/MONOREPO.md)。

export const SW_APPS = {
  asa: {
    cacheName: "asa-note-shell-v3",
    header: [
      "v3: 同じオリジンのものを何でもキャッシュ優先で返していたのを、/_next/static/ だけにした(アイコン・manifest の更新が端末に反映されない不具合の修正。#358)。",
      "    v2 までの保存を一掃するため上げた。v2: アプリ内遷移のRSCデータをキャッシュしないようにした際に上げた。",
      "キャッシュ名を上げると旧キャッシュを一掃する。",
    ],
    push: { title: "あさノート", body: "今日の記録がまだのようです" },
  },
  yoru: {
    cacheName: "yoru-note-shell-v2",
    header: ["キャッシュ名を上げると旧キャッシュを一掃する。"],
    push: { title: "よるノート", body: "今夜の記録がまだのようです" },
  },
  oya: {
    cacheName: "oya-note-shell-v1",
    header: [
      "おやノートの Service Worker。よるノートの public/sw.js と同じ方式(アプリの画面の殻だけをキャッシュする)。",
      "記録・写真は Supabase(他オリジン)から取得し、ここではキャッシュしない。プッシュ通知は対象外(要件 §1)。",
      "キャッシュ名を上げると旧キャッシュを一掃する。",
    ],
    push: false,
  },
  sakuhin: {
    cacheName: "sakuhin-note-shell-v1",
    header: [
      "かざるノートの Service Worker。あさノート・よるノート・おやノートと同じ方式(アプリの画面の殻だけをキャッシュする)。",
      "作品の情報・写真は Supabase(他オリジン)から取得し、ここではキャッシュしない。プッシュ通知は MVP の対象外(要件 §1.3)。",
      "キャッシュ名を上げると旧キャッシュを一掃する。",
    ],
    push: false,
  },
  yume: {
    cacheName: "yume-note-shell-v1",
    header: [
      "ゆめノートの Service Worker。あさノート・よるノート・おやノートと同じ方式(アプリの画面の殻だけをキャッシュする)。",
      "項目・写真は Supabase(他オリジン)から取得し、ここではキャッシュしない。プッシュ通知は対象外。",
      "キャッシュ名を上げると旧キャッシュを一掃する。",
    ],
    push: false,
  },
  gohan: {
    cacheName: "gohan-note-shell-v1",
    header: [
      "ごはんノートの Service Worker。あさノート・よるノート・おやノートと同じ方式(アプリの画面の殻だけをキャッシュする)。",
      "レシピ・写真は Supabase(他オリジン)から取得し、ここではキャッシュしない(圏外でのレシピの閲覧は最初の版では作らない)。プッシュ通知は対象外。",
      "キャッシュ名を上げると旧キャッシュを一掃する。",
    ],
    push: false,
  },
  ie: {
    cacheName: "ie-note-shell-v1",
    header: [
      "いえノートの Service Worker。あさノート・よるノート・おやノートと同じ方式(アプリの画面の殻だけをキャッシュする)。",
      "項目・チェック・メモは Supabase(他オリジン)から取得し、ここではキャッシュしない(圏外での閲覧は最初の版では作らない)。プッシュ通知は対象外。",
      "キャッシュ名を上げると旧キャッシュを一掃する。",
    ],
    push: false,
  },
  osake: {
    cacheName: "osake-note-shell-v1",
    header: [
      "お酒ノートの Service Worker。あさノート・よるノート・おやノートと同じ方式(アプリの画面の殻だけをキャッシュする)。",
      "お酒・記録・写真は Supabase(他オリジン)から取得し、ここではキャッシュしない(圏外での閲覧は最初の版では作らない)。プッシュ通知は対象外。",
      "キャッシュ名を上げると旧キャッシュを一掃する。",
    ],
    push: false,
  },
  eiga: {
    cacheName: "eiga-note-shell-v1",
    header: [
      "えいがノートの Service Worker。あさノート・よるノート・おやノートと同じ方式(アプリの画面の殻だけをキャッシュする)。",
      "映画・観た記録・ランキングは Supabase(他オリジン)から取得し、ここではキャッシュしない(圏外での閲覧は最初の版では作らない)。プッシュ通知は対象外。",
      "キャッシュ名を上げると旧キャッシュを一掃する。",
    ],
    push: false,
  },
  tabi: {
    cacheName: "tabi-note-shell-v1",
    header: [
      "たびノートの Service Worker。あさノート・よるノート・おやノートと同じ方式(アプリの画面の殻だけをキャッシュする)。",
      "場所・記録・写真は Supabase(他オリジン)から取得し、ここではキャッシュしない(圏外での閲覧は最初の版では作らない)。プッシュ通知は対象外。",
      "キャッシュ名を上げると旧キャッシュを一掃する。",
    ],
    push: false,
  },
  kaden: {
    cacheName: "kaden-note-shell-v1",
    header: [
      "かでんノートの Service Worker。あさノート・よるノート・おやノートと同じ方式(アプリの画面の殻だけをキャッシュする)。",
      "データは端末の localStorage にあり、ここではキャッシュしない。プッシュ通知は対象外。",
      "キャッシュ名を上げると旧キャッシュを一掃する。",
    ],
    push: false,
  },
};
