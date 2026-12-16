# 测试清单

## 阿姨管理保存回归

- 在临时数据库中交替打开两位阿姨的档期和资料面板，确认资料提交只调用资料接口，迟到的档期响应不会覆盖资料表单。
- 上传阿姨照片、身份证照片、健康证照片和技能证书照片。清空所属门店，关闭推荐和小程序展示。保存后重新打开资料，核对四张图片、空门店及两个关闭状态。
- 保存档期和接单偏好后重新打开面板，核对关闭的「长期可服务」和「接受白班」仍未勾选。
- 分别模拟资料、档期和偏好接口失败，检查提示是否对应保存阶段。档期已保存但偏好失败时，提示应说明部分保存结果。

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

## API 冒烟测试

- `GET /api/health/database`
- `GET /api/miniprogram`
- `GET /api/serviceModules`
- `GET /api/stores`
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

## 安全检查

- `.env` 未暂存。
- 文档和日志不包含真实密码、原始 token、私钥、API Key 或 session。
- 需求 accessToken 使用 `X-Demand-Access-Token` 请求头，不进入 URL。
- `password_hash` 不返回前端。

## V12 工作台复核

- 管理端、本店店长、本店老师、仅授权模块的运营账号分别登录；六组菜单按权限显示，手工访问无权限路由回到工作台。
- 管理端分配/转派客户；店长只能处理本店客户并转派给本店员工；老师只能领取未分配客户并操作自己的客户。越权接口返回 403。
- 跟进记录、负责人和操作历史显示员工姓名；店长能在旧版“客户需求”打开本店客户详情并保存跟进。
- 跨店调用只显示已认证且可见的阿姨，调用后阿姨归属不变；签单生成订单，订单金额、收款状态与 `ops_deals`/`ops_payments` 一致。
- 收款凭证仅管理端、本店店长和实际成交人可查看；分次收款、重复签单和超额收款校验正常。
- 金额统一显示两位小数；桌面、平板、手机和宽屏无整页横向溢出；“账号与权限”表在较窄屏幕使用横向滚动。
- 13 项自动测试通过，`git diff --check` 无问题。


## 2026-12-16 · V12 管理工作台（独立分支）

[使用、接口、权限、迁移与验收说明](15_OPERATIONS.md)。新增客户公池、分配留痕、跨店调用、签单收款及员工考核。先在副本执行 V021。
