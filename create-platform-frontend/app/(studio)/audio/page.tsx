import { Suspense } from "react";

import { AudioStudio } from "@/components/audio/audio-studio";

export default function AudioPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[320px] flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
          <span className="size-5 animate-spin rounded-full border-2 border-brand-audio border-t-transparent" />
          正在载入语音合成…
        </div>
      }
    >
      <AudioStudio />
    </Suspense>
  );
}
