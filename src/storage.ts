import type { Character, ReferenceImage } from "./types";

const DB_NAME = "artvault";
const STORE = "characters";
const VERSION = 1;

/** 当前备份格式版本。旧版本备份会给出明确错误,不静默导入。 */
export const BACKUP_SCHEMA_VERSION = 1;

/** 备份文件体积上限(图片以 Data URL 存储,故放宽到 100 MB)。 */
export const MAX_BACKUP_BYTES = 100 * 1024 * 1024;
/** 单份备份允许的最大角色数。 */
export const MAX_CHARACTERS = 1000;
/** 单个角色允许的最大图片数。 */
export const MAX_IMAGES_PER_CHARACTER = 200;
/** 单个文本字段最大字符数。 */
const MAX_TEXT = 20000;
const MAX_SHORT_TEXT = 500;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export type ConflictStrategy = "overwrite" | "skip" | "reid";

export interface ImportResult {
  total: number;
  added: number;
  overwritten: number;
  skipped: number;
}

export interface BackupPreview {
  schemaVersion: number;
  exportedAt: string | null;
  total: number;
  /** 与现有角色 ID 冲突的角色名称。 */
  conflicts: string[];
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("当前浏览器不支持本地存储(IndexedDB),无法保存数据。"));
      return;
    }
    const request = indexedDB.open(DB_NAME, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("无法打开本地数据库。"));
    request.onblocked = () => reject(new Error("本地数据库正被其他标签页占用,请关闭旧标签页后重试。"));
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readText(value: unknown, label: string, max: number, allowEmpty = true): string {
  if (typeof value !== "string") throw new Error(`${label} 必须是文本。`);
  if (value.length > max) throw new Error(`${label} 过长(上限 ${max} 字符)。`);
  if (!allowEmpty && !value.trim()) throw new Error(`${label} 不能为空。`);
  return value;
}

function readDate(value: unknown, label: string): string {
  const text = readText(value, label, 64, false);
  if (Number.isNaN(Date.parse(text))) throw new Error(`${label} 不是有效的日期。`);
  return text;
}

function validateImage(value: unknown, label: string): ReferenceImage {
  if (!isRecord(value)) throw new Error(`${label} 不是有效的图片记录。`);
  const id = readText(value.id, `${label}.id`, MAX_SHORT_TEXT, false);
  const name = readText(value.name, `${label}.name`, MAX_SHORT_TEXT);
  const type = readText(value.type, `${label}.type`, MAX_SHORT_TEXT, false);
  const createdAt = readDate(value.createdAt, `${label}.createdAt`);
  const dataUrl = readText(value.dataUrl, `${label}.dataUrl`, MAX_BACKUP_BYTES, false);
  if (!/^data:image\/[a-zA-Z0-9.+-]+;base64,/.test(dataUrl)) {
    throw new Error(`${label}.dataUrl 不是有效的图片数据。`);
  }
  const note = value.note === undefined ? undefined : readText(value.note, `${label}.note`, MAX_TEXT);
  return { id, name, dataUrl, type, createdAt, ...(note !== undefined ? { note } : {}) };
}

function validateCharacter(value: unknown, label: string): Character {
  if (!isRecord(value)) throw new Error(`${label} 不是有效的角色记录。`);
  const id = readText(value.id, `${label}.id`, MAX_SHORT_TEXT, false);
  const name = readText(value.name, `${label}.name`, MAX_SHORT_TEXT, false);
  const species = readText(value.species, `${label}.species`, MAX_SHORT_TEXT);
  const description = readText(value.description, `${label}.description`, MAX_TEXT);
  const createdAt = readDate(value.createdAt, `${label}.createdAt`);
  const updatedAt = readDate(value.updatedAt, `${label}.updatedAt`);

  if (!Array.isArray(value.tags)) throw new Error(`${label}.tags 必须是列表。`);
  if (value.tags.length > 100) throw new Error(`${label}.tags 数量过多(上限 100)。`);
  const tags = value.tags.map((tag, i) => readText(tag, `${label}.tags[${i}]`, MAX_SHORT_TEXT));

  if (!Array.isArray(value.colors)) throw new Error(`${label}.colors 必须是列表。`);
  if (value.colors.length > 100) throw new Error(`${label}.colors 数量过多(上限 100)。`);
  const colors = value.colors.map((color, i) => {
    const hex = readText(color, `${label}.colors[${i}]`, 16, false);
    if (!HEX_COLOR.test(hex)) throw new Error(`${label}.colors[${i}] 不是有效的 HEX 颜色。`);
    return hex;
  });

  if (!Array.isArray(value.images)) throw new Error(`${label}.images 必须是列表。`);
  if (value.images.length > MAX_IMAGES_PER_CHARACTER) {
    throw new Error(`${label}.images 数量过多(上限 ${MAX_IMAGES_PER_CHARACTER})。`);
  }
  const images = value.images.map((img, i) => validateImage(img, `${label}.images[${i}]`));
  // 同一角色内的图片 ID 必须唯一,否则封面/排序/删除等操作会指向错误图片
  const imageIds = new Set<string>();
  images.forEach((img, i) => {
    if (imageIds.has(img.id)) throw new Error(`${label}.images[${i}] 的图片 ID 重复: ${img.id}。`);
    imageIds.add(img.id);
  });
  const coverImageId = value.coverImageId === undefined
    ? undefined
    : readText(value.coverImageId, `${label}.coverImageId`, MAX_SHORT_TEXT);
  if (coverImageId !== undefined && !images.some((img) => img.id === coverImageId)) {
    throw new Error(`${label}.coverImageId 不对应任何图片。`);
  }

  return {
    id, name, species, description, tags, colors, images, createdAt, updatedAt,
    ...(coverImageId !== undefined ? { coverImageId } : {}),
  };
}

