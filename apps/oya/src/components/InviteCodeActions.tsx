"use client";

import { useState } from "react";
import { APP_NAME } from "@/lib/appConfig";

/** 共有の本文。コード・期限・手順だけを入れる(呼び名や役割は入れない。#574)。 */
export function inviteShareText(code: string, expiry: string | null): string {
  const until = expiry ? `(${expiry}まで有効)` : "(発行から24時間有効)";
  return `${APP_NAME}の招待コードです: ${code}${until}。${APP_NAME}を開いてログインし、このコードを入力してください。`;
}

function canShare(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.share === "function";
}

/**
 * 招待コードの「コピー」と「共有」(#574)。書き写しの間違いで参加に失敗しないよう、コードをそのまま渡せるようにする。
 * 「共有」は、スマートフォンの共有メニュー(navigator.share)が使える端末でだけ出す。
 * showShare を false にすると「コピー」だけを出す(発行済みの一覧の各行)。
 */
export function InviteCodeActions({ code, expiry, showShare = true }: { code: string; expiry: string | null; showShare?: boolean }) {
  const [message, setMessage] = useState<{ kind: "info" | "error"; text: string } | null>(null);

  async function copy() {
    setMessage(null);
    try {
      if (!navigator.clipboard) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(code);
      setMessage({ kind: "info", text: "コピーしました。LINE やメールに貼り付けて送れます。" });
    } catch {
      setMessage({ kind: "error", text: "コピーできませんでした。コードを書き写して伝えてください。" });
    }
  }

  async function share() {
    setMessage(null);
    try {
      await navigator.share({ title: `${APP_NAME}の招待コード`, text: inviteShareText(code, expiry), url: window.location.origin });
    } catch (error) {
      // 共有メニューを閉じただけ(AbortError)なら、何も出さない。
      if (error instanceof Error && error.name === "AbortError") return;
      setMessage({ kind: "error", text: "共有できませんでした。「コピー」を押して、コードを貼り付けて送ってください。" });
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void copy()}
          aria-label={`招待コード ${code} をコピー`}
          className="min-h-12 flex-1 rounded-full bg-[var(--surface-2)] px-4 py-3 text-base font-bold text-[var(--ink)]"
        >
          コピー
        </button>
        {showShare && canShare() && (
          <button
            type="button"
            onClick={() => void share()}
            className="min-h-12 flex-1 rounded-full bg-[var(--accent-strong)] px-4 py-3 text-base font-bold text-[var(--accent-ink)]"
          >
            共有
          </button>
        )}
      </div>
      {message && (
        <p role={message.kind === "error" ? "alert" : "status"} className={`text-base ${message.kind === "error" ? "text-[var(--danger)]" : ""}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}
