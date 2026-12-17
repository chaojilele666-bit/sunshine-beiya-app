# 文档总目录

先看[当前状态](01_CURRENT_PROJECT_STATUS.md)，找代码看[目录说明](DOCUMENT_INTRODUCTION.md)，查版本差异看[变更记录](09_CHANGELOG.md)。

## 按任务查找

| 任务 | 文档 |
| --- | --- |
| 配环境、启动、排查端口 | [03 本地开发](03_LOCAL_DEVELOPMENT_GUIDE.md) |
| 理解请求与存储 | [02 系统架构](02_SYSTEM_ARCHITECTURE.md) · [06 接口](06_API_REFERENCE.md) |
| 操作管理端和运营端 | [04 后台](04_ADMIN_BACKEND_GUIDE.md) · [08 权限](08_AUTH_AND_PERMISSIONS.md) |
| 调试客户和阿姨页面 | [05 小程序](05_MINIPROGRAM_GUIDE.md) · [11 测试](11_TESTING_CHECKLIST.md) |
| 与新版后台做本地联调 | [16 本地联调](16_LOCAL_INTEGRATION.md) |
| 核对迁移和账号归属 | [07 数据库](07_DATABASE_AND_MIGRATIONS.md) · [SQL 目录](../database/init/) |
| 计划上线 | [10 路线图](10_ROADMAP.md) · [V11 部署资料](https://github.com/chaojilele666-bit/sunshine-beiya-app/blob/V11/docs/14_V11_RELEASE.md) |
| 查历史验收 | [13 早期验收报告](13_V3_ACCEPTANCE_REPORT.md)（仅代表当时环境） |

## 文档维护

每次修改更新 09。结构变化同步目录说明，状态变化同步 01，新增文档在此登记。契约、权限、数据库或部署有变化时同步专题和 11 的验证步骤。注明对应分支、实际验证环境和未测事项。

## 兼容入口

- `API_POSTGRES.md` -> `06_API_REFERENCE.md`
- `AUTH_AND_PERMISSIONS.md` -> `08_AUTH_AND_PERMISSIONS.md`
- `DATA_JSON_MIGRATION.md` -> `07_DATABASE_AND_MIGRATIONS.md`
- `PROJECT_LOG.md` -> `09_CHANGELOG.md`
