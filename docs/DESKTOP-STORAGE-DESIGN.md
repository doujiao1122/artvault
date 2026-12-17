# ArtVault 桌面端存储方案(技术方案)

> 状态:**方案设计,尚未实现**
> 版本:2026-12-17
> 对应路线图:Task 5(桌面端存储方案)
> 适用范围:Web(浏览器)/ Windows 桌面端(Tauri 2)

---

## 1. 现状分析

### 1.1 当前数据层

| 项目 | 现状 |
|---|---|
| 前端 | React 18 + TypeScript + Vite 6 |
| 存储 | 浏览器 IndexedDB,`artvault` 库,`characters` store |
| 数据结构 | `Character`(含 `images[]`,图片以 Data URL 字符串内联) |
| 备份 | 导出/导入 JSON,内嵌图片 Data URL |
| Tauri 工程 | `src-tauri/` 仅有默认 `run()`,无任何插件或自定义命令 |
| Tauri 配置 | `csp: null`,未启用任何 FS/SQL 插件 |

**结论**:桌面端目前只是把 Web 页面套进窗口,数据仍走浏览器 IndexedDB。不能宣传为"原生文件管理"。

### 1.2 核心问题

1. 图片以 Base64 Data URL 存进 IndexedDB,体积膨胀约 33%,且大图会迅速耗尽浏览器配额。
2. Web 与桌面共用一套 IndexedDB,桌面端无法直接访问用户文件系统。
3. 数据层函数(`storage.ts`)被 UI 直接 import,两端无法切换实现。
4. 备份 JSON 内嵌图片,文件可能达到数百 MB。

---

## 2. 设计目标

1. **统一抽象**:UI 只依赖 `StorageRepository` 接口,不关心底层是 IndexedDB 还是 SQLite。
2. **本地优先不变**:无账号、无默认云上传,数据默认留在设备。
3. **桌面端原生**:元数据用 SQLite,原始图片以文件形式存应用数据目录。
4. **可迁移**:Web 数据可导入桌面端,备份格式向后兼容。
5. **渐进落地**:先抽象接口(Web 仍用 IndexedDB),再补桌面实现,不动 UI 业务逻辑。

---

## 3. 统一存储抽象

```ts
// src/storage/repository.ts(建议新增)
export interface StorageRepository {
  listCharacters(): Promise<Character[]>;
  getCharacter(id: string): Promise<Character | null>;
  saveCharacter(character: Character): Promise<void>;
  deleteCharacter(id: string): Promise<void>;
  exportBackup(): Promise<BackupFile>;
  importBackup(file: BackupFile, strategy: ConflictStrategy): Promise<ImportResult>;
}

export interface BackupFile {
  schemaVersion: number;
  exportedAt: string;
  characters: Character[];
}
```

- Web 实现:`IndexedDbRepository`(封装现有 `storage.ts`)。
- 桌面实现:`TauriRepository`(调用 Rust 命令)。
- 运行时选择:检测 `window.__TAURI_INTERNALS__`,注入对应实现(依赖注入,UI 不感知)。

**迁移策略**:保留现有 `storage.ts` 导出为 Web 实现的门面,逐步把 UI 调用改为 `repository` 实例,避免一次性重写。

---

## 4. 桌面端数据布局

### 4.1 目录结构(按 OS 约定)

```
<app-data-dir>/                       # Tauri app_data_dir
├── artvault.sqlite                   # 元数据
└── images/
    ├── <character-id>/
    │   ├── <image-id>.png
    │   └── <image-id>.jpg
```

