import { redirect } from "next/navigation";

// データの書き出しの画面は、ほかのノートとそろえて 設定 › データ(/settings/data)へ移した(#538)。
// 古いリンク・ブックマークのために、新しい画面へ移す。
// next.config の redirects ではなく、ページの redirect() で移す。ビルドのときに転送のページとして書き出されるので、
// 静的に書き出しても動き、Service Worker が覚えた画面からでも新しい画面へ移る。
export default function OldExportSettingsPage() {
  redirect("/settings/data");
}
