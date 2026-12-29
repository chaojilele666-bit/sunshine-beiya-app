# 北京阳光北亚家政平台

V14 界面与角色验收进度见 [V14 开发断点](docs/V14_UI_PROGRESS.md)。开发分支为 `feature/v14-ui`，微信开发者工具导入本仓库的 `frontend` 目录。模拟器开发环境读取本机 5188。

5188 本地联调参见 [V13 验收断点](docs/20_V13_ACCEPTANCE.md)。微信开发者工具导入 frontend，写入回归只使用隔离数据库。

V13 发布候选整合后台工作台、V030 迁移和最新联调小程序。发布门禁见 [上线前审查](docs/17_PRELAUNCH_QA.md)。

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

微信开发者工具导入目录：

```text
frontend/
```

本地调试 `localhost` 请求时，需要在微信开发者工具本地配置中关闭合法域名检查。详见：

```text
docs/03_LOCAL_DEVELOPMENT_GUIDE.md
```

## 当前版本状态

- 当前 V3/V3.1 仍有未提交开发修改。
- 当前后台对外只使用“运营端”和“管理端”两个后台身份名称。
- 内部角色代码仍为 `operator` 和 `boss`。
- 当前没有线上支付能力；`payStatus` 只是历史展示字段，不代表支付功能。

## 文档入口

推荐阅读：

1. [docs/00_DOCUMENTATION_INDEX.md](docs/00_DOCUMENTATION_INDEX.md)
2. [docs/01_CURRENT_PROJECT_STATUS.md](docs/01_CURRENT_PROJECT_STATUS.md)
3. [docs/03_LOCAL_DEVELOPMENT_GUIDE.md](docs/03_LOCAL_DEVELOPMENT_GUIDE.md)
4. [docs/11_TESTING_CHECKLIST.md](docs/11_TESTING_CHECKLIST.md)

## 安全范围

- 不提交 `.env`、真实密码、token、session、私钥或 API Key。
- 不把计划功能写成已完成。
- 不直接修改或推送 `main`。


## 2026-12-16 · V12 管理工作台（独立分支）

[使用、接口、权限、迁移与验收说明](docs/15_OPERATIONS.md)。新增客户公池、分配留痕、跨店调用、签单收款及员工考核。先在副本执行 V021。

旧版原型的[历史说明](https://github.com/chaojilele666-bit/sunshine-beiya-app/blob/a6f08564964913857334dfb59ce8d0e2013498cc/README.md)仅供追溯。V14 沿用当前迁移和发布流程，不引入早期初始化脚本及演示数据。
