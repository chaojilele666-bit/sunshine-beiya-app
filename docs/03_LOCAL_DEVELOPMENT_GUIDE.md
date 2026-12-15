# 本地开发指南

## 前置条件

- Docker Desktop 和 WSL 2 正常。
- 微信开发者工具。
- Node.js。若系统没有全局 Node，可使用 Docker Node 或 Codex runtime Node。

## 先确认工作区

后台使用 `V12-backend`，模拟器导入 `V12-frontend` 工作区的 `frontend/`。分别运行 `git status -sb` 和 `git log -1 --oneline`。若已手工应用补丁，先比对工作区，保留未提交修改。不要同时启动两份后台。

新环境参考 `.env.example` 配置本地数据库。微信登录还需要后台进程读取 `WECHAT_MINIPROGRAM_APPID` 和 `WECHAT_MINIPROGRAM_SECRET`。AppID 应与开发者工具一致。进程级配置只在设置它的终端及其子进程生效。仅本地联调可用 `NOTIFICATION_SCHEDULER_ENABLED=false` 禁用调度。不得将密钥放进前端或日志。

## 启动 PostgreSQL

```powershell
docker compose up -d
docker compose ps
docker inspect sunshine-beiya-postgres --format "{{.State.Health.Status}}"
```

期望状态：

```text
healthy
```

已有数据卷须核对[迁移状态](07_DATABASE_AND_MIGRATIONS.md)，尤其是 V013 和 V019。

## 启动后台

```powershell
Set-Location Backstage
npm ci
node server.js
```

后台地址：

```text
http://localhost:5177
```

数据库健康检查：

```text
http://localhost:5177/api/health/database
```

## 微信开发者工具

导入目录：

```text
frontend/
```

本地调试 `localhost` 时，个人配置中需要：

```json
{
  "setting": {
    "urlCheck": false
  }
}
```

`frontend/project.private.config.json` 是本机个人配置，不建议提交。

仅开发版模拟器使用 HTTP。真机、体验版及正式版请求 `https://api.ygbyservice.com`，需确认目标环境、合法域名和证书。验收时恢复校验。

## 常见问题

- `EADDRINUSE` 表示端口有监听进程。用 `Get-NetTCPConnection -LocalPort 5177 -State Listen` 查所属进程，确认项目后再决定是否重启。
- `ERR_CONNECTION_REFUSED` 先查服务和健康接口。登录失败另查 AppID、密钥是否加载和 V013 字段，只记录脱敏错误码。

### localhost 请求被拦截

如果出现：

```text
http://localhost:5177 不在 request 合法域名列表中
```

请关闭微信开发者工具本地合法域名检查。

### HTTP 图片不能显示

微信基础库可能拒绝 HTTP 图片。当前小程序使用 `app.resolveImageForDisplay()` 将本地 `localhost` HTTP 图片转换为微信本地文件路径。

### 后台数据没有刷新

检查小程序日志是否显示：

```text
source=postgres
backendReady=true
```

如果不是，检查 PostgreSQL healthcheck 和后台服务。
