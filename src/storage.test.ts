import { beforeEach, describe, expect, it } from "vitest";
import "fake-indexeddb/auto";
import {
  BACKUP_SCHEMA_VERSION,
  MAX_BACKUP_BYTES,
  getCharacters,
  importBackup,
  parseBackup,
  previewBackup,
  saveCharacter,
} from "./storage";
import type { Character } from "./types";

function makeCharacter(id: string, name = "Test"): Character {
  return {
    id,
    name,
    species: "wolf",
    description: "a test character",
    tags: ["oc", "ref"],
    colors: ["#aabbcc"],
    images: [{
      id: `img-${id}`,
      name: "ref.png",
      dataUrl: "data:image/png;base64,iVBORw0KGgo=",
      type: "image/png",
      createdAt: new Date().toISOString(),
    }],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function backupFile(characters: unknown[], schemaVersion: unknown = BACKUP_SCHEMA_VERSION): File {
  const text = JSON.stringify({ schemaVersion, exportedAt: new Date().toISOString(), characters });
  return new File([text], "backup.json", { type: "application/json" });
}

beforeEach(async () => {
  // 每个用例前清空 object store,保证测试互不干扰
  const { deleteCharacter } = await import("./storage");
  const list = await getCharacters();
  for (const c of list) await deleteCharacter(c.id);
});

describe("parseBackup — 严格校验", () => {
  it("接受合法备份", () => {
    const items = parseBackup(JSON.stringify({ schemaVersion: 1, characters: [makeCharacter("a")] }));
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe("Test");
  });

  it("拒绝无效 JSON", () => {
    expect(() => parseBackup("not json")).toThrow(/JSON/);
  });

  it("拒绝错误或缺失的 schemaVersion", () => {
    expect(() => parseBackup(JSON.stringify({ schemaVersion: 99, characters: [] }))).toThrow(/版本不兼容/);
    expect(() => parseBackup(JSON.stringify({ characters: [] }))).toThrow(/版本不兼容/);
  });

  it("拒绝缺失 characters 列表", () => {
    expect(() => parseBackup(JSON.stringify({ schemaVersion: 1 }))).toThrow(/characters/);
  });

  it("拒绝字段类型错误的角色", () => {
    const bad = { ...makeCharacter("a"), tags: "not-array" };
    expect(() => parseBackup(JSON.stringify({ schemaVersion: 1, characters: [bad] }))).toThrow(/tags/);
  });

  it("拒绝非法 HEX 颜色", () => {
    const bad = { ...makeCharacter("a"), colors: ["red"] };
    expect(() => parseBackup(JSON.stringify({ schemaVersion: 1, characters: [bad] }))).toThrow(/HEX/);
  });

  it("拒绝非法图片 Data URL", () => {
    const c = makeCharacter("a");
    c.images[0].dataUrl = "javascript:alert(1)";
    expect(() => parseBackup(JSON.stringify({ schemaVersion: 1, characters: [c] }))).toThrow(/dataUrl/);
  });

  it("拒绝过多角色", () => {
    const many = Array.from({ length: 1001 }, (_, i) => makeCharacter(`c-${i}`));
    expect(() => parseBackup(JSON.stringify({ schemaVersion: 1, characters: many }))).toThrow(/上限/);
  });
});

describe("importBackup — 原子事务与冲突策略", () => {
  it("导入全部合法记录", async () => {
    const result = await importBackup(backupFile([makeCharacter("a"), makeCharacter("b")]));
    expect(result).toEqual({ total: 2, added: 2, overwritten: 0, skipped: 0 });
    expect(await getCharacters()).toHaveLength(2);
  });

  it("整份校验:含一条无效记录时全部回滚,不写入任何数据", async () => {
    const bad = { ...makeCharacter("bad"), colors: ["invalid"] };
    await expect(importBackup(backupFile([makeCharacter("good"), bad]))).rejects.toThrow(/HEX/);
    expect(await getCharacters()).toHaveLength(0);
  });

  it("overwrite 策略:同 ID 覆盖现有角色", async () => {
    await saveCharacter(makeCharacter("a", "Original"));
    const result = await importBackup(backupFile([makeCharacter("a", "Updated")]), "overwrite");
    expect(result.overwritten).toBe(1);
    const list = await getCharacters();
    expect(list).toHaveLength(1);
    expect(list[0].name).toBe("Updated");
  });

  it("skip 策略:跳过同 ID,保留现有角色", async () => {
    await saveCharacter(makeCharacter("a", "Original"));
    const result = await importBackup(backupFile([makeCharacter("a", "Updated")]), "skip");
    expect(result.skipped).toBe(1);
    const list = await getCharacters();
    expect(list).toHaveLength(1);
    expect(list[0].name).toBe("Original");
  });

  it("reid 策略:同 ID 生成新 ID 保留两份", async () => {
    await saveCharacter(makeCharacter("a", "Original"));
    const result = await importBackup(backupFile([makeCharacter("a", "Copy")]), "reid");
    expect(result.added).toBe(1);
    const list = await getCharacters();
    expect(list).toHaveLength(2);
    expect(list.map((c) => c.name).sort()).toEqual(["Copy", "Original"]);
  });

  it("拒绝超大备份文件", async () => {
    const huge = new File([new Uint8Array(MAX_BACKUP_BYTES + 1)], "huge.json");
    await expect(importBackup(huge)).rejects.toThrow(/过大/);
  });
});

describe("previewBackup — 写入前预览", () => {
  it("列出会冲突的角色名称", async () => {
    await saveCharacter(makeCharacter("a", "Existing Name"));
    const preview = await previewBackup(backupFile([makeCharacter("a", "Existing Name")]));
    expect(preview.total).toBe(1);
    expect(preview.conflicts).toEqual(["Existing Name"]);
  });

  it("预览不会写入任何数据", async () => {
    await previewBackup(backupFile([makeCharacter("x")]));
    expect(await getCharacters()).toHaveLength(0);
  });
});