- Windows:`%APPDATA%\app.artvault.desktop\`
- 路径由 Tauri `app_data_dir()` 获取,**不硬编码**。

### 4.2 SQLite 表设计

```sql
CREATE TABLE characters (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  species TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',        -- JSON 数组
  colors TEXT NOT NULL DEFAULT '[]',      -- JSON 数组
  cover_image_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE images (
  id TEXT PRIMARY KEY,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  file_name TEXT NOT NULL,                -- 相对 images/<character-id>/ 的文件名
  mime TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  width INTEGER,
  height INTEGER,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_images_character ON images(character_id);
```

- 图片**文件**存原图,不在 SQLite 存 Blob(避免数据库膨胀、便于外部备份)。
- `ReferenceImage.dataUrl` 在桌面端由 `file://` 协议或 Tauri asset 协议按需加载,不再内联。

### 4.3 Tauri 命令(规划,非现状)

| 命令 | 职责 |
|---|---|
| `db_list_characters` | 读取角色列表(不含图片数据) |
| `db_save_character` | 事务写入角色 + 图片元数据 |
| `db_delete_character` | 删除元数据并级联删除图片文件 |
| `image_import` | 复制用户选图到应用目录,返回相对路径 |
| `image_read` | 按路径返回可供前端渲染的字节/URL |
| `backup_export` | 打包 SQLite + 图片目录为归档 |
| `backup_import` | 解包并校验后恢复 |

依赖:`tauri-plugin-sql`(SQLite)、`tauri-plugin-fs`(受控目录访问)。需在 `tauri.conf.json` 显式授权目录能力,保持最小权限。

---

## 5. Web → 桌面数据迁移

1. 用户在 Web 端导出 JSON(含 Data URL)。
2. 桌面端"从 Web 备份导入":解析 JSON,把每张 Data URL 解码为文件写入 `images/<character-id>/`,元数据写入 SQLite。
3. 校验:复用 `parseBackup()` 同款规则;校验失败整体回滚(文件写入与 DB 写入同事务语义,失败清理已写文件)。
4. 反向导出:桌面端导出时把图片文件重新编码为 Data URL,生成与 Web 兼容的 JSON,保证双向互通。

---

## 6. 版本与迁移机制

- SQLite 用 `PRAGMA user_version` 记账,启动时按版本顺序执行迁移脚本。
- 每个迁移脚本幂等、可测试;升级失败给出明确错误而非白屏。
- schema 变更必须先升级 migration,再改查询代码。

---

## 7. 桌面端里程碑(建议顺序)

1. 建立 `StorageRepository` 抽象,Web 实现接入,UI 改为依赖注入(不改变功能)。
2. 引入 Tauri SQL/FS 插件,定义 SQLite schema 与 migration 框架。
3. 实现 `db_*` 命令与 `TauriRepository`,先跑通角色 CRUD。
4. 实现图片文件导入/读取,替换 Data URL 渲染。
5. 实现备份导出/导入(双向兼容 Web JSON)。
6. Windows 端测试:安装、升级、卸载、数据保留行为。
7. 明确卸载策略:**默认保留 `app_data_dir` 数据**(用户可手动删除),并在安装/卸载说明中写清。

---

## 8. 风险与开放问题

- **Tauri 2 插件版本**:`tauri-plugin-sql` 与 Tauri 2 的版本兼容性需在实施时验证,本方案不锁定具体版本。
- **图片协议**:前端 `<img src>` 指向本地文件的安全策略(CSP/asset 协议)需在实现时确定;当前 `csp: null` 只是占位,正式版应收紧。
- **跨端一致性**:Web 与桌面 UI 共用组件,但图片加载路径不同,需用统一 `resolveImageSource(img)` 适配。
- **并发写入**:多窗口场景下的 SQLite 写锁与事务冲突,需在命令层串行化。
- **不做什么**:本阶段不做云同步、不做端到端加密、不做多语言——这些属于路线图 P2 长期项,且不得破坏本地优先原则。

---

## 9. 验收标准(未来实现时)

- UI 不直接 import 任何具体存储实现。
- 桌面端图片以文件形式存在 `app_data_dir/images/`,SQLite 仅存元数据。
- Web 备份 JSON 可在桌面端导入,反之亦然。
- 数据库升级有可预期的迁移行为,失败不丢数据。
- Windows 安装/升级/卸载后数据行为符合第 7 节约定。
