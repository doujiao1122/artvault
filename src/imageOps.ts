import type { Character, ReferenceImage } from "./types";

/** 取封面图:优先 coverImageId,否则第一张。 */
export function getCoverImage(character: Character): ReferenceImage | null {
  if (!character.images.length) return null;
  if (character.coverImageId) {
    const cover = character.images.find((img) => img.id === character.coverImageId);
    if (cover) return cover;
  }
  return character.images[0];
}

/** 交换两元素位置,返回新数组(不修改原数组)。 */
export function moveImage(images: ReferenceImage[], from: number, to: number): ReferenceImage[] {
  if (from < 0 || to < 0 || from >= images.length || to >= images.length || from === to) return images;
  const next = [...images];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/** 把图片上移一位。 */
export function moveUp(images: ReferenceImage[], id: string): ReferenceImage[] {
  const i = images.findIndex((img) => img.id === id);
  return i > 0 ? moveImage(images, i, i - 1) : images;
}

/** 把图片下移一位。 */
export function moveDown(images: ReferenceImage[], id: string): ReferenceImage[] {
  const i = images.findIndex((img) => img.id === id);
  return i >= 0 && i < images.length - 1 ? moveImage(images, i, i + 1) : images;
}

/** 设置/取消封面。再次点击当前封面会取消(回退到第一张)。 */
export function toggleCover(character: Character, imageId: string): Character {
  const nextCover = character.coverImageId === imageId ? undefined : imageId;
  return { ...character, coverImageId: nextCover };
}

/** 更新图片备注。 */
export function setImageNote(images: ReferenceImage[], id: string, note: string): ReferenceImage[] {
  return images.map((img) => (img.id === id ? { ...img, note } : img));
}

/** 删除图片;若删除的是封面,清除 coverImageId 回退到第一张。 */
export function removeImage(character: Character, id: string): Character {
  const images = character.images.filter((img) => img.id !== id);
  // 先剔除原有 coverImageId,再按需写回,避免删除封面时残留旧值
  const { coverImageId: _old, ...rest } = character;
  const coverImageId = character.coverImageId === id ? undefined : character.coverImageId;
  return { ...rest, images, ...(coverImageId ? { coverImageId } : {}) };
}
