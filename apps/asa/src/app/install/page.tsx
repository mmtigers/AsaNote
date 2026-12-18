import type { Metadata } from "next";
import { InstallEntry } from "@note/core/platform/components/InstallEntry";

export const metadata: Metadata = {
  title: "ノートシリーズ",
  description: "使いたいノートを選んで、スマホのホーム画面にまとめて入れられます。",
};

// ノートシリーズの入口(未ログインでも開ける)。ノートを選んで、ホーム画面にまとめて入れる(表示と流れは core)。
// 別のノートへ進んだあと、終わったらこのページ(/install)へ戻る。URL を変えるときは core の INSTALL_ENTRY_PATH も直す。
export default function InstallPage() {
  return <InstallEntry current="asa" />;
}
