import type {
  LayerBox,
  LayerGenerationResult,
  LayerItem,
  LayersRecord,
} from "@/lib/types"

export interface LayerPlacement {
  left: number
  top: number
  width: number
  height: number
}

export interface WorkingLayer extends LayerItem {
  box: LayerPlacement | null
}

export function parseLayerSize(
  size?: string
): { width: number; height: number } | null {
  if (!size) return null
  const match = /^(\d+)\s*[x×*]\s*(\d+)$/i.exec(size.trim())
  if (!match) return null
  const width = Number(match[1])
  const height = Number(match[2])
  if (!width || !height) return null
  return { width, height }
}

function tuple(value?: number[]): number[] | null {
  if (!Array.isArray(value) || value.length < 4) return null
  const nums = value.slice(0, 4).map(Number)
  return nums.every((n) => Number.isFinite(n)) ? nums : null
}

export function boxPercent(
  box: LayerBox | undefined,
  baseSize: { width: number; height: number } | null
): LayerPlacement | null {
  if (!box) return null
  const normalized = tuple(box.normalized)
  if (normalized) {
    const [left, top, right, bottom] = normalized
    return {
      left: Math.max(0, left) / 10,
      top: Math.max(0, top) / 10,
      width: Math.max(0, right - left) / 10,
      height: Math.max(0, bottom - top) / 10,
    }
  }
  const absolute = tuple(box.absolute)
  if (absolute && baseSize) {
    const [left, top, right, bottom] = absolute
    return {
      left: (Math.max(0, left) / baseSize.width) * 100,
      top: (Math.max(0, top) / baseSize.height) * 100,
      width: (Math.max(0, right - left) / baseSize.width) * 100,
      height: (Math.max(0, bottom - top) / baseSize.height) * 100,
    }
  }
  return null
}

function buildLayers(items: LayerItem[], baseIndex: number): WorkingLayer[] {
  const base = items[baseIndex]
  if (!base) return []
  const baseSize = parseLayerSize(base.size)
  const ordered = items
    .map((item, index) => {
      if (index === baseIndex) return null
      return {
        item,
        index,
        z: Number.isFinite(Number(item.z_index)) ? Number(item.z_index) : index + 1,
      }
    })
    .filter((entry): entry is { item: LayerItem; index: number; z: number } => !!entry)
    .sort((a, b) => a.z - b.z)

  return [
    {
      ...base,
      isBase: true,
      name: base.name || "底图",
      z_index: Number.isFinite(Number(base.z_index)) ? Number(base.z_index) : 0,
      box: { left: 0, top: 0, width: 100, height: 100 },
    },
    ...ordered.map(({ item, z }) => ({
      ...item,
      isBase: false,
      z_index: z,
      box: boxPercent(item.bounding_box, baseSize),
    })),
  ]
}

/** 以无 bounding_box 或 z_index===0 的条目为底图；缺失字段安全降级。 */
export function normalizeLayers(
  payload: LayerGenerationResult | null | undefined
): WorkingLayer[] {
  const raw = Array.isArray(payload?.data)
    ? payload.data
    : Array.isArray(payload?.layers)
      ? payload.layers
      : []
  const usable = (raw ?? []).filter(
    (item) => typeof item?.url === "string" && item.url.length > 0
  )
  if (!usable.length) return []

  const items: LayerItem[] = usable.map((item, index) => ({
    id: `layer-${index}`,
    isBase: false,
    z_index: Number.isFinite(Number(item.z_index)) ? Number(item.z_index) : index,
    name: item.name || `图层 ${index + 1}`,
    description: item.description,
    url: item.url as string,
    size: item.size,
    bounding_box: item.bounding_box,
    text_recognition: item.text_recognition,
  }))

  let baseIndex = items.findIndex((item) => !item.bounding_box)
  if (baseIndex < 0) baseIndex = items.findIndex((item) => item.z_index === 0)
  if (baseIndex < 0) baseIndex = 0

  return buildLayers(items, baseIndex)
}

export function layersFromRecord(record: LayersRecord): WorkingLayer[] {
  const items = Array.isArray(record.items) ? record.items : []
  const usable = items.filter((item) => typeof item?.url === "string" && item.url)
  if (!usable.length) return []
  let baseIndex = usable.findIndex((item) => item.isBase)
  if (baseIndex < 0) baseIndex = usable.findIndex((item) => Number(item.z_index) === 0)
  if (baseIndex < 0) baseIndex = 0
  return buildLayers(usable, baseIndex)
}

export function layerMissingBoxCount(layers: WorkingLayer[]): number {
  return layers.filter((layer) => !layer.isBase && !layer.box).length
}
