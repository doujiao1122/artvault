/**
 * 从 RGBA 像素数组中量化出主色。
 * 纯函数,便于测试:每 4 像素采样一次,忽略半透明像素,量化到 32 级色阶。
 */
export function quantizeFromPixels(data: Uint8ClampedArray | Uint8Array, count = 5): string[] {
  const buckets = new Map<string, number>();
  for (let i = 0; i < data.length; i += 16) {
    if (data[i + 3] < 180) continue; // 跳过透明/半透明像素
    const r = Math.round(data[i] / 32) * 32;
    const g = Math.round(data[i + 1] / 32) * 32;
    const b = Math.round(data[i + 2] / 32) * 32;
    const hex = `#${[r, g, b].map((v) => Math.min(255, v).toString(16).padStart(2, "0")).join("")}`;
    buckets.set(hex, (buckets.get(hex) ?? 0) + 1);
  }
  return [...buckets.entries()].sort((a, b) => b[1] - a[1]).slice(0, count).map(([hex]) => hex);
}

/** 从图片文件提取主色板。依赖浏览器 Image/Canvas,故实际取色逻辑在 quantizeFromPixels 中单测。 */
export async function extractPalette(file: File, count = 5): Promise<string[]> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    const size = 80;
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Canvas is unavailable.");
    context.drawImage(image, 0, 0, size, size);
    const { data } = context.getImageData(0, 0, size, size);
    return quantizeFromPixels(data, count);
  } finally {
    URL.revokeObjectURL(url);
  }
}
