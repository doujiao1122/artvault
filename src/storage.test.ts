import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

afterEach(() => {
  vi.unstubAllGlobals();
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

  it("拒绝重复的角色 ID", () => {
    const dup = [makeCharacter("same", "First"), makeCharacter("same", "Second")];
    expect(() => parseBackup(JSON.stringify({ schemaVersion: 1, characters: dup }))).toThrow(/角色 ID 重复/);
  });

  it("允许不同角色 ID(不误报)", () => {
    const ok = [makeCharacter("a"), makeCharacter("b"), makeCharacter("c")];
    expect(parseBackup(JSON.stringify({ schemaVersion: 1, characters: ok }))).toHaveLength(3);
  });

  it("拒绝同一角色内重复的图片 ID", () => {
    const c = makeCharacter("a");
    c.images.push({ ...c.images[0], name: "copy.png" }); // 相同 id
    expect(() => parseBackup(JSON.stringify({ schemaVersion: 1, characters: [c] }))).toThrow(/图片 ID 重复/);
  });

  it("允许不同图片 ID 的多张图片(不误报)", () => {
    const c = makeCharacter("a");
    c.images.push({ ...c.images[0], id: "img-second" });
    expect(parseBackup(JSON.stringify({ schemaVersion: 1, characters: [c] }))[0].images).toHaveLength(2);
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

  it("混合统计:新增/覆盖/跳过分别精确计数", async () => {
    await saveCharacter(makeCharacter("a", "Old A"));
    await saveCharacter(makeCharacter("b", "Old B"));
    // c 是新增,a 冲突(覆盖),b 冲突(跳过需另一策略,这里用 overwrite 验证两类)
    const result = await importBackup(backupFile([
      makeCharacter("c", "New C"),
      makeCharacter("a", "New A"),
    ]), "overwrite");
    expect(result).toEqual({ total: 2, added: 1, overwritten: 1, skipped: 0 });
    const list = await getCharacters();
    expect(list).toHaveLength(3);
    expect(list.find(x => x.id === "a")?.name).toBe("New A");
    expect(list.find(x => x.id === "c")?.name).toBe("New C");
  });

  it("skip 混合统计:新增计入 added,冲突计入 skipped", async () => {
    await saveCharacter(makeCharacter("a", "Old A"));
    const result = await importBackup(backupFile([
      makeCharacter("a", "New A"),
      makeCharacter("d", "New D"),
    ]), "skip");
    expect(result).toEqual({ total: 2, added: 1, overwritten: 0, skipped: 1 });
    expect((await getCharacters()).find(x => x.id === "a")?.name).toBe("Old A");
  });

  it("reid 混合统计:冲突角色以新 ID 新增,原角色保留", async () => {
    await saveCharacter(makeCharacter("a", "Original"));
    const result = await importBackup(backupFile([makeCharacter("a", "Copy")]), "reid");
    expect(result).toEqual({ total: 1, added: 1, overwritten: 0, skipped: 0 });
    const list = await getCharacters();
    expect(list).toHaveLength(2);
    expect(list.find(x => x.id === "a")?.name).toBe("Original");
    expect(list.some(x => x.id !== "a" && x.name === "Copy")).toBe(true);
  });

  it("异常回滚:写入中途出错时整体回滚,不留半截数据", async () => {
    await saveCharacter(makeCharacter("keep", "Keep Me"));
    await saveCharacter(makeCharacter("keep2", "Keep Me Too"));
    // 两条备份都与现有 ID 冲突 → reid 都会调用 randomUUID。
    // 让第二次调用抛错:第一条已 put 入队,abort 必须把它一并回滚。
    let calls = 0;
    vi.stubGlobal("crypto", {
      randomUUID: () => {
        calls += 1;
        if (calls > 1) throw new Error("模拟生成 ID 失败");
        return `new-id-${calls}`;
      },
    });
    const backup = backupFile([
      makeCharacter("keep", "Overwritten A"),
      makeCharacter("keep2", "Overwritten B"),
    ]);
    await expect(importBackup(backup, "reid")).rejects.toThrow(/生成 ID 失败/);
    // 事务回滚后仍是原来的两条,名称未被改写,也没有多出 new-id 记录
    const list = await getCharacters();
    expect(list).toHaveLength(2);
    expect(list.find(x => x.id === "keep")?.name).toBe("Keep Me");
    expect(list.find(x => x.id === "keep2")?.name).toBe("Keep Me Too");
    expect(list.some(x => x.id.startsWith("new-id"))).toBe(false);
  });

  it("备份含重复角色 ID 时导入被拒且完全不写入", async () => {
    await saveCharacter(makeCharacter("origin", "Origin"));
    const dup = [makeCharacter("dup", "One"), makeCharacter("dup", "Two")];
    await expect(importBackup(backupFile(dup))).rejects.toThrow(/角色 ID 重复/);
    const list = await getCharacters();
    expect(list).toHaveLength(1);
    expect(list[0].name).toBe("Origin");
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
