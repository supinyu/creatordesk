import { Suspense } from "react";

import { CanvasList } from "@/components/canvas/canvas-list";

export default function CanvasListPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[320px] items-center justify-center text-sm text-muted-foreground">
          正在载入画布…
        </div>
      }
    >
      <CanvasList />
    </Suspense>
  );
}
