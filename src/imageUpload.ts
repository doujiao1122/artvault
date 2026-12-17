import type { ReferenceImage } from "./types";

/** 允许的图片 MIME 类型。 */
export const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
/** 单张图片体积上限(15 MB)。 */
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
/** 单个角色允许的图片数量上限。 */
export const MAX_IMAGES_PER_CHARACTER = 200;

/** 当 file.type 为空时,按扩展名推断 MIME。 */
function inferType(name: string): string {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  const map: Record<string, string> = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    gif: "image/gif",
  };
  return map[ext] ?? "";
}

export interface FileCheck {
  ok: boolean;
  reason?: string;
  type?: string;
}

/** 校验单个文件:类型、大小。不读取内容,可在 UI 层快速反馈。 */
export function checkImageFile(file: File, currentCount: number): FileCheck {
  const type = file.type || inferType(file.name);
  if (!ALLOWED_IMAGE_TYPES.includes(type as (typeof ALLOWED_IMAGE_TYPES)[number])) {
    return { ok: false, reason: `"${file.name}" 不是支持的图片格式(PNG/JPG/WebP/GIF)。` };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return { ok: false, reason: `"${file.name}" 超过单张 ${Math.round(MAX_IMAGE_BYTES / 1024 / 1024)} MB 上限。` };
  }
  if (currentCount >= MAX_IMAGES_PER_CHARACTER) {
    return { ok: false, reason: `单个角色最多 ${MAX_IMAGES_PER_CHARACTER} 张图片。` };
  }
  return { ok: true, type };
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      // 二次确认读出的确实是图片数据,避免伪造 MIME 的文件混入
      if (!/^data:image\/[a-zA-Z0-9.+-]+;base64,/.test(result)) {
        reject(new Error(`"${file.name}" 读取结果不是有效的图片数据。`));
        return;
      }
      resolve(result);
    };
    reader.onerror = () => reject(new Error(`"${file.name}" 读取失败。`));
    reader.readAsDataURL(file);
  });
}

/**
 * 用浏览器 Image 对象真正解码 Data URL,确认它确实是一张可渲染的图片。
 * 只靠 MIME 与 Data URL 前缀不够——伪造文件也可能带合法前缀。
 * onload 且 naturalWidth/Height 均 > 0 才视为有效;否则拒绝。
 */
export function verifyImageDecode(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    if (typeof Image === "undefined") {
      reject(new Error("当前环境无法解码图片。"));
      return;
    }
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
        reject(new Error("图片内容无效(尺寸为 0)。"));
        return;
      }
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => reject(new Error("图片解码失败,文件可能已损坏或并非真实图片。"));
    img.src = dataUrl;
  });
}

export interface ProcessResult {
  additions: ReferenceImage[];
  errors: string[];
}

/**
 * 批量处理选中的图片。每个文件独立校验与读取:
 * 单个失败不影响其他文件,失败原因汇总返回。
 * 调用方只应把 additions 写入角色,实现「失败文件不部分写入」。
 */
export async function processImageFiles(
  files: FileList | File[],
  currentCount: number,
  makeId: () => string,
): Promise<ProcessResult> {
  const additions: ReferenceImage[] = [];
  const errors: string[] = [];
  let count = currentCount;

  for (const file of Array.from(files)) {
    const check = checkImageFile(file, count);
    if (!check.ok) {
      errors.push(check.reason ?? `"${file.name}" 未通过检查。`);
      continue;
    }
    try {
      const dataUrl = await readAsDataUrl(file);
      // 真实解码:伪造 MIME / Data URL 前缀的文件会在此被拦下
      await verifyImageDecode(dataUrl);
      additions.push({
        id: makeId(),
        name: file.name,
        dataUrl,
        type: check.type ?? file.type,
        createdAt: new Date().toISOString(),
      });
      count += 1;
    } catch (e) {
      errors.push(e instanceof Error ? e.message : `"${file.name}" 处理失败。`);
    }
  }
  return { additions, errors };
}

/** 把 IndexedDB 写入异常转成用户可理解的错误信息。 */
export function describeStorageError(e: unknown): string {
  if (e instanceof Error && (e.name === "QuotaExceededError" || /quota/i.test(e.message))) {
    return "浏览器存储空间不足,无法保存。请删除部分图片或导出备份后清理,再重试。";
  }
  return e instanceof Error ? e.message : "保存失败,请重试。";
}
