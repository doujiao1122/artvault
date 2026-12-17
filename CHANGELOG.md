# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0] - 2026-12-17

### Added
- 角色档案、标签和搜索。
- 多张参考图管理：排序、封面设置、预览、备注和删除。
- 从封面图片提取颜色。
- PNG、JPG、WebP、GIF 图片上传，单张 15 MB、每角色 200 张图片的限制。
- 三种备份导入冲突策略：覆盖、跳过、保留两份。
- 图片真实解码验证，拒绝无法正常解码的图片。
- 备份、图片处理等单元测试。
- CI 自动执行测试与构建。
- `npm ci` 保证依赖安装可复现。

### Changed
- 增强 JSON 备份导入的数据结构校验。
- 使用单个 IndexedDB 事务批量导入，异常时回滚。
- 改进存储空间不足时的错误反馈。

### Fixed
- 检查重复角色 ID 和重复图片 ID。
- 修复色板组件的嵌套按钮结构。

[0.2.0]: https://github.com/doujiao1122/artvault/releases/tag/v0.2.0
