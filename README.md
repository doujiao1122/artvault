# ArtVault

**面向绘画创作者的、本地优先的角色设定与素材管理工具。**
**A local-first character reference and art asset library for artists.**

一个可以管理 OC 设定、参考图片、配色、花纹、线稿和绘画素材的应用。数据全部保存在你的浏览器本地（IndexedDB），图片不会上传到任何服务器。

🔗 **在线演示 / Live demo：** https://doujiao1122.github.io/artvault/

---

## 项目构想

ArtVault 希望把 OC 设定、参考图片、设计笔记、标签和色板集中管理，专注离线优先、隐私安全的工作流，不依赖账号或云端同步。

### 第一阶段功能

- 角色参考图管理
- 颜色提取与色板管理
- 角色花纹及图层分类
- PNG、JPG 素材管理
- 标签搜索与分类
- 角色设定档案导出（JSON 备份 / 导入）

### 技术路线

| 层次 | 技术 |
|---|---|
| 前端 | React + TypeScript |
| 构建 | Vite 6 |
| 样式 | CSS（`src/styles.css`） |
| 数据存储 | IndexedDB |
| 部署 | GitHub Pages（GitHub Actions 自动部署） |
| 开源协议 | MIT |

> 说明：构想中样式层曾计划使用 Tailwind CSS，当前实现采用原生 CSS，功能等价且零额外依赖。角色花纹/图层分类、设定档案导出等进阶功能正在 Roadmap 中推进。

---

## Features

- Character profiles with species, description, and searchable tags
- Multiple reference images per character
- Extract a compact color palette from an uploaded reference
- Copy HEX values from palette swatches
- Search across names, species, descriptions, and tags
- JSON backup export and import
- Browser storage using IndexedDB; images stay on your device

## Development

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev
```

Open the local URL printed by Vite.

```bash
npm test
npm run build
```

To build for GitHub Pages (project site under `/artvault/`):

```bash
VITE_BASE_PATH=/artvault/ npm run build
```

## Desktop app (Tauri 2)

Install the prerequisites for Tauri 2 on your operating system: https://v2.tauri.app/start/prerequisites/

```bash
npm run tauri dev
npm run tauri build
```

The web app and desktop shell share the same React frontend. The current data layer uses browser IndexedDB; a later desktop milestone will move large asset storage to an app-data directory and SQLite.

## Data and privacy

ArtVault stores character records and image data in local IndexedDB. It does not upload your artwork. Clearing browser/app data can remove local records, so export a JSON backup regularly. Imported JSON files should only come from sources you trust.

## Deployment

Pushes to `main` trigger the [Deploy to GitHub Pages](.github/workflows/deploy-pages.yml) workflow, which runs tests, builds with the correct base path, and publishes to GitHub Pages automatically.

## Roadmap

- [x] Character profiles
- [x] Reference image uploads
- [x] Basic color extraction
- [x] Tags and search
- [x] JSON backup and restore
- [x] GitHub Pages automated deployment
- [ ] Desktop-native file storage
- [ ] Drag-and-drop image ordering
- [ ] Character export sheets
- [ ] Pattern / layer classification
- [ ] Automated end-to-end tests
- [ ] Localization (English, 简体中文)

## Contributing

Issues and pull requests are welcome. Please describe the problem, steps to reproduce, and expected behavior. Keep changes focused and include tests when practical.

## License

MIT. See [LICENSE](LICENSE).
