// v3: 同じオリジンのものを何でもキャッシュ優先で返していたのを、/_next/static/ だけにした(アイコン・manifest の更新が端末に反映されない不具合の修正。#358)。
//     v2 までの保存を一掃するため上げた。v2: アプリ内遷移のRSCデータをキャッシュしないようにした際に上げた。
// キャッシュ名を上げると旧キャッシュを一掃する。
const CACHE_NAME = "asa-note-shell-v3";
const APP_SHELL = [
  "/",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
  );
  self.clients.claim();
});

// 通信できないときに返す画面。開いたことのある画面はそのまま、なければ、同じパスで別のクエリ(例: /item?id=…)
// で開いたことのある画面(同じ Next のページなので、中身はクライアント側でクエリを見て描く)、
// それもなければ「/」。開いたことのない詳細も、同じパスの殻があれば開ける(#425)。
// Vary は無視する(Next のレスポンスは RSC 用のヘッダーで Vary が付くが、ナビゲーションには付かない)。
function offlineShell(request) {
  return caches
    .match(request)
    .then((cached) => cached || caches.match(request, { ignoreSearch: true, ignoreVary: true }))
    .then((cached) => cached || caches.match("/"));
}

// ナビゲーションはネットワーク優先、失敗時はキャッシュ済みシェルへフォールバック(通信断対策)。
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => offlineShell(request))
    );
    return;
  }

  // Supabase等の他オリジンへのAPIリクエストはキャッシュ対象外(常にネットワークへ)。
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // アプリ内リンク遷移でNext.jsが取得するRSCデータ(URLに`?_rsc=`が付き、`RSC`ヘッダを持つ)は
  // キャッシュしない。キャッシュ優先で返すと更新後も古いデータが残り続け、保存先も際限なく
  // 増えるため。取得に失敗したときはNext.jsがページ全体の遷移(上のnavigate分岐)に切り替える。
  if (url.searchParams.has("_rsc") || request.headers.has("RSC")) return;

  // /_next/static/ はファイル名にハッシュが入っていて中身が変わらないので、キャッシュ優先で速く返す。
  // それ以外(アイコン・manifest など、URLが同じまま中身が変わりうるもの)は、キャッシュ優先だと
  // 更新後も古いまま残る(アイコンを差し替えても反映されない)ため、ネットワーク優先にして
  // 通信できないときだけキャッシュを返す。
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        });
      })
    );
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});

// 初回訪問で、Service Worker が有効になる前にページが読み込んだ JS/CSS を、ページからの依頼でキャッシュする(#133)。
// そうしないと、HTTP キャッシュが消えた端末で、初回の直後にオフラインで開いたときに画面が崩れる。
// 依頼されたパスのうち、同じオリジンの /_next/static/ のものだけを、未キャッシュの分だけ取得する。
self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "CACHE_STATIC_URLS" || !Array.isArray(data.paths)) return;
  const paths = data.paths
    .filter((path) => typeof path === "string" && path.startsWith("/_next/static/"))
    .slice(0, 200);
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        paths.map((path) =>
          cache.match(path).then((cached) => {
            if (cached) return;
            return fetch(path)
              .then((response) => {
                if (response.ok) return cache.put(path, response);
              })
              .catch(() => {});
          })
        )
      )
    )
  );
});

// 一度も開いたことのない画面(クエリで中身を変える詳細など)を、圏外でも開けるように、ページからの依頼で
// 画面の殻(HTML)をキャッシュする(#425)。依頼されたパスのうち、同じオリジンの「/」から始まるものだけを取得する。
// 取得に失敗したら飛ばす(次の起動でまた依頼される)。
self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "CACHE_PAGE_URLS" || !Array.isArray(data.paths)) return;
  const paths = data.paths
    .filter((path) => typeof path === "string" && path.startsWith("/") && !path.startsWith("//"))
    .slice(0, 20);
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        paths.map((path) =>
          fetch(path)
            .then((response) => {
              if (response.ok) return cache.put(path, response);
            })
            .catch(() => {})
        )
      )
    )
  );
});

// 未入力日のリマインドPush通知。送信側(supabase/functions/send-reminders)は
// { title, body, url, tag? } のJSONを送る。ペイロードが読めない場合は最低限の表示にフォールバックする。
self.addEventListener("push", (event) => {
  let payload = { title: "あさノート", body: "今日の記録がまだのようです", url: "/" };
  if (event.data) {
    try {
      payload = { ...payload, ...event.data.json() };
    } catch {
      // JSONでなければ既定文言のまま表示する。
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/icon-192.png",
      // badge は Android のステータスバー用。透明度だけで単色に描かれるので、全面塗りのアイコンではなく専用の白いシルエットを使う。
      badge: "/icons/badge-96.png",
      data: { url: payload.url },
      // tag が付いた通知(連絡メモなど)は、同じ tag の前の通知を置き換える。
      ...(payload.tag ? { tag: payload.tag } : {}),
    })
  );
});

// 通知タップでアプリを開く/前面に出す。既に開いているタブがあればそこへフォーカスする。
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data && event.notification.data.url ? event.notification.data.url : "/";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes(self.location.origin) && "focus" in client) {
          client.navigate(url);
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    })
  );
});
