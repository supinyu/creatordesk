import {
  DEFAULT_BASE_URL,
  DEFAULT_IMAGE_MODEL,
  DEFAULT_VIDEO_MODEL,
  STORAGE_KEYS,
} from "@/lib/constants";
import type {
  AsrProvider,
  ImageRecord,
  LayersRecord,
  StudioConfig,
  TosConfig,
  TtsProvider,
  VideoJob,
} from "@/lib/types";

/** 业务数据统一落盘到本机后端；scope 仅保留历史签名，不再区分浏览器存储。 */
type Scope = "local" | "session";

/** 后端 /api/storage/{key} 只接受这些白名单 key，与 STORAGE_KEYS 的键名一一对应。 */
const BACKEND_KEYS = [
  "config",
  "storage",
  "jobs",
  "imageRecords",
  "draft",
  "audioDraft",
] as const;

type BackendKey = (typeof BACKEND_KEYS)[number];

function backendKey(key: string): BackendKey | null {
  return (BACKEND_KEYS as readonly string[]).includes(key) ? (key as BackendKey) : null;
}

interface StorageResponse<T> {
  key: string;
  value: T | null;
  updatedAt: number | null;
}

async function fetchValue<T>(key: BackendKey): Promise<T | null> {
  const response = await fetch(`/api/storage/${key}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`读取 ${key} 失败`);
  const payload = (await response.json()) as StorageResponse<T>;
  return payload.value ?? null;
}

async function putValue(key: BackendKey, value: unknown): Promise<boolean> {
  try {
    const response = await fetch(`/api/storage/${key}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function deleteValue(key: BackendKey): Promise<boolean> {
  try {
    const response = await fetch(`/api/storage/${key}`, { method: "DELETE" });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * 每个 key 最近一次已知值：写入时立即更新，读取时优先命中，
 * 避免「即发即忘」的写入尚未落盘时读回旧值。
 */
const valueCache = new Map<BackendKey, unknown>();

/** 每个 key 一条串行队列，保证同一 key 的并发写入按调用顺序执行，旧值不会覆盖新值。 */
const queues = new Map<BackendKey, Promise<unknown>>();

function enqueue<T>(key: BackendKey, task: () => Promise<T>): Promise<T> {
  const previous = queues.get(key) ?? Promise.resolve();
  const next = previous.then(task, task);
  queues.set(
    key,
    next.catch(() => undefined),
  );
  return next;
}

/** remember=false 的配置与 TOS 只保存在内存，刷新页面即丢失（对应原 sessionStorage 语义）。 */
let sessionConfig: StudioConfig | null = null;
let sessionTos: TosConfig | null = null;

export async function readValue<T>(scope: Scope, key: string, fallback: T): Promise<T> {
  const name = backendKey(key);
  if (!name) return fallback;
  await migrateLegacyStorage();
  return enqueue(name, async () => {
    if (valueCache.has(name)) return valueCache.get(name) as T;
    try {
      const value = await fetchValue<T>(name);
      if (value === null) return fallback;
      valueCache.set(name, value);
      return value;
    } catch {
      return fallback;
    }
  });
}

export function writeValue(scope: Scope, key: string, value: unknown): Promise<boolean> {
  const name = backendKey(key);
  if (!name) return Promise.resolve(false);
  valueCache.set(name, value);
  return enqueue(name, () => putValue(name, value));
}

export function removeValue(scope: Scope, key: string): Promise<void> {
  const name = backendKey(key);
  if (!name) return Promise.resolve();
  valueCache.delete(name);
  return enqueue(name, () => deleteValue(name)).then(() => undefined);
}

function normalizeBaseUrl(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return DEFAULT_BASE_URL;
  return raw.replace(/\/+$/, "").replace(/\/chat\/completions$/, "");
}

/** 可选字符串字段：非字符串或空串统一归一为 undefined。 */
function optionalString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

/** TTS 服务商：只接受已知取值，其余丢弃。 */
function optionalTtsProvider(value: unknown): TtsProvider | undefined {
  return value === "qwen" || value === "doubao" || value === "doubao3"
    ? value
    : undefined;
}

/** ASR 服务商：只接受已知取值，其余丢弃。 */
function optionalAsrProvider(value: unknown): AsrProvider | undefined {
  return value === "qwen" || value === "doubao" ? value : undefined;
}

export async function loadConfig(): Promise<StudioConfig> {
  const stored = sessionConfig ?? (await readValue<StudioConfig | null>("local", "config", null)) ?? {};
  return {
    key: typeof stored.key === "string" ? stored.key : undefined,
    model: typeof stored.model === "string" && stored.model ? stored.model : DEFAULT_VIDEO_MODEL,
    imageModel:
      typeof stored.imageModel === "string" && stored.imageModel
        ? stored.imageModel
        : DEFAULT_IMAGE_MODEL,
    baseUrl: normalizeBaseUrl(stored.baseUrl),
    remember: Boolean(stored.remember),
    serverKey: Boolean(stored.serverKey),
    ttsKey: optionalString(stored.ttsKey),
    ttsModel: optionalString(stored.ttsModel),
    ttsVoice: optionalString(stored.ttsVoice),
    ttsProvider: optionalTtsProvider(stored.ttsProvider),
    doubaoKey: optionalString(stored.doubaoKey),
    doubaoModel: optionalString(stored.doubaoModel),
    doubaoSpeaker: optionalString(stored.doubaoSpeaker),
    doubao3Key: optionalString(stored.doubao3Key),
    doubao3Model: optionalString(stored.doubao3Model),
    doubao3Speaker: optionalString(stored.doubao3Speaker),
    asrProvider: optionalAsrProvider(stored.asrProvider),
    asrKey: optionalString(stored.asrKey),
    asrModel: optionalString(stored.asrModel),
  };
}

/** 读取用户实际写入过的配置原始值（不补默认值），用于判断哪些字段需要被服务端默认值补齐。 */
export async function loadStoredConfig(): Promise<StudioConfig | null> {
  if (sessionConfig) return sessionConfig;
  return readValue<StudioConfig | null>("local", "config", null);
}

export async function saveConfig(config: StudioConfig): Promise<boolean> {
  if (!config.remember) {
    // 未勾选「记住」：只留在内存中，并清掉后端上的历史配置。
    sessionConfig = config;
    await removeValue("local", "config");
    return true;
  }
  sessionConfig = null;
  return writeValue("local", "config", config);
}

export async function clearConfig(): Promise<void> {
  sessionConfig = null;
  await removeValue("local", "config");
}

export async function loadTos(): Promise<TosConfig> {
  const stored = sessionTos ?? {};
  return {
    bucket: typeof stored.bucket === "string" ? stored.bucket : "",
    region: typeof stored.region === "string" && stored.region ? stored.region : "cn-beijing",
    accessKey: typeof stored.accessKey === "string" ? stored.accessKey : "",
    secretKey: typeof stored.secretKey === "string" ? stored.secretKey : "",
  };
}

/** TOS 配置包含密钥，只保存在内存中，不写后端也不写浏览器。 */
export async function saveTos(config: TosConfig): Promise<boolean> {
  sessionTos = config;
  return true;
}

export async function clearTos(): Promise<void> {
  sessionTos = null;
}

/**
 * 本地视频上传结果依赖 TOS 配置，配置变更后旧 URL 不再可信。
 * 附件可用 Attachment.storageVersion 与该版本号比对来判断缓存是否过期。
 */
let videoStorageRevision = 0;

export function currentVideoStorageVersion(): number {
  return videoStorageRevision;
}

export function invalidateVideoStorage(): number {
  videoStorageRevision += 1;
  return videoStorageRevision;
}

export async function loadJobs(): Promise<VideoJob[]> {
  const stored = await readValue<unknown>("local", "jobs", []);
  if (!Array.isArray(stored)) return [];
  return stored.filter(
    (job): job is VideoJob =>
      Boolean(job) && typeof (job as VideoJob).id === "string",
  );
}

export function saveJobs(jobs: VideoJob[]): Promise<boolean> {
  return writeValue("local", "jobs", jobs);
}

export type StoredImageRecord = ImageRecord | LayersRecord;

export async function loadImageRecords(): Promise<StoredImageRecord[]> {
  const stored = await readValue<unknown>("local", "imageRecords", []);
  if (!Array.isArray(stored)) return [];
  return stored
    .filter(
      (record): record is StoredImageRecord =>
        Boolean(record) &&
        typeof (record as StoredImageRecord).id === "string" &&
        ["image", "layers"].includes((record as StoredImageRecord).kind),
    )
    .slice(0, 100);
}

export function saveImageRecords(records: StoredImageRecord[]): Promise<boolean> {
  return writeValue("local", "imageRecords", records.slice(0, 100));
}

export async function loadDraft(): Promise<string> {
  const stored = await readValue<unknown>("local", "draft", "");
  return typeof stored === "string" ? stored : "";
}

export function saveDraft(text: string): Promise<boolean> {
  return writeValue("local", "draft", text);
}

export async function loadAudioDraft(): Promise<string> {
  const stored = await readValue<unknown>("local", "audioDraft", "");
  return typeof stored === "string" ? stored : "";
}

export function saveAudioDraft(text: string): Promise<boolean> {
  return writeValue("local", "audioDraft", text);
}

/** 迁移完成标记：只是流程标记，不属于业务数据。 */
const MIGRATION_FLAG = "seedance.studio.migrated";

let migrationPromise: Promise<void> | null = null;

/**
 * 把浏览器遗留的 seedance.studio.* 一次性迁移到本机后端。
 * 幂等：后端已有值时不覆盖；后端不可达时保留遗留键并放弃本次迁移，下次启动继续尝试。
 */
export function migrateLegacyStorage(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (!migrationPromise) {
    migrationPromise = runLegacyMigration();
  }
  return migrationPromise;
}

async function runLegacyMigration(): Promise<void> {
  try {
    const storage = window.localStorage;
    if (storage.getItem(MIGRATION_FLAG)) return;

    for (const key of BACKEND_KEYS) {
      const raw = storage.getItem(STORAGE_KEYS[key]);
      if (raw === null) continue;

      let legacy: unknown;
      try {
        legacy = JSON.parse(raw);
      } catch {
        // 损坏的遗留数据直接丢弃。
        storage.removeItem(STORAGE_KEYS[key]);
        continue;
      }

      try {
        const existing = await fetchValue(key);
        if (existing === null) await putValue(key, legacy);
        storage.removeItem(STORAGE_KEYS[key]);
      } catch {
        // 后端暂不可达：保留浏览器数据，本次不写迁移标记。
        return;
      }
    }

    storage.setItem(MIGRATION_FLAG, String(Date.now()));
  } catch {
    /* localStorage 不可用或迁移异常时静默忽略，不影响主流程。 */
  }
}
