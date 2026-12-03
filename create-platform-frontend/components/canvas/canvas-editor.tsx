"use client";

import "@xyflow/react/style.css";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DragEvent, MouseEvent as ReactMouseEvent } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  addEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type FinalConnectionState,
  type IsValidConnection,
  type Viewport,
} from "@xyflow/react";
import { ArrowLeft, Check, CloudOff, FastForward, Loader2, Maximize, Square } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useStudioConfig } from "@/hooks/use-studio-config";
import { hasTosConfig } from "@/lib/generation/video";
import { loadCanvas, saveCanvas, updateCanvasIndex } from "@/lib/storage";
import { CanvasContext, type CanvasActions, type InputsView } from "./canvas-context";
import {
  coverFor,
  createNode,
  newId,
  normalizeNodes,
  serializeEdges,
  serializeNodes,
} from "./document";
import {
  checkConnection,
  computeStale,
  incomingEdges,
  nodeTextOutput,
  nodeTitle,
  selectedOutput,
  type RunMode,
  type RunPlan,
} from "./graph";
import { nodeTypes } from "./nodes";
import { NODE_DEFS, NODE_ORDER, PORT_COLORS, PORT_LABELS, outputType } from "./registry";
import { RunConfirmDialog } from "./run-confirm-dialog";
import { TypedEdge } from "./typed-edge";
import type {
  CanvasDocument,
  CanvasEdge,
  CanvasNode,
  CanvasNodeData,
  MediaRef,
  NodeKind,
  PortType,
} from "./types";
import { MAX_OUTPUTS, useCanvasRunner } from "./use-canvas-runner";

const edgeTypes = { typed: TypedEdge };
const DRAG_TYPE = "application/x-canvas-node";
const SAVE_DELAY = 800;

export function CanvasEditor() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  const [doc, setDoc] = useState<CanvasDocument | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    loadCanvas<CanvasDocument>(id)
      .then((value) => {
        if (cancelled) return;
        if (!value || !Array.isArray(value.nodes)) setError("画布不存在或已被删除。");
        else setDoc(value);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "读取画布失败。");
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
        <p>{error}</p>
        <Button variant="outline" size="sm" asChild>
          <Link href="/canvas">返回画布列表</Link>
        </Button>
      </div>
    );
  }
  if (!doc) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        正在载入画布…
      </div>
    );
  }
  return (
    <ReactFlowProvider key={doc.id}>
      <EditorInner doc={doc} />
    </ReactFlowProvider>
  );
}

interface NodeMenuState {
  left: number;
  top: number;
  position: { x: number; y: number };
  fromNodeId?: string;
  fromType?: PortType;
}

type SaveState = "saved" | "dirty" | "saving" | "error";

