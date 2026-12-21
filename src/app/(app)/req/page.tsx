"use client";

// Lo mismo que /portafolio → «PML» (components/portafolio/DetallePml.tsx). Se va con el grupo «Portafolios».

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import DetallePml from "@/components/portafolio/DetallePml";
import { Loader } from "@/components/ui";

export default function ReqPage() {
  return (
    <Suspense fallback={<Loader />}>
      <Inner />
    </Suspense>
  );
}

function Inner() {
  const pm = useSearchParams().get("pm") ?? undefined;
  return <DetallePml key={pm ?? ""} pmInicial={pm} />;
}
