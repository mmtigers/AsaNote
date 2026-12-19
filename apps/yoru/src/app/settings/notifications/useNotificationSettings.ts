"use client";

import { useEffect, useState } from "react";
import {
  DEFAULT_REMINDER_TIME,
  fetchNotificationSettings,
  savePushSubscription,
  saveNotificationSettings,
} from "@/lib/db/notificationSettings";
import { isPushSupported, requestPushSubscription, restorePushSubscription } from "@/lib/push";
import { runAction, runSilently } from "@note/core/family/group/runAction";
import { reportHandledError } from "@note/core/platform/clientErrors";

// 共有設定画面の「通知」まわりの状態と操作。use*Adminフック群と同じ形に揃え、
// 画面(page.tsx)は表示の組み立てだけを持つ。
export interface NotificationSettingsAdmin {
  supported: boolean;
  loading: boolean;
  saving: boolean;
  reminderTime: string;
  enabled: boolean;
  notifyPartnerRecord: boolean;
  notifyPartnerComment: boolean;
  notifyLiaisonMemo: boolean;
  setReminderTime: (value: string) => Promise<void>;
  setEnabled: (value: boolean) => Promise<void>;
  setNotifyPartnerRecord: (value: boolean) => Promise<void>;
  setNotifyPartnerComment: (value: boolean) => Promise<void>;
  setNotifyLiaisonMemo: (value: boolean) => Promise<void>;
}

// ログアウトで解除された購読を、この端末へ戻す(#174)。許可の確認は出さず、ブラウザの許可が
// すでにgrantedで、この端末に購読が無いときだけ作り直してサーバーへ登録する
// (判定はrestorePushSubscription。すでに購読があれば何もしないので、購読は増えない)。
// ユーザーの操作ではないので、失敗してもエラーは出さずログに残すのみ。
async function restorePushIfNeeded(userId: string) {
  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!vapidPublicKey) return;
  await runSilently(async () => {
    const keys = await restorePushSubscription(vapidPublicKey);
    if (keys) await savePushSubscription(userId, keys);
  });
}

