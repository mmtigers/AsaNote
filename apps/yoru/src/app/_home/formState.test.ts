import { describe, expect, it } from "vitest";
import { MEMO_MAX_LENGTH } from "@/constants/choices";
import type { LocalRecord } from "@/lib/db/localDb";
import { carryOverFromPrevious, emptyForm, formFromRecord, formToInput } from "./formState";

describe("formState", () => {
  it("新しいフォームは日付と子どもだけを持ち、idは毎回違う", () => {
    const a = emptyForm("2026-10-05", "c1");
    const b = emptyForm("2026-10-05", "c1");
    expect(a).toMatchObject({ recordDate: "2026-10-05", childId: "c1", outcome: null, memo: "" });
    expect(a.id).not.toBe(b.id);
  });

  it("保存済みの記録からフォームに戻して、入力に変換しても内容が変わらない", () => {
    const record: LocalRecord = {
      ...formToInput({ ...emptyForm("2026-10-05", null), outcome: "rough", memo: "m", free: ["TV"], times: { bed: "mid" } }, "u1"),
      createdAt: "x",
      updatedAt: "x",
      syncStatus: "synced",
    };
    const form = formFromRecord(record);
    expect(form.times).toEqual({ bed: "mid" });
    expect(formToInput(form, "u1")).toEqual({ ...record, createdAt: undefined, updatedAt: undefined, syncStatus: undefined });
  });

  it("「ほか」で選んだ時刻はそのまま読み込み、廃止した節目は読み込まない", () => {
    const record = {
      ...formToInput({ ...emptyForm("2026-10-05", null), outcome: "calm" }, "u1"),
      times: { bed: "20:45", dinner: "18:00", hwEnd: "17:00", prep: "20:00" },
      createdAt: "x",
      updatedAt: "x",
      syncStatus: "synced",
    } as unknown as LocalRecord;
    expect(formFromRecord(record).times).toEqual({ bed: "20:45", dinner: "18:00" });
  });

  it("穏やかな日は、荒れの項目を空にして保存する(#561)", () => {
    const rough = {
      ...emptyForm("2026-10-05", null),
      trigger: ["宿題"],
      behavior: ["号泣"],
      response: ["放置"],
      responseEffect: "good" as const,
    };
    const calm = formToInput({ ...rough, outcome: "calm" }, null);
    expect(calm).toMatchObject({ trigger: [], behavior: [], response: [], responseEffect: null });
    // 「少し荒れた」「大荒れ」に戻せば、フォームに残っている荒れの項目がそのまま保存される。
    for (const outcome of ["rough", "storm"] as const) {
      expect(formToInput({ ...rough, outcome }, null)).toMatchObject({
        trigger: ["宿題"],
        behavior: ["号泣"],
        response: ["放置"],
        responseEffect: "good",
      });
    }
  });

  it("メモは上限で切り詰める", () => {
    const form = { ...emptyForm("2026-10-05", null), memo: "あ".repeat(MEMO_MAX_LENGTH + 10) };
    expect(formToInput(form, null).memo).toHaveLength(MEMO_MAX_LENGTH);
  });
});

describe("carryOverFromPrevious(前日と同じにする。#566)", () => {
  const previous: LocalRecord = {
    ...formToInput(
      { ...emptyForm("2026-10-04", null), outcome: "calm", times: { arrive: "early", hwStart: "mid", dinner: "18:00", bath: "late", bed: "mid" }, free: ["TV"] },
      "u1"
    ),
    createdAt: "x",
    updatedAt: "x",
    syncStatus: "synced",
  };

  it("何も入れていなければ、前日の節目と自由時間がすべて入る", () => {
    expect(carryOverFromPrevious(emptyForm("2026-10-05", null), previous)).toEqual({
      times: { arrive: "early", hwStart: "mid", dinner: "18:00", bath: "late", bed: "mid" },
      free: ["TV"],
    });
  });

  it("入れた節目は残し、ほかの節目と自由時間に前日の値を入れる", () => {
    const form = { ...emptyForm("2026-10-05", null), times: { arrive: "late" } };
    expect(carryOverFromPrevious(form, previous)).toEqual({
      times: { arrive: "late", hwStart: "mid", dinner: "18:00", bath: "late", bed: "mid" },
      free: ["TV"],
    });
  });

  it("自由時間を入れていれば自由時間は変えない", () => {
    const form = { ...emptyForm("2026-10-05", null), free: ["読書"] };
    expect(carryOverFromPrevious(form, previous)?.free).toBeUndefined();
  });

  it("すべて入力済みなら null(何も変えない)", () => {
    const form = {
      ...emptyForm("2026-10-05", null),
      times: { arrive: "mid", hwStart: "late", dinner: "17:30", bath: "early", bed: "late" },
      free: ["読書"],
    };
    expect(carryOverFromPrevious(form, previous)).toBeNull();
  });
});