/**
 * 解析并完整校验备份文本。任何一条记录有问题都会抛错,
 * 调用方可据此保证「要么全部导入,要么完全不动现有数据」。
 */
export function parseBackup(text: string): Character[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("备份文件不是有效的 JSON。");
  }
  if (!isRecord(parsed)) throw new Error("备份文件顶层必须是对象。");
  if (parsed.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    throw new Error(`备份版本不兼容:需要 v${BACKUP_SCHEMA_VERSION},文件为 ${String(parsed.schemaVersion ?? "缺失")}。`);
  }
  if (!Array.isArray(parsed.characters)) throw new Error("备份文件缺少 characters 列表。");
  if (parsed.characters.length > MAX_CHARACTERS) {
    throw new Error(`备份角色数量过多(上限 ${MAX_CHARACTERS})。`);
  }
  // 先整份校验,不产生任何写入
  const items = parsed.characters.map((item, i) => validateCharacter(item, `characters[${i}]`));
  // 角色 ID 是 IndexedDB 主键,重复会让覆盖/跳过统计失真并丢失角色,必须拒绝
  const characterIds = new Set<string>();
  items.forEach((item, i) => {
    if (characterIds.has(item.id)) throw new Error(`characters[${i}] 的角色 ID 重复: ${item.id}。`);
    characterIds.add(item.id);
  });
  return items;
}

export async function getCharacters(): Promise<Character[]> {
  const db = await openDb();
  try {
    return await new Promise<Character[]>((resolve, reject) => {
      const request = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
      request.onsuccess = () => resolve((request.result as Character[]).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function saveCharacter(character: Character): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(character);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error("保存已中止。"));
    });
  } finally {
    db.close();
  }
}

export async function deleteCharacter(id: string): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error("删除已中止。"));
    });
  } finally {
    db.close();
  }
}

export async function exportBackup(): Promise<void> {
  const characters = await getCharacters();
  const payload = {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    characters,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `artvault-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

/** 读取备份并预览冲突,不做任何写入。 */
export async function previewBackup(file: File): Promise<BackupPreview> {
  if (!file || typeof file.text !== "function") throw new Error("请选择一个备份文件。");
  if (typeof file.size === "number" && file.size > MAX_BACKUP_BYTES) {
    throw new Error(`备份文件过大(上限 ${Math.round(MAX_BACKUP_BYTES / 1024 / 1024)} MB)。`);
  }
  const text = await file.text();
  const items = parseBackup(text);
  let exportedAt: string | null = null;
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    exportedAt = typeof parsed.exportedAt === "string" ? parsed.exportedAt : null;
  } catch {
    // parseBackup 已确保 JSON 合法,这里仅用于读取可选元信息
  }
  const existing = await getCharacters();
  const existingIds = new Set(existing.map((c) => c.id));
  const conflicts = items.filter((c) => existingIds.has(c.id)).map((c) => c.name);
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt,
    total: items.length,
    conflicts,
  };
}

/**
 * 导入备份。先整份校验,再用单个 IndexedDB 事务批量写入。
 * strategy: overwrite=覆盖同 ID / skip=跳过同 ID / reid=同 ID 生成新 ID 保留两份。
 */
export async function importBackup(
  file: File,
  strategy: ConflictStrategy = "overwrite",
): Promise<ImportResult> {
  if (!file || typeof file.text !== "function") throw new Error("请选择一个备份文件。");
  if (typeof file.size === "number" && file.size > MAX_BACKUP_BYTES) {
    throw new Error(`备份文件过大(上限 ${Math.round(MAX_BACKUP_BYTES / 1024 / 1024)} MB)。`);
  }
  // 步骤 1:整份预校验,失败时现有数据完全不变
  const items = parseBackup(await file.text());

  // 步骤 2:单个 readwrite 事务完成所有写入,失败整体回滚
  const db = await openDb();
  try {
    return await new Promise<ImportResult>((resolve, reject) => {
      const result: ImportResult = { total: items.length, added: 0, overwritten: 0, skipped: 0 };
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      const getAll = store.getAll();

      getAll.onerror = () => reject(getAll.error ?? new Error("读取现有角色失败。"));
      getAll.onsuccess = () => {
        try {
          const existingIds = new Set((getAll.result as Character[]).map((c) => c.id));
          for (const item of items) {
            if (existingIds.has(item.id)) {
              if (strategy === "skip") {
                result.skipped += 1;
                continue;
              }
              if (strategy === "reid") {
                const fresh: Character = { ...item, id: crypto.randomUUID() };
                store.put(fresh);
                result.added += 1;
                continue;
              }
              store.put(item);
              result.overwritten += 1;
            } else {
              store.put(item);
              result.added += 1;
            }
          }
        } catch (e) {
          // 循环中的同步异常(如 crypto.randomUUID 不可用)必须显式中止事务,
          // 否则已入队的 put 会留下半截数据。abort 会回滚本次事务全部写入。
          try { tx.abort(); } catch { /* 事务可能已结束 */ }
          reject(e instanceof Error ? e : new Error("导入失败。"));
        }
      };
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error ?? new Error("导入失败。"));
      tx.onabort = () => reject(tx.error ?? new Error("导入已回滚,现有数据未改变。"));
    });
  } finally {
    db.close();
  }
}
