# 北京阳光北亚家政平台

微信小程序为客户提供找阿姨、发布需求和预约面试功能，为阿姨提供工作申请入口。运营端和管理端使用 Node.js 后台处理业务，数据存入 PostgreSQL。

## V12 联调入口

| 要做的事 | 从哪里开始 |
| --- | --- |
| 了解进度和未验证项目 | [当前状态](docs/01_CURRENT_PROJECT_STATUS.md) · [变更记录](docs/09_CHANGELOG.md) |
| 查找代码和目录职责 | [目录说明](docs/DOCUMENT_INTRODUCTION.md) · [全部文档](docs/00_DOCUMENTATION_INDEX.md) |
| 运行小程序 | `V12-frontend` 下的 [frontend/](frontend/)，微信开发者工具只导入此目录 |
| 启动后台 | `V12-backend` 下的 [Backstage/](Backstage/)，本地管理页 [localhost:5177](http://localhost:5177) |
| 核对数据库 | [database/init/](database/init/) 保存 SQL，先看[迁移说明](docs/07_DATABASE_AND_MIGRATIONS.md) |
| 验证修改 | [tests/](tests/) 和 [Backstage/tests/](Backstage/tests/)，见[测试清单](docs/11_TESTING_CHECKLIST.md) |

## 本地启动

双身份联调使用 `V12-backend` 的 `8b42e77` 或包含该提交的后续版本，先核对 V020 迁移。请从后台工作区根目录运行。首次启动先按[本地开发指南](docs/03_LOCAL_DEVELOPMENT_GUIDE.md)配置环境和数据库。已有服务时先检查端口，两个工作区共用一个本地后台。

```powershell
docker compose up -d
docker compose ps
Set-Location Backstage
npm ci
node server.js
```

检查[数据库健康状态](http://localhost:5177/api/health/database)。开发版模拟器连接本机，真机、体验版和正式版使用 HTTPS。V11 云端部署记录与 V12 本地验收分开，详见[当前状态](docs/01_CURRENT_PROJECT_STATUS.md)。

## 修改与交接

遵守 [AGENTS.md](AGENTS.md)。每次修改在同一 PR 更新[变更记录](docs/09_CHANGELOG.md)，注明影响、验证和遗留事项。新增或调整目录时同步[目录说明](docs/DOCUMENT_INTRODUCTION.md)。接口、权限、迁移、环境和用户操作变化时同步对应专题。不要提交密钥、个人配置、业务数据或数据库备份。
