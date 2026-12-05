import { describe, expect, it } from "vitest";
import { buildAgePeople, displayNames, memberName } from "./agePeople";

describe("buildAgePeople", () => {
  it("誕生日のある子どもと、生まれ年を入れた利用者だけ。子ども → 自分 → 家族のほかの人の順", () => {
    const people = buildAgePeople(
      [
        { id: "c1", name: "山田もも", nickname: "ももちゃん", birth_date: "2020-04-10" },
        { id: "c2", name: "山田そら", nickname: null, birth_date: null },
      ],
      [
        { userId: "u-papa", displayName: "パパ", birthYear: 1980 },
        { userId: "u-mama", displayName: null, birthYear: 1983 },
        { userId: "u-gma", displayName: "ばあば", birthYear: null },
      ],
      "u-mama",
      "2026-04-09",
    );
    expect(people).toEqual([
      { kind: "child", id: "c1", name: "ももちゃん", birthYear: 2020, currentAge: 5 },
      { kind: "user", id: "u-mama", name: "自分", birthYear: 1983, currentAge: 43 },
      { kind: "user", id: "u-papa", name: "パパ", birthYear: 1980, currentAge: 46 },
    ]);
  });
});

describe("呼び名", () => {
  it("呼び名が無ければ、本人は「自分」、ほかの人は「家族」", () => {
    expect(memberName({ userId: "u1", displayName: " ママ " }, "u2")).toBe("ママ");
    expect(memberName({ userId: "u1", displayName: null }, "u1")).toBe("自分");
    expect(memberName({ userId: "u1", displayName: "" }, "u2")).toBe("家族");
  });

  it("呼び名を入れた人だけの対応表", () => {
    const names = displayNames([
      { userId: "u1", displayName: "ママ", birthYear: null },
      { userId: "u2", displayName: null, birthYear: 1980 },
    ]);
    expect([...names]).toEqual([["u1", "ママ"]]);
  });
});
