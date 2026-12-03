"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Copy, Loader2, MoreHorizontal, Pencil, Plus, Trash2, Workflow } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  deleteCanvas,
  listCanvases,
  loadCanvas,
  saveCanvas,
  updateCanvasIndex,
  type CanvasIndexItem,
} from "@/lib/storage";
import { formatDate } from "@/lib/validate";
import { coverFor, createCanvasDocument, duplicateDocument } from "./document";
import type { CanvasDocument } from "./types";

export function CanvasList() {
  const router = useRouter();
  const [items, setItems] = useState<CanvasIndexItem[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<CanvasIndexItem | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleting, setDeleting] = useState<CanvasIndexItem | null>(null);

  const refresh = useCallback(async () => {
    setItems(await listCanvases());
  }, []);

  useEffect(() => {
    let cancelled = false;
    void listCanvases().then((list) => {
      if (!cancelled) setItems(list);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function persistNew(doc: CanvasDocument): Promise<boolean> {
    const ok = await saveCanvas(doc.id, doc);
    if (!ok) {
      toast("保存画布失败，请确认后端服务已启动。");
      return false;
    }
    await updateCanvasIndex(doc.id, {
      name: doc.name,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
      nodeCount: doc.nodes.length,
      cover: coverFor(doc.nodes),
    });
    return true;
  }

  async function handleCreate() {
    if (creating) return;
    setCreating(true);
    try {
      const doc = createCanvasDocument(`画布 ${(items?.length ?? 0) + 1}`);
      if (await persistNew(doc)) router.push(`/canvas/${doc.id}`);
    } finally {
      setCreating(false);
    }
  }

  async function handleDuplicate(item: CanvasIndexItem) {
    try {
      const source = await loadCanvas<CanvasDocument>(item.id);
      if (!source) {
        toast("原画布不存在。");
        return;
      }
      const copy = duplicateDocument(source, `${item.name} 副本`);
      if (await persistNew(copy)) {
        toast("已复制画布。");
        await refresh();
      }
    } catch {
      toast("复制失败，请稍后重试。");
    }
  }

  async function handleRename() {
    if (!renaming) return;
    const name = renameValue.trim() || "未命名画布";
    try {
      const doc = await loadCanvas<CanvasDocument>(renaming.id);
      if (doc) await saveCanvas(renaming.id, { ...doc, name, updatedAt: Date.now() });
      await updateCanvasIndex(renaming.id, { name, updatedAt: Date.now() });
      setRenaming(null);
      await refresh();
    } catch {
      toast("重命名失败，请稍后重试。");
    }
  }

  async function handleDelete() {
    if (!deleting) return;
    const ok = await deleteCanvas(deleting.id);
    if (!ok) toast("删除失败，请确认后端服务已启动。");
    setDeleting(null);
    await refresh();
  }

  return (
    <div className="grid gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-1">
          <h1 className="text-xl font-semibold tracking-tight">创作画布</h1>
          <p className="text-sm text-muted-foreground">
            把提示词、素材、图片 / 视频 / 语音生成连成工作流，一张画布完成整条创作链路。
          </p>
        </div>
        <Button onClick={handleCreate} disabled={creating}>
          {creating ? <Loader2 className="animate-spin" /> : <Plus />}
          新建画布
        </Button>
      </header>

      {items === null ? (
        <div className="flex h-40 items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          正在读取画布…
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed py-16 text-center">
          <span className="flex size-10 items-center justify-center rounded-lg bg-muted">
            <Workflow className="size-5 text-muted-foreground" />
          </span>
          <div className="grid gap-1">
            <p className="text-sm font-medium">还没有画布</p>
            <p className="text-xs text-muted-foreground">新建后会带一组「文本 → 图片 → 视频」的示例节点。</p>
          </div>
          <Button size="sm" onClick={handleCreate} disabled={creating}>
            <Plus />
            新建画布
          </Button>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((item) => (
            <li key={item.id} className="group relative overflow-hidden rounded-xl border bg-card transition-shadow hover:shadow-md">
              <Link href={`/canvas/${item.id}`} className="block">
                <div className="flex aspect-[16/10] items-center justify-center overflow-hidden bg-muted">
                  {item.cover && !/\.(mp4|mov)/i.test(item.cover) ? (
                    // eslint-disable-next-line @next/next/no-img-element -- 封面来自本地作品或方舟链接
                    <img src={item.cover} alt="" className="size-full object-cover" loading="lazy" />
                  ) : (
                    <Workflow className="size-8 text-muted-foreground/60" />
                  )}
                </div>
                <div className="grid gap-0.5 p-3">
                  <p className="truncate text-sm font-medium">{item.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {item.nodeCount} 个节点 · 更新于 {formatDate(item.updatedAt)}
                  </p>
                </div>
              </Link>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    size="icon-sm"
                    variant="secondary"
                    className="absolute top-2 right-2 opacity-0 shadow-sm group-hover:opacity-100 data-[state=open]:opacity-100"
                    aria-label="更多操作"
                  >
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onSelect={() => {
                      setRenameValue(item.name);
                      setRenaming(item);
                    }}
                  >
                    <Pencil />
                    重命名
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void handleDuplicate(item)}>
                    <Copy />
                    复制
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(item)}>
                    <Trash2 />
                    删除
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={Boolean(renaming)} onOpenChange={(open) => (!open ? setRenaming(null) : undefined)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>重命名画布</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void handleRename();
            }}
            className="grid gap-4"
          >
            <Input value={renameValue} maxLength={60} autoFocus onChange={(event) => setRenameValue(event.target.value)} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRenaming(null)}>
                取消
              </Button>
              <Button type="submit">保存</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(deleting)} onOpenChange={(open) => (!open ? setDeleting(null) : undefined)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>删除画布「{deleting?.name}」？</DialogTitle>
            <DialogDescription>
              画布的节点与连线会被删除，无法恢复。已生成的图片、视频和音频仍保留在本地 outputs 目录和「我的作品」中。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              取消
            </Button>
            <Button variant="destructive" onClick={() => void handleDelete()}>
              删除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
