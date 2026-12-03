"use client"

import { useEffect, useRef, useState } from "react"
import { ImageIcon, Layers } from "lucide-react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"

import { ImageForm } from "@/components/image/image-form"
import { LayerStudio } from "@/components/layers/layer-studio"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useStudioConfig } from "@/hooks/use-studio-config"
import { saveImageRecords, loadImageRecords, type StoredImageRecord } from "@/lib/storage"
import type { ImageRecord, LayersRecord } from "@/lib/types"

type StudioTab = "image" | "layers"

export function ImageStudio() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const { imageModelLabel } = useStudioConfig()

  const [initialTab] = useState<StudioTab>(() =>
    searchParams.get("tab") === "layers" ? "layers" : "image"
  )
  const [tab, setTab] = useState<StudioTab>(initialTab)
  const [records, setRecords] = useState<StoredImageRecord[]>([])
  const [restore, setRestore] = useState<
    { kind: "image"; record: ImageRecord } | { kind: "layers"; record: LayersRecord } | null
  >(null)
  const [restoreNonce, setRestoreNonce] = useState(0)
  const [source, setSource] = useState<{ url: string; name?: string; nonce: number } | null>(() => {
    const value = searchParams.get("source")
    return value ? { url: value, name: "链接图片", nonce: 1 } : null
  })
  const nonceRef = useRef(1)
  const restoreNonceRef = useRef(0)

  const promptParam = searchParams.get("prompt")?.slice(0, 3000) || ""
  const ratioParam = searchParams.get("ratio") || ""
  const resolutionParam = searchParams.get("resolution") || ""
  const [promptKey] = useState(() => `${initialTab}:${promptParam}`)

  const imageRecords = records.filter((record): record is ImageRecord => record.kind === "image")
  const layerRecords = records.filter(
    (record): record is LayersRecord => record.kind === "layers"
  )

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const stored = await loadImageRecords()
      if (cancelled) return
      setRecords(stored)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  function handleRecord(record: StoredImageRecord) {
    setRecords((previous) => {
      const next = [record, ...previous.filter((item) => item.id !== record.id)].slice(0, 100)
      void saveImageRecords(next).catch(() => undefined)
      return next
    })
  }

  function switchTab(value: string) {
    const next: StudioTab = value === "layers" ? "layers" : "image"
    setTab(next)
    router.replace(`${pathname}?tab=${next}`, { scroll: false })
  }

  function sendToLayers(url: string) {
    nonceRef.current += 1
    setSource({ url, name: "图片生成", nonce: nonceRef.current })
    switchTab("layers")
  }

  function restoreRecord(record: ImageRecord | LayersRecord) {
    restoreNonceRef.current += 1
    setRestore(
      record.kind === "image"
        ? { kind: "image", record }
        : { kind: "layers", record }
    )
    setRestoreNonce(restoreNonceRef.current)
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-lg bg-brand-image-soft text-brand-image">
              <ImageIcon className="size-4" />
            </span>
            <h1 className="text-2xl font-semibold tracking-tight">图片创作</h1>
            <Badge variant="outline" className="border-brand-image/30 text-brand-image">
              {imageModelLabel}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            文生图与参考图创作，支持把生成结果一键送去图层分离。
          </p>
        </div>
        <p className="numeric text-xs text-muted-foreground">
          {imageRecords.length} 张图片 · {layerRecords.length} 次图层分离
        </p>
      </header>

      <Tabs value={tab} onValueChange={switchTab} className="gap-4">
        <TabsList>
          <TabsTrigger value="image">
            <ImageIcon />
            图片生成
          </TabsTrigger>
          <TabsTrigger value="layers">
            <Layers />
            图层分离
          </TabsTrigger>
        </TabsList>

        <TabsContent
          value="image"
          forceMount
          className="mt-0 data-[state=inactive]:hidden"
        >
          <ImageForm
            onRecord={handleRecord}
            onSendToLayers={sendToLayers}
            promptParam={initialTab === "image" ? promptParam : ""}
            promptKey={promptKey}
            ratioParam={initialTab === "image" ? ratioParam : ""}
            resolutionParam={initialTab === "image" ? resolutionParam : ""}
            restore={restore?.kind === "image" ? { record: restore.record, nonce: restoreNonce } : null}
          />
        </TabsContent>

        <TabsContent
          value="layers"
          forceMount
          className="mt-0 data-[state=inactive]:hidden"
        >
          <LayerStudio
            onRecord={handleRecord}
            records={layerRecords}
            onRestore={restoreRecord}
            promptParam={initialTab === "layers" ? promptParam : ""}
            promptKey={promptKey}
            source={source}
            restore={
              restore?.kind === "layers" ? { record: restore.record, nonce: restoreNonce } : null
            }
          />
        </TabsContent>
      </Tabs>
    </div>
  )
}
