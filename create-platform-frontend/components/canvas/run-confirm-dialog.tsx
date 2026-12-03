"use client";

import { CircleDollarSign } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { RunPlan } from "./graph";
import { NODE_DEFS } from "./registry";

/** 计费确认：列出本次会调用的生成节点，确认后才发起请求。 */
export function RunConfirmDialog({
  plan,
  onCancel,
  onConfirm,
}: {
  plan: RunPlan | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const count = plan?.items.length ?? 0;
  const hasVideo = plan?.items.some((item) => item.kind === "seedance");
  return (
    <Dialog open={Boolean(plan)} onOpenChange={(open) => (!open ? onCancel() : undefined)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CircleDollarSign className="size-4 text-brand-image" />
            确认运行 {count} 个生成节点
          </DialogTitle>
          <DialogDescription>
            以下节点会按顺序调用生成接口并产生费用，提交后无法撤回。
          </DialogDescription>
        </DialogHeader>
        <ol className="grid max-h-72 gap-2 overflow-y-auto">
          {plan?.items.map((item, index) => {
            const def = NODE_DEFS[item.kind];
            const Icon = def.icon;
            return (
              <li key={item.id} className="flex gap-2.5 rounded-lg border p-2.5">
                <span className="mt-0.5 text-xs tabular-nums text-muted-foreground">{index + 1}</span>
                <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                    {item.title}
                    {item.exclusive ? <Badge variant="outline">4K · 单独执行</Badge> : null}
                    {item.needsTos ? <Badge variant="outline">需上传 TOS</Badge> : null}
                  </p>
                  {item.summary.map((line) => (
                    <p key={line} className="truncate text-xs text-muted-foreground">
                      {line}
                    </p>
                  ))}
                </div>
              </li>
            );
          })}
        </ol>
        {hasVideo ? (
          <p className="text-xs text-muted-foreground">
            视频任务提交后，「停止」只会停止查询进度，方舟侧任务会继续执行并计费。
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>
            取消
          </Button>
          <Button onClick={onConfirm}>确认运行</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