function EditorInner({ doc }: { doc: CanvasDocument }) {
  const { config, tos, hasKey, openSettings, mounted, status } = useStudioConfig();
  const flow = useReactFlow<CanvasNode, CanvasEdge>();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const initialNodes = useMemo(() => normalizeNodes(doc.nodes), [doc.nodes]);
  const [nodes, setNodes, onNodesChange] = useNodesState<CanvasNode>(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<CanvasEdge>(doc.edges ?? []);
  const [name, setName] = useState(doc.name);
  const [menu, setMenu] = useState<NodeMenuState | null>(null);
  const [plan, setPlan] = useState<RunPlan | null>(null);
  const [viewportVersion, setViewportVersion] = useState(0);
  const viewportRef = useRef<Viewport | undefined>(doc.viewport);

  /* ------------------------------ 自动保存 ------------------------------ */

  const currentJson = useMemo(
    () => JSON.stringify({ name, nodes: serializeNodes(nodes), edges: serializeEdges(edges) }),
    [name, nodes, edges],
  );
  const [saved, setSaved] = useState(() => ({
    json: JSON.stringify({ name: doc.name, nodes: serializeNodes(initialNodes), edges: serializeEdges(doc.edges ?? []) }),
    viewport: 0,
  }));
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [urgent, setUrgent] = useState(0);
  const dirty = currentJson !== saved.json || viewportVersion !== saved.viewport;
  const latestRef = useRef({ json: currentJson, viewport: viewportVersion });
  const savedRef = useRef(saved);
  const handledUrgentRef = useRef(0);

  useEffect(() => {
    latestRef.current = { json: currentJson, viewport: viewportVersion };
  }, [currentJson, viewportVersion]);

  const saveNow = useCallback(
    async (keepalive = false) => {
      const snapshot = latestRef.current;
      const payload = JSON.parse(snapshot.json) as { name: string; nodes: CanvasNode[]; edges: CanvasEdge[] };
      const now = Date.now();
      const document: CanvasDocument = {
        ...doc,
        name: payload.name.trim() || "未命名画布",
        updatedAt: now,
        nodes: payload.nodes,
        edges: payload.edges,
        viewport: viewportRef.current,
      };
      setSaving(true);
      const ok = await saveCanvas(doc.id, document, { keepalive });
      if (ok) {
        savedRef.current = snapshot;
        setSaved(snapshot);
        void updateCanvasIndex(doc.id, {
          name: document.name,
          createdAt: doc.createdAt,
          updatedAt: now,
          nodeCount: payload.nodes.length,
          cover: coverFor(payload.nodes),
        });
      }
      setSaving(false);
      setSaveFailed(!ok);
    },
    [doc],
  );

  // 普通编辑节流保存；提交视频任务、拿到结果等关键变更立即保存。
  useEffect(() => {
    if (!dirty) return;
    const delay = urgent !== handledUrgentRef.current ? 0 : SAVE_DELAY;
    const timer = setTimeout(() => {
      handledUrgentRef.current = urgent;
      void saveNow();
    }, delay);
    return () => clearTimeout(timer);
  }, [currentJson, dirty, saveNow, urgent, viewportVersion]);

  // 离开页面或切换路由时，用 keepalive 立即保存未落盘的改动。
  useEffect(() => {
    const flush = () => {
      const latest = latestRef.current;
      const last = savedRef.current;
      if (latest.json !== last.json || latest.viewport !== last.viewport) void saveNow(true);
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [saveNow]);

  const onCritical = useCallback(() => setUrgent((value) => value + 1), []);
  const runner = useCanvasRunner({ canvasId: doc.id, config, tos, onCritical });
  const saveState: SaveState = saving ? "saving" : saveFailed ? "error" : dirty ? "dirty" : "saved";

  /* ---------------------------- 节点操作 ---------------------------- */

  const updateData = useCallback(
    (nodeId: string, patch: Partial<CanvasNodeData>) => flow.updateNodeData(nodeId, patch),
    [flow],
  );

  const updateParams = useCallback(
    (nodeId: string, patch: Record<string, unknown>) =>
      flow.updateNodeData(nodeId, (node) => ({ params: { ...node.data.params, ...patch } })),
    [flow],
  );

  const addOutput = useCallback(
    (nodeId: string, ref: MediaRef) =>
      flow.updateNodeData(nodeId, (node) => ({
        outputs: [ref, ...node.data.outputs].slice(0, MAX_OUTPUTS),
        selectedOutput: 0,
        error: undefined,
      })),
    [flow],
  );

  const removeOutgoing = useCallback(
    (nodeId: string) => setEdges((list) => list.filter((edge) => edge.source !== nodeId)),
    [setEdges],
  );

  const removeEdge = useCallback(
    (edgeId: string) => setEdges((list) => list.filter((edge) => edge.id !== edgeId)),
    [setEdges],
  );

  const moveInput = useCallback(
    (edgeId: string, direction: -1 | 1) =>
      setEdges((list) => {
        const edge = list.find((item) => item.id === edgeId);
        if (!edge) return list;
        const siblings = incomingEdges(edge.target, list, edge.targetHandle as PortType);
        const index = siblings.findIndex((item) => item.id === edgeId);
        const other = siblings[index + direction];
        if (!other) return list;
        const a = edge.data?.order ?? 0;
        const b = other.data?.order ?? 0;
        // 顺序值相同时用索引兜底，保证交换后确实改变先后。
        const [nextA, nextB] = a === b ? [index + direction, index] : [b, a];
        return list.map((item) => {
          if (item.id === edge.id) return { ...item, data: { ...item.data!, order: nextA } };
          if (item.id === other.id) return { ...item, data: { ...item.data!, order: nextB } };
          return item;
        });
      }),
    [setEdges],
  );

  /* ------------------------------- 运行 ------------------------------- */

  const requestRun = useCallback(
    (nodeId: string, mode: RunMode) => {
      if (runner.running) {
        toast("已有节点在运行，请等待完成或先停止。");
        return;
      }
      const next = runner.prepare(nodeId, mode);
      if (next.errors.length) {
        toast(next.errors.join("\n"));
        return;
      }
      if (!hasKey && next.items.some((item) => item.kind !== "tts")) {
        openSettings();
        toast("请先配置 API Key，再运行生成节点。");
        return;
      }
      if (next.items.some((item) => item.needsTos) && !hasTosConfig(tos)) {
        openSettings();
        toast("参考视频的链接已过期，需要重新上传到 TOS，请先填写视频文件上传配置。");
        return;
      }
      setPlan(next);
    },
    [hasKey, openSettings, runner, tos],
  );

  const confirmRun = useCallback(() => {
    const current = plan;
    setPlan(null);
    if (current) void runner.execute(current);
  }, [plan, runner]);

  // 打开画布后继续查询上次未完成的视频任务（只查询，不重新提交）。
  const resumedRef = useRef(false);
  useEffect(() => {
    if (!mounted || status === "loading" || resumedRef.current) return;
    resumedRef.current = true;
    for (const node of flow.getNodes()) {
      if (!node.data.task) continue;
      if (hasKey) void runner.resume(node.id);
      else flow.updateNodeData(node.id, { error: "配置 API Key 后，可继续查询这个视频任务。" });
    }
  }, [flow, hasKey, mounted, runner, status]);

  /* --------------------------- 上下文与派生数据 --------------------------- */

  const staleIds = useMemo(() => computeStale(nodes, edges), [nodes, edges]);

  const inputsMap = useMemo(() => {
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const map = new Map<string, InputsView>();
    const sorted = [...edges].sort((a, b) => (a.data?.order ?? 0) - (b.data?.order ?? 0));
    for (const edge of sorted) {
      const source = byId.get(edge.source);
      if (!source) continue;
      const port = edge.targetHandle as PortType;
      const view = map.get(edge.target) ?? {};
      const list = view[port] ?? [];
      list.push({
        edgeId: edge.id,
        sourceId: source.id,
        title: nodeTitle(source),
        ref: port === "text" ? null : selectedOutput(source),
        text: port === "text" ? nodeTextOutput(source) : undefined,
      });
      view[port] = list;
      map.set(edge.target, view);
    }
    return map;
  }, [nodes, edges]);

  const actions = useMemo<CanvasActions>(
    () => ({
      canvasId: doc.id,
      running: runner.running,
      staleIds,
      inputsFor: (nodeId) => inputsMap.get(nodeId) ?? {},
      updateData,
      updateParams,
      addOutput,
      removeOutgoing,
      moveInput,
      removeEdge,
      requestRun,
      resume: (nodeId) => void runner.resume(nodeId),
    }),
    [addOutput, doc.id, inputsMap, moveInput, removeEdge, removeOutgoing, requestRun, runner, staleIds, updateData, updateParams],
  );

  /* ------------------------------- 连线 ------------------------------- */

  const isValidConnection = useCallback<IsValidConnection<CanvasEdge>>(
    (connection) => checkConnection(connection, flow.getNodes(), flow.getEdges()).ok,
    [flow],
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      const port = connection.targetHandle as PortType;
      setEdges((list) =>
        addEdge<CanvasEdge>(
          { ...connection, id: newId("e-"), type: "typed", data: { portType: port, order: Date.now() } },
          list,
        ),
      );
    },
    [setEdges],
  );

  const addNode = useCallback(
    (kind: NodeKind, position: { x: number; y: number }, from?: { nodeId: string; port: PortType }) => {
      const node = createNode(kind, position);
      setNodes((list) => [...list.map((item) => ({ ...item, selected: false })), { ...node, selected: true }]);
      if (from) {
        setEdges((list) => [
          ...list,
          {
            id: newId("e-"),
            type: "typed",
            source: from.nodeId,
            sourceHandle: "out",
            target: node.id,
            targetHandle: from.port,
            data: { portType: from.port, order: Date.now() },
          },
        ]);
      }
    },
    [setEdges, setNodes],
  );

  const openMenuAt = useCallback(
    (clientX: number, clientY: number, from?: { nodeId: string; type: PortType }) => {
      const rect = wrapperRef.current?.getBoundingClientRect();
      if (!rect) return;
      setMenu({
        left: clientX - rect.left,
        top: clientY - rect.top,
        position: flow.screenToFlowPosition({ x: clientX, y: clientY }),
        fromNodeId: from?.nodeId,
        fromType: from?.type,
      });
    },
    [flow],
  );

  const onConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
      if (state.isValid || !state.fromNode || !state.fromHandle) return;
      const nodesNow = flow.getNodes();
      const edgesNow = flow.getEdges();
      if (state.toNode && state.toHandle) {
        const check =
          state.fromHandle.type === "source"
            ? checkConnection(
                { source: state.fromNode.id, target: state.toNode.id, targetHandle: state.toHandle.id },
                nodesNow,
                edgesNow,
              )
            : checkConnection(
                { source: state.toNode.id, target: state.fromNode.id, targetHandle: state.fromHandle.id },
                nodesNow,
                edgesNow,
              );
        if (check.reason) toast(check.reason);
        return;
      }
      if (state.toNode || state.fromHandle.type !== "source") return;
      const source = flow.getNode(state.fromNode.id);
      if (!source) return;
      const point = "changedTouches" in event ? event.changedTouches[0] : event;
      openMenuAt(point.clientX, point.clientY, { nodeId: source.id, type: outputType(source.type, source.data) });
    },
    [flow, openMenuAt],
  );

  /* ------------------------------ 拖入节点 ------------------------------ */

  const onDragOver = useCallback((event: DragEvent) => {
    if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  const onDrop = useCallback(
    (event: DragEvent) => {
      const kind = event.dataTransfer.getData(DRAG_TYPE) as NodeKind;
      if (!kind || !NODE_DEFS[kind]) return;
      event.preventDefault();
      addNode(kind, flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }));
    },
    [addNode, flow],
  );

  const addAtCenter = useCallback(
    (kind: NodeKind) => {
      const rect = wrapperRef.current?.getBoundingClientRect();
      if (!rect) return;
      const jitter = () => Math.round((Math.random() - 0.5) * 80);
      const center = flow.screenToFlowPosition({
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      });
      addNode(kind, { x: center.x - NODE_DEFS[kind].width / 2 + jitter(), y: center.y - 120 + jitter() });
    },
    [addNode, flow],
  );

  const onDoubleClick = useCallback(
    (event: ReactMouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.classList.contains("react-flow__pane")) return;
      openMenuAt(event.clientX, event.clientY);
    },
    [openMenuAt],
  );

  useEffect(() => {
    if (!menu) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menu]);

  const runSelected = useCallback(() => {
    const selected = flow.getNodes().filter((node) => node.selected && NODE_DEFS[node.type].paid);
    if (selected.length !== 1) {
      toast("请先选中一个生成节点（图片生成、视频生成或语音合成）。");
      return;
    }
    requestRun(selected[0].id, "upstream");
  }, [flow, requestRun]);

  const menuKinds = menu?.fromType
    ? NODE_ORDER.filter((kind) => NODE_DEFS[kind].inputs.some((port) => port.type === menu.fromType))
    : NODE_ORDER;

  return (
    <CanvasContext.Provider value={actions}>
      <div ref={wrapperRef} className="relative h-full w-full" onDoubleClick={onDoubleClick}>
        <ReactFlow<CanvasNode, CanvasEdge>
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onConnectEnd={onConnectEnd}
          isValidConnection={isValidConnection}
          onDragOver={onDragOver}
          onDrop={onDrop}
          onPaneClick={() => setMenu(null)}
          onMoveStart={() => setMenu(null)}
          onMoveEnd={(_, viewport) => {
            viewportRef.current = viewport;
            setViewportVersion((value) => value + 1);
          }}
          defaultViewport={doc.viewport}
          fitView={!doc.viewport}
          fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
          minZoom={0.2}
          maxZoom={2}
          snapToGrid
          snapGrid={[10, 10]}
          zoomOnDoubleClick={false}
          deleteKeyCode={["Backspace", "Delete"]}
          defaultEdgeOptions={{ type: "typed" }}
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={20} size={1} />
          <Controls showInteractive={false} position="bottom-left" />
          <MiniMap
            pannable
            zoomable
            position="bottom-right"
            nodeColor={(node) => PORT_COLORS[outputType(node.type as NodeKind, node.data as CanvasNodeData)]}
            className="!rounded-lg !border"
          />

          <Panel position="top-left" className="flex items-center gap-2 rounded-lg border bg-card/95 p-1.5 shadow-sm backdrop-blur">
            <Button variant="ghost" size="icon-sm" asChild>
              <Link href="/canvas" aria-label="返回画布列表">
                <ArrowLeft />
              </Link>
            </Button>
            <input
              className="h-7 w-48 rounded-md border border-transparent bg-transparent px-2 text-sm font-medium outline-none hover:border-border focus-visible:border-border focus-visible:ring-2 focus-visible:ring-ring/30"
              value={name}
              maxLength={60}
              aria-label="画布名称"
              onChange={(event) => setName(event.target.value)}
            />
            <SaveIndicator state={saveState} />
          </Panel>

          <Panel position="top-right" className="flex items-center gap-1.5 rounded-lg border bg-card/95 p-1.5 shadow-sm backdrop-blur">
            {runner.running ? (
              <Button size="sm" variant="outline" onClick={runner.stop}>
                <Square />
                停止
              </Button>
            ) : (
              <Button size="sm" onClick={runSelected} title="运行选中的生成节点及其缺结果的上游">
                <FastForward />
                运行选中节点
              </Button>
            )}
            <Button size="icon-sm" variant="ghost" aria-label="适应视图" onClick={() => void flow.fitView({ padding: 0.2, maxZoom: 1, duration: 300 })}>
              <Maximize />
            </Button>
          </Panel>

          <Panel position="center-left" className="grid gap-1 rounded-lg border bg-card/95 p-1.5 shadow-sm backdrop-blur">
            <p className="px-1 pb-0.5 text-[0.65rem] text-muted-foreground">拖入或点击添加</p>
            {NODE_ORDER.map((kind) => {
              const def = NODE_DEFS[kind];
              const Icon = def.icon;
              return (
                <button
                  key={kind}
                  type="button"
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.setData(DRAG_TYPE, kind);
                    event.dataTransfer.effectAllowed = "move";
                  }}
                  onClick={() => addAtCenter(kind)}
                  className="flex w-28 cursor-grab items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted active:cursor-grabbing"
                  title={def.hint}
                >
                  <Icon className="size-3.5 text-muted-foreground" />
                  {def.label}
                </button>
              );
            })}
          </Panel>
        </ReactFlow>

        {menu ? (
          <div
            className="absolute z-20 grid w-48 gap-0.5 rounded-lg border bg-popover p-1 text-popover-foreground shadow-lg"
            style={{ left: menu.left, top: menu.top }}
          >
            <p className="px-2 py-1 text-[0.65rem] text-muted-foreground">
              {menu.fromType ? `添加接收${PORT_LABELS[menu.fromType]}的节点` : "添加节点"}
            </p>
            {menuKinds.map((kind) => {
              const def = NODE_DEFS[kind];
              const Icon = def.icon;
              return (
                <button
                  key={kind}
                  type="button"
                  className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted"
                  onClick={() => {
                    addNode(
                      kind,
                      menu.position,
                      menu.fromNodeId && menu.fromType ? { nodeId: menu.fromNodeId, port: menu.fromType } : undefined,
                    );
                    setMenu(null);
                  }}
                >
                  <Icon className="size-3.5 text-muted-foreground" />
                  <span className="flex-1">{def.label}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
      <RunConfirmDialog plan={plan} onCancel={() => setPlan(null)} onConfirm={confirmRun} />
    </CanvasContext.Provider>
  );
}

function SaveIndicator({ state }: { state: SaveState }) {
  if (state === "saving") {
    return (
      <span className="flex items-center gap-1 pr-1.5 text-xs text-muted-foreground">
        <Loader2 className="size-3 animate-spin" />
        保存中
      </span>
    );
  }
  if (state === "error") {
    return (
      <span className="flex items-center gap-1 pr-1.5 text-xs text-destructive">
        <CloudOff className="size-3" />
        保存失败
      </span>
    );
  }
  if (state === "dirty") {
    return (
      <span className="flex items-center gap-1 pr-1.5 text-xs text-muted-foreground">
        <span className="size-1.5 rounded-full bg-brand-image" aria-hidden />
        未保存
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1 pr-1.5 text-xs text-muted-foreground">
      <Check className="size-3" />
      已保存
    </span>
  );
}
