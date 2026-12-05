import { beforeEach, describe, expect, it, vi } from "vitest";

const { unsubscribeMock, eqMock, fromMock, maybeSingleMock } = vi.hoisted(() => {
  const eqMock = vi.fn();
  const maybeSingleMock = vi.fn();
  const deleteMock = vi.fn(() => ({ eq: eqMock }));
  const fromMock = vi.fn(() => ({ delete: deleteMock, select: () => ({ eq: () => ({ maybeSingle: maybeSingleMock }) }) }));
  return { unsubscribeMock: vi.fn(), eqMock, fromMock, maybeSingleMock };
});

vi.mock("@/lib/push", () => ({ unsubscribeCurrentDevice: unsubscribeMock }));
vi.mock("@note/core/platform/supabase/client", () => ({ getSupabaseClient: () => ({ from: fromMock }) }));

import { fetchNotificationSettings, removeThisDevicePushSubscription } from "./notificationSettings";

beforeEach(() => {
  vi.clearAllMocks();
  eqMock.mockResolvedValue({ error: null });
});

describe("removeThisDevicePushSubscription(#131)", () => {
  it("ブラウザの購読を解除し、同じ endpoint のサーバーの行を消す", async () => {
    unsubscribeMock.mockResolvedValue("https://push.example/abc");

    await removeThisDevicePushSubscription();

    expect(fromMock).toHaveBeenCalledWith("push_subscriptions");
    expect(eqMock).toHaveBeenCalledWith("endpoint", "https://push.example/abc");
  });

  it("この端末に購読が無ければ、サーバーには何もしない", async () => {
    unsubscribeMock.mockResolvedValue(null);

    await removeThisDevicePushSubscription();

    expect(fromMock).not.toHaveBeenCalled();
  });

  it("サーバーの行を消せなかったら例外にする(ブラウザ側は解除済み)", async () => {
    unsubscribeMock.mockResolvedValue("https://push.example/abc");
    eqMock.mockResolvedValue({ error: new Error("rls") });

    await expect(removeThisDevicePushSubscription()).rejects.toThrow("rls");
    expect(unsubscribeMock).toHaveBeenCalled();
  });
});

describe("fetchNotificationSettings(連絡メモの通知)", () => {
  it("行が無い人は、連絡メモの通知だけ既定ON(ほかはOFF)", async () => {
    maybeSingleMock.mockResolvedValue({ data: null, error: null });
    expect(await fetchNotificationSettings("u1")).toMatchObject({ enabled: false, notifyPartnerRecord: false, notifyLiaisonMemo: true });
  });

  it("行があれば、その値を使う", async () => {
    maybeSingleMock.mockResolvedValue({
      data: { reminder_time: "21:00:00", enabled: true, notify_partner_record: false, notify_partner_comment: false, notify_liaison_memo: false },
      error: null,
    });
    expect(await fetchNotificationSettings("u1")).toMatchObject({ reminderTime: "21:00", notifyLiaisonMemo: false });
  });
});
