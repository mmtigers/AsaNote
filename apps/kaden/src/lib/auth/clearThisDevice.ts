"use client";

// この端末に残る、ログインしていた人のデータを消す(ログアウト・退会で共通)。
// 家はサーバーにあるので、端末に消すものは無い。
// v0.1 の端末の記録(取り込まずに残ったもの。docs/SPEC.md §9.5)は、ログインした人のものとは限らないので消さない。
export async function clearThisDevice(): Promise<void> {}
