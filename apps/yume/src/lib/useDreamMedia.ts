"use client";

import { useCallback, useEffect, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import { useAuth } from "@/lib/auth/AuthProvider";
import { getDreamMedia, getPhotoUrls, type DreamMedia } from "@/lib/db/media";
import { loadCached, loadCachedThumbUrls } from "@/lib/offlineCache";
import { assertOnline, useOffline } from "@/lib/offlineState";

export interface LoadedMedia extends DreamMedia {
  /** 写真のパス → 署名付き URL。URL を取れなかった写真は入らない(枠だけ出す)。 */
  urls: Map<string, string>;
}

/**
 * そのゆめの写真・リンクと、写真の表示用 URL。読み込み中は media が null。
 * 写真の URL を取れなくても、写真の行とリンクは出す。itemId が空なら読まない。
 * reload で読み直す(読み直している間も、前の内容を出したままにする)。
 * 読めなかったときは、端末の控えを出す(写真はサムネイル。SPEC §9.3)。
 */
export function useDreamMedia(itemId: string) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  // 通信が戻って控えの表示が終わったら、読み直す(下の effect の依存に入れる)。
  const offline = useOffline();
  const [state, setState] = useState<{ itemId: string; media: LoadedMedia | null; error: string | null }>({
    itemId: "",
    media: null,
    error: null,
  });
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (!itemId) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        assertOnline();
        return getDreamMedia(itemId);
      })
      .then(async (media) => {
        let urls = new Map<string, string>();
        try {
          urls = await getPhotoUrls(media.photos.map((p) => p.path));
        } catch (e) {
          console.error(e);
          reportHandledError("list/yume-photo-urls", e);
        }
        if (active) setState({ itemId, media: { ...media, urls }, error: null });
      })
      .catch(async (e: unknown) => {
        console.error(e);
        reportHandledError("list/yume-media", e);
        const extras = userId ? await loadCached("extras", userId).catch(() => null) : null;
        if (extras) {
          const photos = extras.photos.filter((p) => p.itemId === itemId);
          const urls = await loadCachedThumbUrls(photos.map((p) => p.path)).catch(() => new Map<string, string>());
          const links = extras.links.filter((l) => l.itemId === itemId).map((l, i) => ({ id: `${itemId}:${i}`, url: l.url, title: l.title }));
          if (active) setState({ itemId, media: { photos, links, urls }, error: null });
          return;
        }
        if (active) {
          setState({
            itemId,
            media: { photos: [], links: [], urls: new Map() },
            error: describeErrorForUser(e, "写真とリンクの読み込みに失敗しました"),
          });
        }
      });
    return () => {
      active = false;
    };
  }, [itemId, version, userId, offline]);

  const current = state.itemId === itemId;
  return { media: current ? state.media : null, error: current ? state.error : null, reload };
}
