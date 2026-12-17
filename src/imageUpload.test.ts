import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ALLOWED_IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  MAX_IMAGES_PER_CHARACTER,
  checkImageFile,
  describeStorageError,
  processImageFiles,
} from "./imageUpload";

function makeFile(name: string, type: string, size = 100): File {
  const file = new File(["x"], name, { type });
  // Node 环境无法直接指定 File.size,用 defineProperty 覆盖
  Object.defineProperty(file, "size", { value: size });
  return file;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("checkImageFile — 类型与体积校验", () => {
  it("接受所有白名单 MIME", () => {
    for (const type of ALLOWED_IMAGE_TYPES) {
      expect(checkImageFile(makeFile("a.img", type), 0).ok).toBe(true);
    }
  });

  it("按扩展名推断空 MIME 的 PNG", () => {
    const result = checkImageFile(makeFile("photo.png", ""), 0);
    expect(result.ok).toBe(true);
    expect(result.type).toBe("image/png");
  });

  it("拒绝不支持的格式", () => {
    const result = checkImageFile(makeFile("doc.pdf", "application/pdf"), 0);
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/支持的图片格式/);
  });

  it("拒绝超过单张体积上限的文件", () => {
    const result = checkImageFile(makeFile("big.png", "image/png", MAX_IMAGE_BYTES + 1), 0);
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/上限/);
  });

  it("拒绝超过数量上限", () => {
    const result = checkImageFile(makeFile("a.png", "image/png"), MAX_IMAGES_PER_CHARACTER);
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/最多/);
  });
});

describe("processImageFiles — 批量处理与失败隔离", () => {
  it("有效文件进入 additions,无效文件进入 errors,互不干扰", async () => {
    // 模拟 FileReader:成功读取为 data URL
    class MockReader {
      result: string | ArrayBuffer | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataUrl() {}
      // vitest 中 readAsDataURL 会被调用
      readAsDataURL(file: File) {
        this.result = `data:${file.type || "image/png"};base64,AAAA`;
        this.onload?.();
      }
    }
    vi.stubGlobal("FileReader", MockReader);

    const good = makeFile("good.png", "image/png");
    const bad = makeFile("bad.txt", "text/plain");
    const result = await processImageFiles([good, bad], 0, () => "id");

    expect(result.additions).toHaveLength(1);
    expect(result.additions[0].name).toBe("good.png");
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatch(/支持的图片格式/);
  });

  it("读取失败的文件不会进入 additions", async () => {
    class FailingReader {
      result: string | ArrayBuffer | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL() { this.onerror?.(); }
    }
    vi.stubGlobal("FileReader", FailingReader);

    const file = makeFile("broken.png", "image/png");
    const result = await processImageFiles([file], 0, () => "id");
    expect(result.additions).toHaveLength(0);
    expect(result.errors[0]).toMatch(/读取失败/);
  });
});

describe("describeStorageError", () => {
  it("把配额溢出转成可理解提示", () => {
    const err = new Error("write failed");
    err.name = "QuotaExceededError";
    expect(describeStorageError(err)).toMatch(/空间不足/);
  });

  it("普通错误原样返回信息", () => {
    expect(describeStorageError(new Error("boom"))).toBe("boom");
  });
});
