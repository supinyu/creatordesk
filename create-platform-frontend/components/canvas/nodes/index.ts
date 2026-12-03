import type { NodeTypes } from "@xyflow/react";

import { SeedanceNode, SeedreamNode, TtsNode } from "./generator-nodes";
import { ImageInputNode, MediaInputNode, TextNode } from "./input-nodes";

/** 节点类型表需放在组件外，避免每次渲染重新创建。 */
export const nodeTypes: NodeTypes = {
  text: TextNode,
  imageInput: ImageInputNode,
  mediaInput: MediaInputNode,
  seedream: SeedreamNode,
  seedance: SeedanceNode,
  tts: TtsNode,
};
