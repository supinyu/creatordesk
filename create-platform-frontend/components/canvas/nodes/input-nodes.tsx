"use client";

import { useRef, useState } from "react";
import type { NodeProps } from "@xyflow/react";
import { FolderOpen, Link2, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/api-client";
import { listLocalFiles, mediaUrlFor, type LocalFile } from "@/lib/download";
import { uploadToOutputs, type MediaRef } from "@/lib/generation/media";
import { classifyFile, formatBytes, mimeForFile, safeMediaUrl } from "@/lib/validate";
import { useCanvas } from "../canvas-context";
import { outputType } from "../registry";
import type { CanvasNode, MediaInputParams, TextParams } from "../types";
import { NodeSelect, NodeTextarea } from "./fields";
import { NodeShell } from "./node-shell";
import { OutputPreview } from "./output-preview";

type Props = NodeProps<CanvasNode>;

export function TextNode({ id, type, data, selected }: Props) {
  const { updateParams } = useCanvas();
  const params = data.params as unknown as TextParams;
  return (
    <NodeShell node={{ id, type, data, selected }} output="text">
      <NodeTextarea
        value={params.text ?? ""}
        rows={5}
        maxLength={3000}
        placeholder="输入提示词或文案，连接到生成节点使用"
        onChange={(text) => updateParams(id, { text })}
      />
    </NodeShell>
  );
}

const UPLOAD_LIMITS = {
  image: 30 * 1024 * 1024,
  video: 100 * 1024 * 1024,
  audio: 15 * 1024 * 1024,
} as const;

/** 本地文件上传到 outputs/，链接直接引用；生成 MediaRef 并作为节点结果。 */
function useMediaSource(nodeId: string, kind: "image" | "video" | "audio") {
  const { addOutput } = useCanvas();
  const [busy, setBusy] = useState(false);

  async function addFile(file: File) {
    const type = classifyFile(file.name);
    if (type !== kind) {
      toast(
        kind === "image"
          ? "请选择 JPG / PNG / WebP 等图片。"
          : kind === "video"
            ? "请选择 MP4 / MOV 视频。"
            : "请选择 MP3 / WAV 音频。",
      );
      return;
    }
    if (file.size > UPLOAD_LIMITS[kind]) {
      toast(`文件超过 ${formatBytes(UPLOAD_LIMITS[kind])}，请压缩后再上传。`);
      return;
    }
    setBusy(true);
    try {
      const mime = file.type || mimeForFile(file.name, kind);
      const localPath = await uploadToOutputs(kind, new Blob([file], { type: mime }), file.name);
      addOutput(nodeId, { kind, localPath, name: file.name, mime, createdAt: Date.now() });
    } catch (error) {
      toast(`上传失败：${errorMessage(error)}`);
    } finally {
      setBusy(false);
    }
  }

  function addLink(raw: string): boolean {
    const value = raw.trim();
    const asset = value.match(/^(?:asset:\/\/)?(asset-[a-zA-Z0-9_-]+)$/);
    if (asset) {
      addOutput(nodeId, { kind, assetId: asset[1], name: `asset://${asset[1]}`, createdAt: Date.now() });
      return true;
    }
    const url = safeMediaUrl(value);
    if (!url || !/^https?:\/\//i.test(url)) {
      toast("请输入完整的 http(s) 链接或 asset:// 素材 ID。");
      return false;
    }
    let name = url;
    try {
      const parsed = new URL(url);
      name = decodeURIComponent(parsed.pathname.split("/").pop() || "") || parsed.hostname;
    } catch {
      /* 保留原始链接作为名称 */
    }
    addOutput(nodeId, { kind, remoteUrl: url, name, createdAt: Date.now() });
    return true;
  }

  return { busy, addFile, addLink };
}

function SourceControls({
  nodeId,
  kind,
  accept,
  allowLibrary,
}: {
  nodeId: string;
  kind: "image" | "video" | "audio";
  accept: string;
  allowLibrary?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { busy, addFile, addLink } = useMediaSource(nodeId, kind);
  const { addOutput } = useCanvas();
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState("");
  const [library, setLibrary] = useState<LocalFile[] | null>(null);

  async function openLibrary() {
    if (library) {
      setLibrary(null);
      return;
    }
    try {
      const files = await listLocalFiles();
      setLibrary(files.filter((file) => file.kind === kind).sort((a, b) => b.mtime - a.mtime).slice(0, 24));
    } catch (error) {
      toast(`读取作品失败：${errorMessage(error)}`);
    }
  }

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-1.5">
        <Button size="xs" variant="outline" className="nodrag" disabled={busy} onClick={() => inputRef.current?.click()}>
          {busy ? <Loader2 className="animate-spin" /> : <Upload />}
          上传
        </Button>
        <Button size="xs" variant="outline" className="nodrag" onClick={() => setLinkOpen((open) => !open)}>
          <Link2 />
          链接
        </Button>
        {allowLibrary ? (
          <Button size="xs" variant="outline" className="nodrag" onClick={openLibrary}>
            <FolderOpen />
            作品
          </Button>
        ) : null}
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void addFile(file);
          }}
        />
      </div>
      {linkOpen ? (
        <form
          className="flex gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            if (addLink(link)) {
              setLink("");
              setLinkOpen(false);
            }
          }}
        >
          <input
            className="nodrag h-7 min-w-0 flex-1 rounded-md border bg-background px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            placeholder="https://… 或 asset://asset-…"
            value={link}
            onChange={(event) => setLink(event.target.value)}
          />
          <Button size="xs" type="submit" className="nodrag">
            添加
          </Button>
        </form>
      ) : null}
      {library ? (
        library.length ? (
          <div className="nodrag nowheel grid max-h-44 grid-cols-4 gap-1 overflow-y-auto rounded-md border p-1">
            {library.map((file) => (
              <button
                key={file.path}
                type="button"
                title={file.name}
                className="aspect-square overflow-hidden rounded bg-muted hover:ring-2 hover:ring-primary"
                onClick={() => {
                  const ref: MediaRef = { kind, localPath: file.path, name: file.name, createdAt: Date.now() };
                  addOutput(nodeId, ref);
                  setLibrary(null);
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- 本地作品缩略图 */}
                <img src={mediaUrlFor(file.path)} alt={file.name} className="size-full object-cover" loading="lazy" />
              </button>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">本地还没有已保存的图片。</p>
        )
      ) : null}
    </div>
  );
}

export function ImageInputNode({ id, type, data, selected }: Props) {
  return (
    <NodeShell node={{ id, type, data, selected }} output="image">
      <OutputPreview nodeId={id} data={data} empty="上传图片、粘贴链接或从作品中选择" />
      <SourceControls nodeId={id} kind="image" accept="image/*" allowLibrary />
    </NodeShell>
  );
}

const MEDIA_KIND_OPTIONS = [
  { value: "video", label: "参考视频" },
  { value: "audio", label: "参考音频" },
] as const;

export function MediaInputNode({ id, type, data, selected }: Props) {
  const { updateData, removeOutgoing } = useCanvas();
  const params = data.params as unknown as MediaInputParams;
  const kind = params.mediaKind === "audio" ? "audio" : "video";
  return (
    <NodeShell node={{ id, type, data, selected }} output={outputType(type, data)}>
      <NodeSelect
        value={kind}
        options={MEDIA_KIND_OPTIONS}
        onChange={(next) => {
          if (next === kind) return;
          // 切换类型后旧结果与连线不再匹配，一并清空。
          removeOutgoing(id);
          updateData(id, { params: { mediaKind: next }, outputs: [], selectedOutput: 0 });
        }}
      />
      <OutputPreview
        nodeId={id}
        data={data}
        empty={kind === "video" ? "上传 MP4 / MOV（≤100 MB）或粘贴链接" : "上传 MP3 / WAV（≤15 MB）或粘贴链接"}
      />
      <SourceControls
        nodeId={id}
        kind={kind}
        accept={kind === "video" ? "video/mp4,video/quicktime,.mp4,.mov" : "audio/mpeg,audio/wav,.mp3,.wav"}
      />
    </NodeShell>
  );
}
