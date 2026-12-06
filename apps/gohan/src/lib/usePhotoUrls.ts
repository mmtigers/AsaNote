"use client";

import { useEffect, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { signedPhotoUrls } from "@/lib/db/recipes";

/** 写真・スクショの表示用 URL(非公開のバケットなので、期限つきの URL を作る)。 */
export function usePhotoUrls(paths: readonly string[]): Map<string, string> {
  const key = [...new Set(paths.filter(Boolean))].sort().join("\n");
  const [urls, setUrls] = useState<Map<string, string>>(new Map());

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    signedPhotoUrls(key.split("\n")).then(
      (map) => {
        if (!cancelled) setUrls(map);
      },
      (e: unknown) => {
        console.error(e);
        reportHandledError("photos/gohan-signed-urls", e);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [key]);

  return urls;
}
