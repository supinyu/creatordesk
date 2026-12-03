import { Suspense } from "react";

import { VideoStudio } from "@/components/video/video-studio";

type VideoSearchParams = Promise<Record<string, string | string[] | undefined>>;

function VideoFallback() {
  return (
    <div className="flex min-h-[320px] flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
      <span className="size-5 animate-spin rounded-full border-2 border-brand-video border-t-transparent" />
      正在载入视频创作…
    </div>
  );
}

export default function VideoPage({
  searchParams,
}: {
  searchParams: VideoSearchParams;
}) {
  return (
    <Suspense fallback={<VideoFallback />}>
      {searchParams.then((params) => {
        const rawPrompt = params.prompt;
        const prompt = (Array.isArray(rawPrompt) ? rawPrompt[0] : rawPrompt) ?? "";
        return <VideoStudio initialPrompt={prompt.slice(0, 3000)} />;
      })}
    </Suspense>
  );
}
