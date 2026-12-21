"use client";

// Lo mismo que /portafolio → «Iniciativas» (components/portafolio/ResumenIniciativas.tsx). Se va con el grupo «Portafolios».

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import ResumenIniciativas from "@/components/portafolio/ResumenIniciativas";
import { Loader } from "@/components/ui";

export default function IniciativasPage() {
  return (
    <Suspense fallback={<Loader />}>
      <Inner />
    </Suspense>
  );
}

function Inner() {
  const pm = useSearchParams().get("pm") ?? undefined;
  return <ResumenIniciativas key={pm ?? ""} pmInicial={pm} />;
}
