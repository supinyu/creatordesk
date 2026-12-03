"use client"

import type { CSSProperties } from "react"

import type { LayerTextRecognition, LayerTextStyle } from "@/lib/types"

function notesFor(style: LayerTextStyle): string[] {
  const notes: string[] = []
  if (style.similar_font_family) notes.push(`字体近似 ${style.similar_font_family}`)
  if (style.foreground_color) notes.push(style.foreground_color)
  if (style.bold) notes.push("加粗")
  if (style.italic) notes.push("斜体")
  if (style.underline) notes.push("下划线")
  if (style.strikethrough) notes.push("删除线")
  if (style.shadow) notes.push("阴影")
  if (style.translucent) notes.push("半透明")
  return notes
}

function runStyle(style?: LayerTextStyle): CSSProperties {
  const result: CSSProperties = {}
  if (!style) return result
  if (style.foreground_color && /^#[0-9a-f]{6}$/i.test(style.foreground_color)) {
    result.color = style.foreground_color
  }
  if (style.bold) result.fontWeight = 600
  if (style.italic) result.fontStyle = "italic"
  const decorations: string[] = []
  if (style.underline) decorations.push("underline")
  if (style.strikethrough) decorations.push("line-through")
  if (decorations.length) result.textDecoration = decorations.join(" ")
  if (style.translucent) result.opacity = 0.6
  return result
}

export function OcrText({ recognition }: { recognition?: LayerTextRecognition }) {
  if (!recognition) return null
  const lines = Array.isArray(recognition.lines) ? recognition.lines : []

  return (
    <div className="space-y-2">
      <div className="space-y-1">
        <p className="text-xs font-medium">OCR 全文</p>
        <p className="rounded-lg bg-muted/50 px-2.5 py-2 text-xs leading-relaxed whitespace-pre-wrap">
          {recognition.text || "未识别到文字。"}
        </p>
      </div>
      {lines.length ? (
        <div className="space-y-1">
          <p className="text-xs font-medium">逐行识别</p>
          <ul className="space-y-1.5">
            {lines.map((line, index) => {
              const runs = Array.isArray(line?.runs) ? line.runs : []
              const content =
                runs
                  .map((run) => (typeof run?.text === "string" ? run.text : ""))
                  .join("")
                  .trim() ||
                (typeof line?.text === "string" ? line.text : "") ||
                `第 ${index + 1} 行`
              const style = runs[0]?.style
              const notes = style ? notesFor(style) : []
              return (
                <li
                  key={`ocr-line-${index}`}
                  className="rounded-lg border border-border/70 px-2.5 py-1.5"
                >
                  <span className="text-xs" style={runStyle(style)}>
                    {content}
                  </span>
                  {notes.length ? (
                    <p className="mt-0.5 text-[10px] text-muted-foreground">
                      {notes.join(" · ")}
                    </p>
                  ) : null}
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
