import { apiRequest } from "@/lib/api-client";
import type {
  ImageGenerationParams,
  ImageGenerationResult,
  StudioConfig,
} from "@/lib/types";
import { safeMediaUrl } from "@/lib/validate";

/** 图片生成为同步接口，等待时间较长。 */
export const IMAGE_REQUEST_TIMEOUT = 300_000;

export interface GeneratedImage {
  url: string;
  size?: string;
  output_format?: string;
  background?: string;
}

export type ImageRequestBody = Omit<ImageGenerationParams, "image"> & {
  image?: string | string[];
};

/** 调用 Seedream 图片生成，返回第一张有效图片；没有有效链接时抛错。 */
export async function generateImage(
  body: ImageRequestBody,
  config: StudioConfig,
  signal?: AbortSignal,
): Promise<GeneratedImage> {
  const response = await apiRequest<ImageGenerationResult>("images/generations", {
    method: "POST",
    body,
    config,
    timeout: IMAGE_REQUEST_TIMEOUT,
    signal,
  });
  const item = response.data?.find((entry) => safeMediaUrl(entry.url));
  const url = safeMediaUrl(item?.url);
  if (!item || !url) throw new Error("接口未返回有效的图片链接。");
  return {
    url,
    size: item.size,
    output_format: item.output_format,
    background: item.background,
  };
}
