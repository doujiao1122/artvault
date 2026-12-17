import { describe, expect, it } from "vitest";
import { getCoverImage, moveDown, moveUp, removeImage, setImageNote, toggleCover } from "./imageOps";
import type { Character, ReferenceImage } from "./types";

function img(id: string): ReferenceImage {
  return { id, name: `${id}.png`, dataUrl: "data:image/png;base64,AAA", type: "image/png", createdAt: "2026-01-01T00:00:00.000Z" };
}

function character(images: ReferenceImage[], coverImageId?: string): Character {
  return {
    id: "c1", name: "Test", species: "", description: "", tags: [], colors: [], images,
    createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
    ...(coverImageId ? { coverImageId } : {}),
  };
}

describe("getCoverImage", () => {
  it("无图片返回 null", () => {
    expect(getCoverImage(character([]))).toBeNull();
  });
  it("默认用第一张", () => {
    expect(getCoverImage(character([img("a"), img("b")]))?.id).toBe("a");
  });
  it("优先使用 coverImageId", () => {
    expect(getCoverImage(character([img("a"), img("b")], "b"))?.id).toBe("b");
  });
  it("coverImageId 失效时回退第一张", () => {
    expect(getCoverImage(character([img("a"), img("b")], "missing"))?.id).toBe("a");
  });
});

describe("排序", () => {
  it("上移图片", () => {
    const result = moveUp([img("a"), img("b"), img("c")], "c");
    expect(result.map((i) => i.id)).toEqual(["a", "c", "b"]);
  });
  it("下移图片", () => {
    const result = moveDown([img("a"), img("b"), img("c")], "a");
    expect(result.map((i) => i.id)).toEqual(["b", "a", "c"]);
  });
  it("首张不能再上移,末张不能再下移", () => {
    const images = [img("a"), img("b")];
    expect(moveUp(images, "a")).toBe(images);
    expect(moveDown(images, "b")).toBe(images);
  });
  it("不修改原数组", () => {
    const images = [img("a"), img("b")];
    moveUp(images, "b");
    expect(images.map((i) => i.id)).toEqual(["a", "b"]);
  });
});

describe("封面与备注", () => {
  it("设置封面", () => {
    expect(toggleCover(character([img("a"), img("b")]), "b").coverImageId).toBe("b");
  });
  it("再次点击当前封面取消", () => {
    expect(toggleCover(character([img("a"), img("b")], "b"), "b").coverImageId).toBeUndefined();
  });
  it("更新备注只影响目标图片", () => {
    const result = setImageNote([img("a"), img("b")], "a", "front view");
    expect(result[0].note).toBe("front view");
    expect(result[1].note).toBeUndefined();
  });
});

describe("删除图片", () => {
  it("删除普通图片", () => {
    const result = removeImage(character([img("a"), img("b")], "a"), "b");
    expect(result.images.map((i) => i.id)).toEqual(["a"]);
    expect(result.coverImageId).toBe("a");
  });
  it("删除封面时清除 coverImageId", () => {
    const result = removeImage(character([img("a"), img("b")], "a"), "a");
    expect(result.coverImageId).toBeUndefined();
    expect(result.images.map((i) => i.id)).toEqual(["b"]);
  });
});
