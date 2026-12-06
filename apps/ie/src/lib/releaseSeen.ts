"use client";

import { createReleaseSeenStore } from "@note/core/platform/releaseSeen";
import { APP_ID } from "@/lib/appConfig";

// 実装は @note/core/platform/releaseSeen。このアプリ用のインスタンスを作って公開する。
export const { markVersionSeen, useLastSeenVersion } = createReleaseSeenStore(APP_ID);
