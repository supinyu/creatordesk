"use client";

import Link from "next/link";
import {
  ArrowRight,
  AudioLines,
  Captions,
  Clapperboard,
  Images,
  Sparkles,
  Workflow,
} from "lucide-react";

import { BrandHeader } from "@/components/home/brand-header";
import { ModeCard } from "@/components/home/mode-card";
import { RecentWorks } from "@/components/home/recent-works";

export default function HomePage() {
  return (
    <div className="relative flex min-h-svh flex-col overflow-x-clip bg-background">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(70%_60%_at_50%_0%,var(--brand-video-soft),transparent_72%)]"
      />

      <BrandHeader />

      <main className="relative mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-14 sm:px-6 sm:pt-10 lg:px-8">
        <section className="animate-rise">
          <p className="inline-flex items-center gap-2 rounded-full border border-border/70 bg-card px-3 py-1 text-xs text-muted-foreground">
            <Sparkles className="size-3.5 text-brand-video" />
            视频生成 · 图片生成 · 语音合成 · 语音识别
          </p>
          <h1 className="mt-5 max-w-2xl text-3xl font-semibold leading-[1.15] tracking-tight sm:text-4xl lg:text-[2.75rem]">
            把一句提示词，变成可交付的画面与声音。
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            需要动态画面时就生成视频，需要静帧与素材时就生成图片并分离图层，
            需要旁白与口播时就把文案交给语音合成，
            需要字幕时就把音频交给语音识别。
            参数、素材与历史记录都留在本地浏览器。
          </p>
        </section>

        <section
          aria-labelledby="mode-title"
          className="mt-8 animate-rise sm:mt-10"
        >
          <h2 id="mode-title" className="sr-only">
            选择创作模式
          </h2>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <ModeCard
              href="/video"
              label="视频"
              title="视频创作"
              description="以参考素材或纯提示词，生成带音频的电影感视频。"
              accent="video"
              icon={Clapperboard}
              points={[
                "参考生视频 / 文生视频，支持图片、音频与视频素材",
                "5–30 秒时长，480p 至 4K 画质与音频开关",
                "任务自动轮询与恢复，结果归档进我的作品",
              ]}
            />
            <ModeCard
              href="/image"
              label="图片"
              title="图片创作"
              description="图片生成与图层分离一站完成，产出可直接使用的素材。"
              accent="image"
              icon={Images}
              points={[
                "图片生成 / 图层分离，支持最多 10 张参考图",
                "8 种画幅、1K–2K 分辨率与透明背景 PNG",
                "图层可视化还原、OCR 文字识别与逐层下载",
              ]}
            />
            <ModeCard
              href="/audio"
              label="语音"
              title="语音合成"
              description="把文案、旁白与口播稿变成可直接使用的语音音频，支持多种服务商与音色。"
              accent="audio"
              icon={AudioLines}
              points={[
                "2000 字以内文本一键合成",
                "多种服务商可选，预设音色或自定义音色",
                "语速 0.5–2.0、音量可调，生成即可试听并下载 MP3",
              ]}
            />
            <ModeCard
              href="/asr"
              label="字幕"
              title="语音识别"
              description="上传音频自动转写，输出带时间戳的 SRT 字幕。"
              accent="asr"
              icon={Captions}
              points={[
                "支持 WAV / MP3 / M4A 等常见音频格式",
                "句级时间戳与完整文本展示",
                "一键下载 SRT 字幕文件",
              ]}
            />
          </div>

          <Link
            href="/canvas"
            className="group mt-4 flex items-center gap-4 rounded-xl border bg-card p-4 transition-colors hover:border-brand-video/40 focus-visible:ring-2 focus-visible:ring-brand-video/40 focus-visible:outline-none sm:p-5"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-video-soft text-brand-video">
              <Workflow className="size-5" />
            </span>
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="text-sm font-semibold">创作画布 · 节点工作流</span>
              <span className="text-xs text-muted-foreground sm:text-sm">
                把提示词、参考素材与图片、视频、语音生成连成一条链路：先出图，再用图生成视频，最后配上旁白。
              </span>
            </span>
            <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
          </Link>
        </section>

        <RecentWorks />
      </main>

      <footer className="relative border-t border-border/70">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-5 text-xs text-muted-foreground sm:px-6 lg:px-8">
          <span>配置与作品记录仅保存在本地浏览器</span>
          <span aria-hidden className="text-border">
            ·
          </span>
          <span>结果链接 24 小时内有效，请及时下载</span>
        </div>
      </footer>
    </div>
  );
}
