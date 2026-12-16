# 测试清单

## 自动检查

```powershell
docker compose ps
docker inspect sunshine-beiya-postgres --format "{{.State.Health.Status}}"
```

如果本机没有全局 Node，可以用 Docker Node：

```powershell
docker run --rm -v ${PWD}:/work -w /work node:22-alpine node --check Backstage/server.js
docker run --rm -v ${PWD}:/work -w /work node:22-alpine node --check frontend/app.js
docker run --rm -v ${PWD}:/work -w /work node:22-alpine node --check frontend/pages/home/home.js
```

通用检查：

```powershell
git diff --check
```

在仓库根目录执行前端回归（Node.js 22）：

```powershell
node --test tests/frontend-v12.test.js tests/home-banners.test.js tests/schedule.test.js
```

后台测试先安装依赖，通过环境变量 `MINI_TEST_DATABASE_URL` 指向有建库权限的隔离本地测试实例，再运行 `npm --prefix Backstage test`。未设置时集成测试会跳过，不能记为通过。

## API 冒烟测试

- `GET /api/health/database`
- `GET /api/miniprogram`
- 公开目录应返回 200，检查 `GET /api/service-categories`、`GET /api/service-items`、`GET /api/service-catalog`。
- `GET /api/serviceModules`、`GET /api/stores` 需后台登录，分别验证匿名拒绝和授权访问。
- `POST /api/auth/login`
- 登录后访问受保护资源。

## 后台人工检查

- 管理端登录。
- 运营端登录。
- 管理端可以访问看板、账号、审计日志和全部业务模块。
- 运营端不能访问账号、看板和审计日志。
- hash 路由模块页面不会一次性显示所有模块。
- 服务中心 CRUD 修改后 `/api/miniprogram` 同步更新。

## 小程序人工检查

客户端：

- 首页公司展示只在有可见图片时显示。
- 服务中心显示服务说明和具体服务入口。
- 服务卡片点击保持服务筛选逻辑。
- 门店列表和门店详情图片显示正常。
- 发布需求后能进入需求详情。
- 推荐阿姨确认/拒绝可用。

阿姨端：

- 阿姨首页未被客户端首页修改影响。
- 工作列表正常。
- 申请接单可用。
- 资料和证件页面可打开。

## 双身份专项回归

- 客户创建测试需求和预约。后台处理后重新打开「我的」，核对状态、未读数、消息和历史记录。
- 角色不符时不跳转、不覆盖身份。后台支持双身份后，同一微信切到阿姨，验证只显示该角色的资料、申请和消息。
- 提交测试申请，验证后台和小程序回显。切回客户核对原记录。检查重复登录、并发开通、跨账号读写和消息标记。
- 单独记录模拟凭证、本地测试号、正式账号真机结果。真机启用域名校验，用隔离测试数据。

## 安全检查

- `.env` 未暂存。
- 文档和日志不包含真实密码、原始 token、私钥、API Key 或 session。
- 需求 accessToken 使用 `X-Demand-Access-Token` 请求头，不进入 URL。
- `password_hash` 不返回前端。


## 时间显示与公开请求

- 对照同一条记录的列表与详情时间，验证 UTC 16:05 显示为北京时间次日 00:05。
- 开发者工具 Network 筛选 `/api/miniprogram`，验证启动重叠读取只发一次，完成后重新进入可刷新，失败后可重试。单独核对 `/me` 权限。

- 发布需求选尽快上户后再改选日期，确认旧时刻清空。预约检查日期、可选时刻、空白联系人、空白地址和重复点击。
