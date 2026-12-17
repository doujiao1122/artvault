import { describe, expect, it } from "vitest";
import { searchCharacters } from "./search";
import type { Character } from "./types";

function character(id: string, name: string, species: string, description: string, tags: string[]): Character {
  return {
    id, name, species, description, tags,
    colors: [], images: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

const library: Character[] = [
  character("1", "Moonlight", "Wolf", "A shy moon wolf", ["oc", "blue-eyes"]),
  character("2", "Ember", "Dragon", "Likes warm places", ["main-oc", "red"]),
  character("3", "Sakura", "Fox", "A gentle spirit", ["reference"]),
];

describe("searchCharacters", () => {
  it("空关键词返回全部", () => {
    expect(searchCharacters(library, "")).toHaveLength(3);
    expect(searchCharacters(library, "   ")).toHaveLength(3);
  });

  it("按名称搜索且不区分大小写", () => {
    expect(searchCharacters(library, "moon").map((c) => c.id)).toEqual(["1"]);
    expect(searchCharacters(library, "MOONLIGHT").map((c) => c.id)).toEqual(["1"]);
  });

  it("按描述搜索", () => {
    expect(searchCharacters(library, "warm places").map((c) => c.id)).toEqual(["2"]);
  });

  it("按标签搜索", () => {
    expect(searchCharacters(library, "main-oc").map((c) => c.id)).toEqual(["2"]);
    expect(searchCharacters(library, "reference").map((c) => c.id)).toEqual(["3"]);
  });

  it("按物种搜索", () => {
    expect(searchCharacters(library, "dragon").map((c) => c.id)).toEqual(["2"]);
  });

  it("无匹配返回空数组", () => {
    expect(searchCharacters(library, "nonexistent")).toEqual([]);
  });
});