export function useNotificationSettings(
  userId: string | null | undefined,
  onError: (message: string | null) => void
): NotificationSettingsAdmin {
  const supported = isPushSupported();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reminderTime, setReminderTimeState] = useState(DEFAULT_REMINDER_TIME);
  const [enabled, setEnabledState] = useState(false);
  const [notifyPartnerRecord, setNotifyPartnerRecordState] = useState(false);
  const [notifyPartnerComment, setNotifyPartnerCommentState] = useState(false);
  const [notifyLiaisonMemo, setNotifyLiaisonMemoState] = useState(true);

  useEffect(() => {
    if (!userId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 未ログインならロード表示を止めるだけで、フェッチは発生しない
      setLoading(false);
      return;
    }
    let active = true;
    runAction(() => fetchNotificationSettings(userId), "通知設定の取得に失敗しました", (m) => onError(m))
      .then((result) => {
        if (!active) return;
        if (result.ok) {
          setReminderTimeState(result.value.reminderTime);
          setEnabledState(result.value.enabled);
          setNotifyPartnerRecordState(result.value.notifyPartnerRecord);
          setNotifyPartnerCommentState(result.value.notifyPartnerComment);
          setNotifyLiaisonMemoState(result.value.notifyLiaisonMemo);
          // ログインした本人の設定がONなら、ログアウトで解除された購読を戻す(#174)。画面の表示は待たせない。
          if (result.value.enabled || result.value.notifyPartnerRecord || result.value.notifyPartnerComment) {
            void restorePushIfNeeded(userId);
          }
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [userId, onError]);

  // 時刻の変更は即保存する。個人設定1行のupsertなので、連続変更で呼び出しが増えても許容する。
  // 未入力(クリア)は無効な値なので保存しない。
  async function setReminderTime(value: string) {
    setReminderTimeState(value);
    if (!userId || !value) return;
    onError(null);
    setSaving(true);
    await runAction(
      () => saveNotificationSettings(userId, { reminderTime: value, enabled, notifyPartnerRecord, notifyPartnerComment, notifyLiaisonMemo }),
      "通知時刻の保存に失敗しました",
      onError
    );
    setSaving(false);
  }

  // この端末のPush購読を(無ければブラウザの許可を求めて)作成し、サーバーへ登録する。
  async function ensurePushSubscription(): Promise<boolean> {
    if (!userId) return false;
    const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!vapidPublicKey) {
      // 設定の不備(開発者向けの情報)は画面に出さず、エラー報告に送る(#523)。
      reportHandledError("push/config", new Error("NEXT_PUBLIC_VAPID_PUBLIC_KEY が未設定です"));
      onError("いまは通知を使えません。時間をおいてお試しください。");
      return false;
    }
    const subscribeResult = await runAction(
      () => requestPushSubscription(vapidPublicKey),
      "通知の許可を取得できませんでした",
      onError,
      "push/subscribe"
    );
    if (!subscribeResult.ok) return false;
    if (!subscribeResult.value) {
      onError("通知が許可されませんでした。ブラウザの通知設定をご確認ください。");
      return false;
    }
    const keys = subscribeResult.value;
    const saved = await runAction(() => savePushSubscription(userId, keys), "通知購読の保存に失敗しました", onError, "push/save-subscription");
    return saved.ok;
  }

  // ONにする際は、この端末でPush購読が無ければ許可を求めて購読する。
  // OFFにする際は購読は残し、enabledフラグだけ倒す(送信側がこのフラグを見る)。
  async function setEnabled(value: boolean) {
    if (!userId) return;
    onError(null);
    setSaving(true);
    if (value && !(await ensurePushSubscription())) {
      setSaving(false);
      return;
    }
    const saved = await runAction(
      () => saveNotificationSettings(userId, { reminderTime, enabled: value, notifyPartnerRecord, notifyPartnerComment, notifyLiaisonMemo }),
      "通知設定の保存に失敗しました",
      onError
    );
    if (saved.ok) setEnabledState(value);
    setSaving(false);
  }

  // パートナーの記録通知。ONにする際は、リマインドと同じくこの端末のPush購読を用意する。
  async function setNotifyPartnerRecord(value: boolean) {
    if (!userId) return;
    onError(null);
    setSaving(true);
    if (value && !(await ensurePushSubscription())) {
      setSaving(false);
      return;
    }
    const saved = await runAction(
      () => saveNotificationSettings(userId, { reminderTime, enabled, notifyPartnerRecord: value, notifyPartnerComment, notifyLiaisonMemo }),
      "通知設定の保存に失敗しました",
      onError
    );
    if (saved.ok) setNotifyPartnerRecordState(value);
    setSaving(false);
  }

  // パートナーのコメント通知。ONにする際は、他の通知と同じくこの端末のPush購読を用意する。
  async function setNotifyPartnerComment(value: boolean) {
    if (!userId) return;
    onError(null);
    setSaving(true);
    if (value && !(await ensurePushSubscription())) {
      setSaving(false);
      return;
    }
    const saved = await runAction(
      () => saveNotificationSettings(userId, { reminderTime, enabled, notifyPartnerRecord, notifyPartnerComment: value, notifyLiaisonMemo }),
      "通知設定の保存に失敗しました",
      onError
    );
    if (saved.ok) setNotifyPartnerCommentState(value);
    setSaving(false);
  }

  // 連絡メモの下書きの通知(既定ON)。ONにする際は、他の通知と同じくこの端末のPush購読を用意する。
  async function setNotifyLiaisonMemo(value: boolean) {
    if (!userId) return;
    onError(null);
    setSaving(true);
    if (value && !(await ensurePushSubscription())) {
      setSaving(false);
      return;
    }
    const saved = await runAction(
      () => saveNotificationSettings(userId, { reminderTime, enabled, notifyPartnerRecord, notifyPartnerComment, notifyLiaisonMemo: value }),
      "通知設定の保存に失敗しました",
      onError
    );
    if (saved.ok) setNotifyLiaisonMemoState(value);
    setSaving(false);
  }

  return {
    supported,
    loading,
    saving,
    reminderTime,
    enabled,
    notifyPartnerRecord,
    notifyPartnerComment,
    notifyLiaisonMemo,
    setReminderTime,
    setEnabled,
    setNotifyPartnerRecord,
    setNotifyPartnerComment,
    setNotifyLiaisonMemo,
  };
}
