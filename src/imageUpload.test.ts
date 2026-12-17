import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ALLOWED_IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  MAX_IMAGES_PER_CHARACTER,
  checkImageFile,
  describeStorageError,
  processImageFiles,
  verifyImageDecode,
} from "./imageUpload";

function makeFile(name: string, type: string, size = 100): File {
  const file = new File(["x"], name, { type });
  // Node 环境无法直接指定 File.size,用 defineProperty 覆盖
  Object.defineProperty(file, "size", { value: size });
  return file;
}

/** 模拟浏览器 Image:src 赋值后异步触发 onload。behavior 控制解码结果。 */
function stubImage(behavior: "ok" | "error" | "zero-size" = "ok", w = 100, h = 80) {
  class MockImage {
    naturalWidth = behavior === "zero-size" ? 0 : w;
    naturalHeight = behavior === "zero-size" ? 0 : h;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(_value: string) {
      queueMicrotask(() => {
        if (behavior === "error") this.onerror?.();
        else this.onload?.();
      });
    }
  }
  vi.stubGlobal("Image", MockImage);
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
    stubImage("ok");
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
    stubImage("ok");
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

describe("verifyImageDecode — 真实解码验证", () => {
  it("成功解码返回真实尺寸", async () => {
    stubImage("ok", 640, 480);
    await expect(verifyImageDecode("data:image/png;base64,AAAA")).resolves.toEqual({ width: 640, height: 480 });
  });

  it("解码失败(onerror)被拒绝,即使 Data URL 前缀合法", async () => {
    stubImage("error");
    await expect(verifyImageDecode("data:image/png;base64,FAKE")).rejects.toThrow(/解码失败/);
  });

  it("尺寸为 0 的损坏图片被拒绝", async () => {
    stubImage("zero-size");
    await expect(verifyImageDecode("data:image/jpeg;base64,AAAA")).rejects.toThrow(/尺寸为 0/);
  });

  it("无 Image 环境(如 SSR/Node)被明确拒绝", async () => {
    vi.stubGlobal("Image", undefined);
    await expect(verifyImageDecode("data:image/png;base64,AAAA")).rejects.toThrow(/无法解码/);
  });

  it("伪造 MIME 的图片即使前缀合法,解码失败也不进入 additions", async () => {
    stubImage("error");
    class MockReader {
      result: string | ArrayBuffer | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL(file: File) {
        // 前缀看似合法,内容其实无法解码
        this.result = `data:${file.type};base64,FAKE`;
        this.onload?.();
      }
    }
    vi.stubGlobal("FileReader", MockReader);
    const result = await processImageFiles([makeFile("fake.png", "image/png")], 0, () => "id");
    expect(result.additions).toHaveLength(0);
    expect(result.errors[0]).toMatch(/解码失败/);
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
