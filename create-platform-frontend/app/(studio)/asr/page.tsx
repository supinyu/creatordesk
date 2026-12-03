import { Suspense } from "react";

import { AsrStudio } from "@/components/asr/asr-studio";

export default function AsrPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[320px] flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
          <span className="size-5 animate-spin rounded-full border-2 border-brand-audio border-t-transparent" />
          正在载入语音识别…
        </div>
      }
    >
      <AsrStudio />
    </Suspense>
  );
}
