import type { Character } from "./types";

/** 按关键词搜索角色:匹配名称、物种、描述与标签,不区分大小写。 */
export function searchCharacters(characters: Character[], query: string): Character[] {
  const q = query.trim().toLowerCase();
  if (!q) return characters;
  return characters.filter((c) =>
    [c.name, c.species, c.description, ...c.tags].join(" ").toLowerCase().includes(q),
  );
}
