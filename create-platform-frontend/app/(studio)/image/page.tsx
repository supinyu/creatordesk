import { Suspense } from "react"

import { ImageStudio } from "@/components/image/image-studio"

export default function ImagePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[320px] flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
          <span className="size-5 animate-spin rounded-full border-2 border-brand-image border-t-transparent" />
          正在载入图片创作…
        </div>
      }
    >
      <ImageStudio />
    </Suspense>
  )
}
