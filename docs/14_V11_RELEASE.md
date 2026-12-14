# V11 小程序发布指南

版本起点为 V10 的 `9bd06b2`。首版支持客户发布需求、预约、查看顾问推荐，阿姨提交资料和申请工作。顾问在私有后台审核和联系。当前不收线上款项。云端服务正常、微信登录正常、小程序通过审核是三个独立状态。

## 1. 选择正确的代码

在本地原仓库确认没有待保存的修改后，可从 PowerShell 新建独立工作目录。已有 V11 分支时使用已有的目录并检查差异，避免覆盖。不要复制历史 `data.json`、旧上传目录、开发数据库或密钥进新代码。

```powershell
git status -sb
git fetch origin V11
git worktree add -b V11 ..\sunshine-beiya-v11 origin/V11
```

导入新目录下的 `frontend` 到微信开发者工具。`frontend/config/network.js` 只在开发版模拟器使用 `http://localhost:5177`。真机开发、体验版、正式版默认访问 `https://api.ygbyservice.com`。真机请求可能会写入线上库，应使用授权的测试身份。上线包保持域名校验开启。

## 2. 数据库按实际状态二选一

- **首次部署到新库**使用 `deploy/compose.yaml`。它只在空数据卷初始化时执行 `bootstrap.sh`。`clean-schema.sh` 按顺序生成 V001–V019，跳过历史客户、演示公司、阿姨和订单，保留服务分类。对外电话、地址、营业时间等待运营核实。新库不创建默认管理员或测试账号。根目录的 `docker-compose.yml` 仅供本地开发。
- **已有 V018 的库**先核实实例和数据库名。保存可恢复的数据库备份、上传文件和当前镜像，验证备份能在隔离库还原。用数据库所有者在维护窗口只执行 `database/init/V019__miniprogram_application_owner.sql`，建议使用 `psql -X -1 -v ON_ERROR_STOP=1 -f`。如低于 V018 先在副本核对缺少的迁移和数据，不要从头重跑。V019 增加可空归属列和索引，旧申请保持未绑定。不能按手机号自动认领历史记录。现有库的运行角色需具备相应表、序列的业务读写权限。

## 3. 首次部署到独立的 Linux 主机

目标主机需有 Docker Compose、OpenSSL、空闲的本机 15177 和公网 80、443。已运行网站的主机应复用现有反向代理，避免抢占端口。本例从已核对提交的代码根目录执行。用完整提交号固定版本，保留旧发布目录。

```sh
mkdir -p "$HOME/ygby-v11"
ENV_FILE="$HOME/ygby-v11/runtime.env"
# 下行只在新环境运行一次。已存在的文件会被拒绝覆盖。
sh deploy/prepare-env.sh "$ENV_FILE"
ygcompose() { sudo docker compose --env-file "$ENV_FILE" -f deploy/compose.yaml "$@"; }
ygcompose --profile public config --quiet
ygcompose build api
ygcompose up -d --wait db api
ygcompose exec -T api node scripts/checkMiniRelease.js --local
ygcompose --profile public run --rm --no-deps edge caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
```

腾讯云内网镜像站可用时，可在生成环境文件之前导出 `REGISTRY_PREFIX=mirror.ccs.tencentyun.com/library/`。环境文件只保存在服务器的受限目录。保留两个独立密码，数据库只接入私有网络。更新时为 API 设置不同的 `RELEASE_TAG` 并保存上个标签。不要把带变量值的 Compose 完整配置、凭据或请求正文写入日志。

在 DNS 控制台核实 `api` 的 A 记录指向目标主机，原有根域名与邮件记录保持不变。如存在 AAAA 记录，也要核对 IPv6。确认公网 80、443 已获准使用后，再启动网关。

```sh
ygcompose --profile public up -d --wait edge
ygcompose --profile public ps
ygcompose exec -T api node scripts/checkMiniRelease.js
```

Caddy 负责 HTTPS 和自动续证，保留证书卷。外部应能读取 `/api/health/database` 和 `/api/miniprogram`，未登录访问 `/api/miniprogram/me` 应返回 401。根路径及管理接口预期返回 404。管理员可通过已有授权的 SSH 隧道访问主机回环地址 `127.0.0.1:15177`。不要在公网转发整个 Node 端口或数据库。未核实公网证书时不要跳过证书校验。

## 4. 配置微信与业务内容

