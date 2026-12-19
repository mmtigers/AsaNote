"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { Loading } from "@/components/parts";

// 前のバージョンの「/record」への道。記録するは、ホーム「/」になりました。?emp=&kind= はそのまま引き継ぐ。
export default function RecordRedirect() {
  return (
    <Suspense fallback={<Loading />}>
      <Go />
    </Suspense>
  );
}

function Go() {
  const router = useRouter();
  const params = useSearchParams();
  const qs = params.toString();
  useEffect(() => {
    router.replace(qs ? `/?${qs}` : "/");
  }, [router, qs]);
  return <Loading />;
}
