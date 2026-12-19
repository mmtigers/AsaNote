import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { place, visitOn } from "@/lib/testData";
import type { RecordResult } from "@/lib/TabiProvider";
import { StampResult } from "./StampResult";

afterEach(cleanup);

const p = place({ id: "p1", name: "姫路城", pref: "28", visits: [visitOn("2026-12-01", 1)] });
const base: RecordResult = { placeId: "p1", visitId: "v1", before: [], after: [p], isNewPlace: true, failed: [], unreadable: 0 };

describe("StampResult の写真の失敗(#617)", () => {
  it("送れなかった枚数と読み込めなかった枚数を出し、場所の画面へは案内しない", () => {
    const failed = [{ blob: new Blob(["a"]), position: 0 }, { blob: new Blob(["b"]), position: 2 }];
    render(<StampResult result={{ ...base, failed, unreadable: 1 }} me="me" onBook={() => {}} onClose={() => {}} onRetryPhotos={async () => true} />);
    expect(screen.getByText("写真2枚を送れませんでした(記録は保存しました)。")).toBeTruthy();
    expect(screen.getByText(/写真1枚は、大きすぎるか形式が合わず/)).toBeTruthy();
    expect(screen.queryByText(/場所の画面から/)).toBeNull();
    expect(screen.getByRole("button", { name: /写真をもう一度送る/ })).toBeTruthy();
  });

  it("「写真をもう一度送る」で送り直し、送れたら知らせる", async () => {
    const onRetry = vi.fn(async () => true);
    const { rerender } = render(<StampResult result={{ ...base, failed: [{ blob: new Blob(["a"]), position: 0 }] }} me="me" onBook={() => {}} onClose={() => {}} onRetryPhotos={onRetry} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /写真をもう一度送る/ }));
    });
    expect(onRetry).toHaveBeenCalledTimes(1);
    rerender(<StampResult result={base} me="me" onBook={() => {}} onClose={() => {}} onRetryPhotos={onRetry} />);
    expect(screen.getByText("写真を送りました。")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /写真をもう一度送る/ })).toBeNull();
  });

  it("写真がすべて送れたときは、写真の文もボタンも出さない", () => {
    render(<StampResult result={base} me="me" onBook={() => {}} onClose={() => {}} onRetryPhotos={async () => true} />);
    expect(screen.queryByText(/写真/)).toBeNull();
  });
});
