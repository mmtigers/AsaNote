"use client";

import { AppHeader } from "@/components/AppHeader";
import { ComingSoon } from "@/components/ComingSoon";

// ゆめを足す画面(下のタブの「足す」)。入力の画面は、これから作る(docs/SPEC.md §13 の 6)。
export default function AddPage() {
  return (
    <>
      <AppHeader>
        <p className="text-sm font-bold">ゆめを足す</p>
      </AppHeader>
      <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-4">
        <ComingSoon signedOutMessage="ゆめを足すには、ログインしてください。" />
      </main>
    </>
  );
}
