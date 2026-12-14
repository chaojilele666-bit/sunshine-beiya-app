# 北京阳光北亚家政平台

Sunshine Beiya App 是北京阳光北亚家政的本地工程项目，包含微信小程序、原生 Node.js 后台、PostgreSQL 数据库迁移和项目文档。

V11 基于 V10。部署、接口、验收与回退见 [V11 发布指南](docs/14_V11_RELEASE.md)。

## 项目简介

首版提供客户咨询、需求、预约、顾问匹配和阿姨入驻、申请接单。代码提交、服务器部署和微信发布需要分别验收。

已实现：

- 微信小程序客户端和阿姨端页面。
- 后台运营端和管理端登录、权限和管理页面。
- PostgreSQL 本地数据库和 V001–V019 迁移。
- 门店列表、门店详情、门店图片文件 URL、本地 HTTP 图片兼容。
- V3.1 客户需求推荐匹配闭环。
- 客户端首页公司展示轮播和服务中心。

需要独立核验或后续建设的功能

- 微信登录已接入后端代码，仍需真实凭据与真机验证。
- HTTPS 入口按环境检查解析、证书和微信合法域名。
- 云存储或正式文件服务。
- 订单完整闭环和线上支付。
- 一键识别、OCR、大模型能力。

## 技术栈

- 微信小程序：原生小程序页面。
- 后台：原生 Node.js HTTP 服务。
- 数据库：PostgreSQL 16，通过 Docker Compose 本地运行。
- 图片：本地 MVP 使用 `Backstage/public/uploads/` 文件 URL；正式上线前需要迁移到 HTTPS 文件服务或云存储。

## 目录结构

- `frontend/`：微信小程序。
- `Backstage/`：后台 Node.js 服务和后台网页。
- `database/`：Docker Compose PostgreSQL 和 V001–V019 初始化/迁移 SQL。
- `docs/`：项目状态、架构、API、数据库、权限、测试和路线图。

## 本地启动

以下 Compose 配置仅供本地开发，会包含样例数据。先配置本机环境变量。已有数据库请先核对迁移版本，新建数据库再从仓库根目录启动。

```powershell
docker compose up -d
docker inspect sunshine-beiya-postgres --format "{{.State.Health.Status}}"
```

启动后台：

```powershell
cd Backstage
npm ci --ignore-scripts
npm start
```

后台地址：

```text
http://localhost:5177
```

微信开发者工具导入目录：

```text
frontend/
```

本地调试 `localhost` 请求时，需要在微信开发者工具本地配置中关闭合法域名检查。详见：

```text
docs/03_LOCAL_DEVELOPMENT_GUIDE.md
```

## 当前版本状态

- 小程序的预约、需求、个人档案与申请由登录账号隔离，证件默认到店核验。
- 当前后台对外只使用“运营端”和“管理端”两个后台身份名称。
- 内部角色代码仍为 `operator` 和 `boss`。
- 当前没有线上支付能力；`payStatus` 只是历史展示字段，不代表支付功能。

## 文档入口

推荐阅读：

1. [V11 发布指南](docs/14_V11_RELEASE.md)
2. [docs/00_DOCUMENTATION_INDEX.md](docs/00_DOCUMENTATION_INDEX.md)
3. [docs/01_CURRENT_PROJECT_STATUS.md](docs/01_CURRENT_PROJECT_STATUS.md)
4. [docs/03_LOCAL_DEVELOPMENT_GUIDE.md](docs/03_LOCAL_DEVELOPMENT_GUIDE.md)
5. [docs/11_TESTING_CHECKLIST.md](docs/11_TESTING_CHECKLIST.md)

## 安全范围

- 不提交 `.env`、真实密码、token、session、私钥或 API Key。
- 不把计划功能写成已完成。
- 不直接修改或推送 `main`。
