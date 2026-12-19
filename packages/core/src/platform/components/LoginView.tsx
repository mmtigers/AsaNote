"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type FormEvent } from "react";
import { useAuth } from "../auth";
import { reportHandledError } from "../clientErrors";
import { describeErrorForUser } from "../errors";
import { COOLDOWN_SECONDS, type OtpCooldown } from "../otpCooldown";
import { getSupabaseClient } from "../supabase/client";

/**
 * ログイン画面(メールにマジックリンクを送る)。あさノート・よるノート共通。
 * 再送クールダウンの保存先はアプリごとのキーなので、`createOtpCooldown(APP_ID)` のインスタンスを受け取る。
 */
const DEFAULT_NOTE = "ログインしなくてもこの端末での記録・閲覧は可能です。ログインすると家族と記録が同期されます。";

export function LoginView({
  cooldown: otpCooldown,
  note = DEFAULT_NOTE,
  notePlacement = "bottom",
}: {
  cooldown: OtpCooldown;
  /** 補足(ログインが要る理由・同じアカウントで使えるノート)。ログインが必須のアプリは、アプリに合った文言を渡す。 */
  note?: string;
  /**
   * 補足を出す位置。ログインしないと使えないアプリは `top`(見出しの下。送信ボタンより先に理由が分かるように。#530)。
   * ログインしなくても使えるアプリ(あさ・よる)は `bottom`。
   */
  notePlacement?: "top" | "bottom";
}) {
  const { getRemainingCooldown, rememberSentAt } = otpCooldown;
  const { session, loading } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const emailId = useId();

  useEffect(() => {
    const remaining = getRemainingCooldown();
    if (remaining > 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorageの値はSSR時点で読めないため、マウント後に一度だけ反映する
      setCooldown(remaining);
    }
  }, [getRemainingCooldown]);

  useEffect(() => {
    if (!loading && session) {
      router.replace("/");
    }
  }, [loading, session, router]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (cooldown > 0) return;

    setSending(true);
    setErrorMessage(null);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: window.location.origin },
      });
      if (error) throw error;
      rememberSentAt();
      setCooldown(COOLDOWN_SECONDS);
      setSent(true);
    } catch (error) {
      // Supabase の英語の文は画面に出さず、エラー報告に送る(#523)。回数の上限・通信エラーなどは次の行動を添えた日本語にする。
      reportHandledError("auth/login-otp", error);
      setErrorMessage(describeErrorForUser(error, "ログインリンクの送信に失敗しました"));
    } finally {
      setSending(false);
    }
  }

  const noteText = <p className="text-xs leading-relaxed text-[var(--sub)]">{note}</p>;

  const submitLabel = sending
    ? "送信中..."
    : cooldown > 0
      ? `${cooldown}秒後に再送信できます`
      : "ログインリンクを送る";

  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 px-4 pt-12">
      <header>
        <h1 className="text-lg font-bold">ログイン</h1>
        <p className="mt-1 text-sm text-[var(--sub)]">
          メールアドレス宛にログイン用のリンクを送ります。パスワードは不要です。
        </p>
      </header>
      {notePlacement === "top" && noteText}

      {sent ? (
        <div className="flex flex-col gap-3 rounded-xl bg-[var(--surface-2)] p-4 text-sm text-[var(--ink)]">
          <p>
            <span className="font-semibold text-[var(--accent-text)]">{email}</span>{" "}
            にログインリンクを送信しました。メール内のリンクを開いてください。
          </p>
          {/* 届かないときに自分で確かめられるように(#530)。 */}
          <p className="text-xs leading-relaxed text-[var(--sub)]" data-testid="login-not-arrived">
            届かないときは、迷惑メールのフォルダと、メールアドレスの打ち間違いを確かめてください。
            {cooldown > 0 ? `${cooldown}秒後に送り直せます。` : "下のボタンから送り直せます。"}
          </p>
          <button
            type="button"
            onClick={() => setSent(false)}
            disabled={cooldown > 0}
            className="inline-flex min-h-11 items-center self-start text-xs text-[var(--accent-text)] underline underline-offset-2 focus:ring-2 focus:ring-[var(--accent)] disabled:text-[var(--sub)] disabled:no-underline"
          >
            別のメールアドレスで送り直す{cooldown > 0 && `（${cooldown}秒後）`}
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <label htmlFor={emailId} className="text-sm font-bold text-[var(--ink)]">
            メールアドレス
          </label>
          <input
            id={emailId}
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            className="rounded-xl bg-[var(--surface-2)] px-4 py-3 text-base outline-none placeholder:text-[var(--sub)] focus:ring-2 focus:ring-[var(--accent)]"
          />
          {errorMessage && (
            <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
              {errorMessage}
            </p>
          )}
          <button
            type="submit"
            disabled={sending || cooldown > 0}
            className="rounded-full bg-[var(--accent-strong)] py-4 text-base font-semibold text-[var(--accent-ink)] focus:ring-2 focus:ring-[var(--accent-soft)] disabled:opacity-60"
          >
            {submitLabel}
          </button>
        </form>
      )}

      {notePlacement === "bottom" && noteText}
    </main>
  );
}
