import { describe, expect, it } from "vitest";
import { extractPalette, quantizeFromPixels } from "./color";

/**
 * 量化器每 16 字节采样一次(每 4 个像素取第 1 个)。
 * 每个样本构造为一个 4 像素块,首像素是目标颜色,其余填充透明。
 */
function blocks(...samples: Array<[number, number, number, number]>): Uint8ClampedArray {
  const arr: number[] = [];
  for (const [r, g, b, a] of samples) {
    arr.push(r, g, b, a); // 被采样的像素
    arr.push(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0); // 另外 3 个像素,不采样
  }
  return new Uint8ClampedArray(arr);
}

describe("quantizeFromPixels — 取色量化", () => {
  it("提取主要颜色", () => {
    expect(quantizeFromPixels(blocks([255, 0, 0, 255]), 5)).toEqual(["#ff0000"]);
  });

  it("按出现频率排序", () => {
    // 3 个蓝块 + 1 个绿块,蓝色应排前
    const data = blocks([0, 0, 255, 255], [0, 0, 255, 255], [0, 0, 255, 255], [0, 255, 0, 255]);
    const result = quantizeFromPixels(data, 5);
    expect(result[0]).toBe("#0000ff");
    expect(result).toContain("#00ff00");
  });

  it("跳过透明像素", () => {
    // 1 个透明红(忽略)+ 1 个不透明绿
    const data = blocks([255, 0, 0, 0], [0, 255, 0, 255]);
    expect(quantizeFromPixels(data, 5)).toEqual(["#00ff00"]);
  });

  it("空数据返回空数组", () => {
    expect(quantizeFromPixels(new Uint8ClampedArray(), 5)).toEqual([]);
  });

  it("遵守返回数量上限", () => {
    const data = blocks(
      [255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255], [255, 255, 0, 255],
    );
    expect(quantizeFromPixels(data, 2)).toHaveLength(2);
  });
});

describe("extractPalette", () => {
  it("导出可调用的取色函数", () => {
    expect(typeof extractPalette).toBe("function");
  });
});
