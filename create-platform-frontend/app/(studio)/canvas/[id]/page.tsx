import { Suspense } from "react";

import { CanvasEditor } from "@/components/canvas/canvas-editor";

/**
 * 画布编辑器铺满侧边栏右侧、顶栏下方的区域（与 AppShell 的 w-60 侧栏、h-14 顶栏对齐）。
 * 画布 id 只在客户端通过 useParams 读取，服务端不访问 params。
 */
export default function CanvasEditorPage() {
  return (
    <div className="fixed inset-x-0 top-14 bottom-0 z-10 bg-background lg:left-60">
      <Suspense
        fallback={
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
            正在载入画布…
          </div>
        }
      >
        <CanvasEditor />
      </Suspense>
    </div>
  );
}