在首次使用时，可以从发布目录启动 `python3 deploy/setup.py wechat` 和 `python3 deploy/setup.py owner`。前者只对尚未配置微信的实例有效，后者仅可由负责人本人运行且库中不得已有后台人员。向导从服务器终端隐藏读取密钥或密码。请确认没有屏幕共享或录制，不要把敏感信息作为命令参数、发到聊天或填到终端 AI 输入栏。按 Ctrl+C 取消输入。向导默认使用发布目录上一级的 `runtime.env`，也可由 `ENV_FILE` 指定安全路径。若需要手工配置，按下面的顺序核对。

首次配置及更新都会在保存前通过微信稳定版接口校验，不打印凭据或令牌。若在微信端更换了密钥，在使用新版向导的发布目录运行 `python3 deploy/setup.py rotate-wechat`，仅对同一 AppID 生效。一次只粘贴一次，出现重复提示时重新运行。配置回退只能恢复本机文件，无法恢复微信端已作废的旧密钥。

1. 在服务器私有环境文件填写与 `frontend/project.config.json` 相同的 `WECHAT_MINIPROGRAM_APPID`，并由管理员在服务器上安全配置 `WECHAT_MINIPROGRAM_SECRET`。仅重建 API 容器后运行 `ygcompose exec -T api node scripts/checkMiniRelease.js --server`。此检查仅验证结构与配置存在，实际有效性要用微信登录验证。
2. 微信公众平台核对主体、类目、隐私指引、请求与图片下载合法域名。体验版和正式版使用 `https://api.ygbyservice.com`。如使用外部图片服务，单独核对其 HTTPS 域名。
3. 在私有后台完成管理账号初始化、首登改密、实际客服电话、门店及人员资料核验和公开授权。切勿使用开发测试账号脚本初始化生产。检查所有公开自由文本和图片，不应出现在职人员私人联系方式、详细住址、证件或客户家庭信息。
4. 默认只通过门店核验证件。云端应用和网关均禁用证件上传。站内消息可用，订阅消息自动任务默认关闭。后续启用前另行核对授权、模板、存储和保留期限。

## 5. 小程序接口

已登录请求携带 `Authorization: Bearer <session>`。服务端根据会话决定身份、归属和审核状态。客户端收到 401 重新登录，403 检查身份，409 刷新当前记录，503 稍后重试。禁止把凭据写入 URL 或日志。

| 路径 | 方法与用途 |
| --- | --- |
| `/api/miniprogram` | GET 只读取 PostgreSQL 公开目录，断库返回 503 |
| `/api/auth/wechat-login`、`/api/auth/wechat-phone-login` | POST 微信登录或手机号授权，需微信登录凭证 |
| `/api/miniprogram/me` | GET 本账号最近 100 条需求和预约，或本人档案及最近 100 条申请 |
| `/api/miniprogram/demands`、`/api/miniprogram/appointments` | POST 客户提交需求、预约 |
| `/api/miniprogram/demands/{id}`、`/api/miniprogram/demands/{id}/matches` | GET 本人需求、匹配推荐 |
| `/api/miniprogram/demand-matches/{id}/decision` | POST 客户确认或拒绝推荐 |
| `/api/miniprogram/ayi-profile`、`/api/miniprogram/applications` | POST 阿姨档案送审、申请工作，同账号同需求只能申请一次 |
| `/api/notifications`、`/api/notifications/unread-count` | GET 当前账号消息及未读数 |
| `/api/auth/logout` | POST 注销当前会话 |

## 6. 验收和回退

- 在 `Backstage` 运行 `npm ci --ignore-scripts` 及 `npm test`。集成测试要求 `MINI_TEST_DATABASE_URL` 指向有建库权限的本机隔离 PostgreSQL，缺少时会跳过该组。测试只创建和清理随机命名的测试库，微信授权使用模拟响应。旧版验收脚本会写测试记录，只在隔离环境运行。
- `npm run check:release` 检查公开 HTTPS 接口，`npm run check:release -- --local` 检查回环接口，`npm run check:release -- --server` 检查服务端配置。检查不会显示密钥。
- 分别用客户和阿姨两个真实测试微信号验证首次登录、拒绝授权、退出重进、需求推荐、预约、资料审核、拒绝重复申请、站内通知和未授权隔离。验证门店电话、图片、断线重试和无记录状态。复核运营端是否能收到对应的新记录。
- 经负责人核对体验版、隐私说明和审核资料后提交微信审核。审核通过后在版本管理确认正式发布并回测。
- 需要停用首发时，通过 `ygcompose --profile public stop edge` 关闭公网入口，保留数据库、上传卷、证书、密钥文件和代码。已有版本回退时使用前一个兼容镜像及其配置，保留已写入的新数据，验证服务后再恢复流量。禁止清空数据卷或以空库替换业务库。
