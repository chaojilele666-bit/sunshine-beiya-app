# V14 发布候选技术收尾

2026-12-29，release/v14-rc 起点 8098c5e（前一提交 b804abb），本轮配置脚本修复已提交 1764bbf 并在其后继续修订。已获取主分支并用 git merge-tree 检查，无冲突，未合并。基线 GitHub Actions 成功。

## 2026-12-29 · 地图白屏根因（系统代理）与手动选址

- **实际调用**：`store-detail.navigateStore()` 只调用 `wx.openLocation`。小程序运行日志（`WeappSimulator\...\wx99884da95f54ba23\usr\miniprogramLog\log1`）在 10:38–10:57 记录 5 次 `wx.openLocation api invoke` 后紧接 `success callback with msg openLocation:ok`，随后 `page .../store-detail onHide`、`App onHide`；无 `fail`，无 `wx.chooseLocation` 调用（本轮新增前）。进入的是微信内置位置页，不是自定义地图页面。
- **配置核对**：`frontend/app.json` 有 `permission.scope.userLocation` 描述；`requiredPrivateInfos` 原为 `getLocation`（本轮新增 `chooseLocation`）；调试基础库 3.16.0，`skylineRenderEnable=false`，页面无 `<map>` 组件，无自定义尺寸/初始化逻辑。基础库、权限声明和坐标格式不阻断 `openLocation`。
- **根因证据**：Console 里只有 `report-online.sh.wxg.qq.com/SdkReport` 的 `ERR_CONNECTION_CLOSED` 统计上报错误；Network 面板在打开内置页期间不记录小程序请求（地图页不是业务 webview）。Sensor 中 Geolocation 原为未勾选，启用并填 `39.950844,116.409920` 后距离恢复正确，但地图仍白屏；随后关闭 Windows 系统代理（v2rayN `127.0.0.1:10808`），**不改代码、不改坐标、不重启工具**，同一地图页立刻渲染；再开启系统代理并把 `*.qq.com;*.gtimg.com;*.qpic.cn;*.weixin.qq.com;*.wechat.com` 加入 `ProxyOverride` 后也正常渲染。因此根因是系统代理路径/绕过规则导致内置地图资源未加载，不是模拟器自身缺陷，也不是 API 未调用、坐标、权限或地图组件尺寸问题。
- **本机修复**：系统代理保持开启，`ProxyOverride` 已追加上述域名；原值备份于 `C:\Users\24225\Desktop\V14-map-acceptance-20261229\windows-proxy-before-map-fix.json`。若 v2rayN 重置了系统代理，需重新添加绕过域名或使用地图时临时关闭系统代理。上述属本机网络设置，不入 Git。
- **手动选址实现**：原“定位选区”菜单新增“选择位置”入口（未重做 UI）；`app.json` 的 `requiredPrivateInfos` 增加 `chooseLocation`。`chooseLocationFromMap()` 调用原生 `wx.chooseLocation`（含搜索地点），成功后按所选坐标即时计算距离/排序，取消或失败保留原位置并提示；进入选区页时保留原位置，返回时跳过自动 `getLocation` 覆盖，仍保留重新定位、区域筛选、复制地址和 `openLocation`。
- **模拟器实测**：Geolocation 设为 `39.950844,116.409920`；门店列表安定门 0.0、东四 2.8、亚运村 4.9、劲松 8.6 km；导航进入 `wx.openLocation` 页面，修复代理后地图瓦片、门店红色标记、名称地址和“去这里”正常显示。手动选择位置页正常显示地图、搜索框和 POI 列表，搜索“劲松”出现结果列表。截图在 `C:\Users\24225\Desktop\V14-map-acceptance-20261229\`：`stores-sorted.webp`、`location-menu.webp`、`choose-location-map.webp`、`choose-location-search.webp`、`map-rendered-proxy-bypass.webp`、`preview-qr.png`。尚未在模拟器中点击搜索结果的“确定”；真机验收结果见下一条。
- **真机临时环境**：启动独立 `v14-device-postgres`（库名 `sunshine_beiya_ops_acceptance`）、`v14-device-api-v2`（同版本代码、独立库，公开数据 5 店/17 团队/2 公开阿姨）与 `v14-lan-gateway`（仅绑定 `192.168.31.21:5190`）。网关只放行 `/api/miniprogram*`、两个 `wechat-*-login`、`auth/logout`、`registration-photo`、`uploads` 的 GET；已验证公开目录 200，而员工管理、`auth/login`、`accounts`、`/api/health/database`、`/form/admin` 均 404。使用 5188 测试号配置，未使用生产。11:14 生成测试号预览二维码（页面显示至 11:40 失效），扫码后需在微信右上角“…”→“打开调试”；手机需与电脑同一 Wi‑Fi。二维码生成时临时把本机 `frontend/config/network.js` 指到 LAN 网关，随后已还原为生产 HTTPS 字符串，未提交该临时改动。独立预览目录曾生成于 `C:\Users\24225\Desktop\V14-lan-preview-20261229`，验收后已删除。
- **真机验收结果**：用户扫描测试号局域网预览二维码并在真机确认“一切正常”。据用户确认，定位授权、门店距离排序、选择位置/搜索地址、地图与导航、微信及手机号登录、身份切换、图片、预约、申请接单、消息和拨号均正常。验收结束后已删除 `v14-lan-gateway`、`v14-device-api-v2`、`v14-device-postgres`、`v14-device-net` 和独立预览目录，数据库副本已删除；5188 健康 200，开发者工具重新编译回 `localhost:5188` 日常开发环境。系统代理绕过保留以继续修复模拟器地图。该副本未做字段级脱敏，已按短时局域网环境清理，禁止公网转发。
- **真机环境限制**：该库是 5188 验收库快照，未做字段级脱敏；仅为短时局域网调试。清理命令（本轮已执行）：`docker rm -fv v14-lan-gateway v14-device-api-v2 v14-device-postgres`、`docker network rm v14-device-net`、`docker exec sunshine-beiya-postgres dropdb -U sunshine_app --if-exists sunshine_beiya_device_20261229`。预览二维码过期需重新生成。
- **自动化**：新增手动选址/返回不覆盖测试；前端 **49 项**全通过。后台未改本轮 26 项沿用上轮通过结果。

## 本轮续接：员工与小程序手机号身份域隔离（V034）

- **根因**：`user_accounts.phone` 是全局唯一，`miniprogramAuthRepository.findCandidate` 换码又查询全部角色。店长 378 已占用该手机号，故同一微信 openid 关联的客户 619、阿姨 620 在手机号登录时命中 `ACCOUNT_MERGE_REQUIRED`。这是跨身份域的唯一约束冲突，不应通过合并账号解决。
- **方案**：V034 删除全局 `user_accounts_phone_unique` 与旧全局已验证手机号索引，改为员工域（operator/boss/management/store_manager/store_staff）和小程序域（customer/ayi）两个局部唯一索引。小程序候选账号查询只允许 `customer/ayi`；后台登录回退只允许员工角色；员工手机号唯一性只检查员工域及 `backstage_accounts`。同一手机号可以在员工域与小程序域各有一个独立账号，域内仍唯一。不会自动合并任何账号，不改变权限、审核、微信角色关联或历史业务数据。另一小程序账号占用同一手机号（非本 openid 已关联账号）仍返回 409 人工核对，不自动合并。
- **隔离验证**：在临时库从验收库快照恢复后执行 V034；前后 41 个账号、2 条微信角色关联、307 条会话及账号/关联数据哈希完全一致。事务内将 619 手机号设为与 378 相同成功且同号账号数为 2，回滚后 `phone_verified_at` 行数仍为 0。后台测试 26 项全过（新增同号店长/老师、客户/阿姨、手机号登录、账号不合并、员工登录不解析小程序账号等断言），前端测试 48 项通过。
- **5188 应用**：先备份验收库为 `C:\Users\24225\Desktop\yangguang\v14-wechat-acceptance-backups\acceptance-pre-v034-20261229-103358.dump`（SHA-256 `C31D41A44F4392C4B73EE749E68637CA913F54F70B802F3E1491BC36A941C4E4`），再以单事务执行 V034；迁移前后数据哈希和计数一致。更新 5188 容器 `authRepository.js`、`miniprogramAuthRepository.js` 两个运行文件（与仓库 SHA-256 一致）并重启，健康接口 200，`configure-wechat5188.ps1 -Check` 仍显示凭证已加载；微信测试号配置未改。
- **真实验证**：用户本人再次允许手机号授权后，5188 上的客户账号 619 通过手机号登录成功：`phone_verified_at` 与 `last_login_at` 已写入，新增有效会话，Mine 显示已登录；店长 378 仍为 store_manager、`phone_verified_at` 为空、`login_count` 为 0，手机号仍存在（未自动合并）；阿姨 620 的旧登录计数未被改动。未调用或改动生产、5177、腾讯云及线上登记。
- **回滚**：迁移不改任何行，但回滚应恢复上述 V034 前完整备份，不能直接重新创建全局唯一索引（619 与 378 现在合法共享手机号）。如只回退代码、不恢复库，旧代码会再次对 619 报同号冲突。
- **续验结果**：阿姨 620 也已通过同一微信 openid 的真实手机号授权登录（登录计数 15→16，新会话有效）；阿姨账号 `phone`、`phone_verified_at` 仍为空，未复制客户 619 的手机号，也没有合并到 619 或 378。昵称/权限未变。账号和数据在 V034 前无跨域同号，当前唯一新增同号是 619 与 378。正式 AppID、真机/HTTPS 及后续发布清单仍待完成。

## 真机与地图复核

- 微信官方测试号文档说明：测试号可在开发者工具创建项目并通过“预览”在真机上体验；真机若需跳过网络请求域名校验，可点右上角“…”选择“打开调试”（https://developers.weixin.qq.com/miniprogram/dev/devtools/sandbox.html）。这是测试号联调能力，不代表可发布或可用于正式账号验收。
- 5188 仅发布在 `127.0.0.1:5188`（`docker port` 确认）；从本机 WLAN 地址 `192.168.31.21:5188` 访问失败，手机无法直接访问。保持该绑定，不把 5188 暴露给局域网或公网。当前没有已部署的独立 HTTPS 验收域名、过滤网关或隔离库实例，所以未生成预览二维码：当前工程的标准预览/真机会使用生产 `https://api.ygbyservice.com`，禁止生成。
- 安全真机方案（待用户确认后实施）：复制独立验收库并启动仅本机回环可访问的第二实例，再以独立过滤网关只放行小程序 API（`/api/miniprogram*`、`/api/auth/wechat-*`、`/api/auth/logout`）、公开图片路径和必要静态资源，拒绝后台管理、登录、`/form/` 和上传写接口；网关只绑定局域网或受控 HTTPS 入口并限制来源，验收结束即关闭。预览目录用 `deploy/prepare-wechat-preview.js` 外的受控入口生成，禁止直接使用当前工程或生产域名。测试号可在真机打开调试跳过域名校验，正式/体验仍须合法 HTTPS 域名、隐私声明和平台配置。
- **地图复核（模拟器）**：门店页在已授权定位时显示距离并按升序排列（劲松 2092.9、东四 2096.2、安定门 2097.9、亚运村 2098.2 km，均为当前模拟位置下的计算结果）；未授权/撤销授权和迟到回调由现有自动化测试覆盖。门店详情点击“导航”成功调用 `wx.openLocation` 并进入微信内置“选择位置”页面，但本机模拟器地图瓦片为空，未验证高德/腾讯地图的实际跳转，留待真机。点击“复制地址到其他地图”出现“内容已复制”，系统剪贴板与“北京市朝阳区劲松三区308号楼底商”一致。
- **地图实现决定**：保留微信原生 `wx.openLocation`（GCJ-02）和地址复制，不新增高德/腾讯 URL scheme（小程序不能直接打开外部应用 scheme，官方入口依赖微信地图页面）；未改 UI、未补缺失坐标，建国门仍无坐标。真机需逐项复核高德/腾讯可用打开方式、拨号和定位授权。

## 本轮续接：测试号联调通过，正式 AppID 与手机号待确认

- **路径问题已解决**：用户所在的 `C:\Users\24225` 执行相对路径 `.\deploy\...` 报“-File 形式参数的实际参数不存在”，原因是当前目录错误，不是脚本缺失。以绝对路径运行 `deploy/configure-wechat5188.ps1 -Check` 成功并返回 `Not configured or AppID mismatch`；脚本使用 `$PSScriptRoot`。新增 `deploy/configure-wechat5188.cmd` 双击入口，直接调用同一脚本。
- **AppID 类型已确认**：微信开发者工具本机资料（appName）把 `wx99884da95f54ba23` 标为“wxid_y8fjoasvvadl22的小程序测试号”；所有分支的 `frontend/project.config.json` 都是此 AppID。它是**测试号**，不是正式小程序。禁止把正式 AppSecret 填给测试号，也不能把测试号登录当成正式上线或真机验收。正式主体、认证、隐私声明和手机号接口权限仍需在微信公众平台核对。
- **脚本修订**：检测到已知测试号时提示输入正式 AppID；只有用户键入 `YES` 后才改写本地 `frontend/project.config.json` 唯一 `appid`（先备份至 `%LOCALAPPDATA%\Ygby5188`，其余设置不变、不进入 Git）。隐藏输入的 AppSecret 经 stdin 写入 5188 容器 `/home/node/.v14-wechat.json`（600、node:node），生成 DPAPI 备份、重启并在 30 秒内轮询健康检查。新增 `-Probe`（仅输出 ok/expires_in 或 errcode）、`-BackupOnly`（从已加载容器快照生成 DPAPI，不回显密钥）、`-TargetAppId`；修复 `ConvertTo-SecureString` 误用（应为 `ConvertFrom-SecureString`）、`$Probe` 与局部变量重名、重启后单次 curl 空响应误报健康失败三个问题。
- **配置与持久化**：用户本人在隐藏窗口输入其新生成的测试号 AppSecret（未出现在聊天、命令行、日志或 Git）。`-Probe` 返回 `{"ok":true,"expires_in":7200}`；`-BackupOnly` 已生成 DPAPI 备份；`-Restore` 后容器重启、健康检查 200、`-Check` 输出 `Credentials loaded for project (not authenticated)`。容器重启后凭证保持。测试号 `getuserphonenumber` 以无效占位 code 探测返回 errcode 40029，只说明请求被参数校验，不代表正式手机号能力或本人授权。`%LOCALAPPDATA%\Ygby5188\wechat.dpapi` 已存在（测试号）。
- **真实模拟器登录已验证（仅测试号）**：开发者工具重新编译后 `wx.login` 换码成功。客户身份（账号 619）登录、重新编译保持登录；切换阿姨后旧会话被撤销且页面未登录，阿姨身份（账号 620）重新登录成功；退出后 `auth_sessions.revoked_at` 非空并回到未登录；再次一键登录、切回客户并重登均成功。仅把当前客户会话在验收库设为过期后重新编译，前端收到 401 清理并回到登录页，随后重新一键登录成功。测试前已备份验收库到 `C:\Users\24225\Desktop\yangguang\v14-wechat-acceptance-backups\acceptance-pre-login-20261229-100106.dump`（SHA-256 `C96D81EF4CF08D77082D6A2AC97858B2FDF0287612172904BADAD681C6990FB2`），未回退备份。
- **手机号登录**：登录页已打开测试号手机号授权弹窗，用户本人点击允许。前端随后显示“手机号已关联其他账号，请联系顾问核对”（HTTP 409 `ACCOUNT_MERGE_REQUIRED`）；未创建会话，账号 619/620 的手机号仍未验证。核对验收库：该手机号（本记录不保存号码）属于 active 的店长账号 378（关联后台账号 196，无微信角色绑定），与当前微信 openid 绑定的 619/620 不同；按现有安全规则不自动合并、不放开校验。手机号授权和 `getuserphonenumber` 已成功返回（失败发生在命中手机号归属冲突之后），但完整手机号登录成功尚未达成。需业务决定是否人工合并，或由用户改用未被占用手机号的微信账号验收；不得绕过。
- **边界**：未操作生产、腾讯云、线上登记或 5177；未合并 main、未发布；未提交本地微信项目配置与无关未跟踪文件。旧 AppSecret 若确认外泄，先评估对线上的影响，由生产维护方安排重置及更新，5188 不自行重置。

## 登录

开发者工具使用 v13-registration/frontend。微信入口拿到登录凭证后服务器返回 WECHAT_NOT_CONFIGURED。手机号入口显示授权框，未代替用户同意。两条路由都先调用 codeToSession，配置缺失即终止，无法取得真实微信错误码。没有调用生产服务。

1. 核对微信开发者工具中项目 AppID、测试号或正式账号类型、主体手机号能力和隐私授权。只用对应的 AppSecret，勿在聊天、命令参数或日志中填写。
2. 在工程根目录运行 `powershell -NoProfile -File .\deploy\configure-wechat5188.ps1`。按提示隐藏输入。该工具限定本机 5188 验收容器，现有环境变量优先，不混用两套凭证。容器私有文件仅节点用户可读写，重启保留。禁止对含配置的容器执行镜像提交或导出。Windows 当前用户的 DPAPI 备份位于本机 LocalAppData 下的 Ygby5188。
3. 加 `-Check` 核对本地配置与项目匹配，不代表认证成功。重建容器后使用包含本轮代码的镜像，在原 Windows 用户下加 `-Restore` 恢复。生产仍只读取部署环境变量。
4. 隔离 PostgreSQL、模拟微信接口验证登录、手机号兑换、身份分离、退出和重登。不代替真实微信、通知模板、凭证回调和真机验证。

## 真机验收隔离

- 当前源码仅 develop 开发者工具使用 HTTP 5188。普通真机预览、体验和正式包使用原线上 HTTPS，禁止直接用该包执行验收写入。
- 准备独立验收域名、有效证书链、独立网络及隔离库副本，配置官方 request、downloadFile 合法域名及隐私声明。仅转发所需小程序 API 和公开图片，拒绝管理端、登记服务和预览管理接口。不要暴露数据库或本机 5188。保持 Host 及 X-Forwarded-Proto 正确。
- 执行 `node deploy/prepare-wechat-preview.js https://验收域名 独立新目录`，替换为实际小写 ASCII 域名，目录必须在仓库外。只导入新目录用于扫码，严禁将该目录用于正式发布。该副本固定指向验收 HTTPS，阻止跨域图片。未部署域名之前不生成二维码。
- 本人扫码授权后逐项检查双身份登录与重启、拨号、位置授权和拒绝、原生地图、复制地址至腾讯或高德、订阅通知、预约、接单及后台回显。当前已验证 29 个图片引用及 4 店坐标，未拨出电话。

## 发布与回滚

V001–V033 临时库迁移测试通过，5188 核实 V030–V033 关键对象。上轮备份、另库恢复与回滚演练有效。上线前独立备份数据库、上传目录、登记服务和历史照片。人工核对生产 Caddy，保留 /form/ 路由优先级与独立存储，仅切后台 upstream。出错先切回旧服务，再保全新写入、另库恢复。未连接生产或腾讯云。

当前已验证的一键登录、手机号登录和真机体验仅限测试号；客户 619 与阿姨 620 均通过真实手机号授权，店长 378 独立未变；V034 已应用于 5188 验收库。正式 AppID 与正式 HTTPS 环境仍未完成。业务资料缺口沿用夜间清单，未改人员、地址或照片。

## 上线剩余阻塞与建议顺序（V034 验收后）

1. **正式身份和凭证**：正式 AppID、该 AppID 对应的 AppSecret（只能由用户本人在隐藏窗口输入）、主体认证、隐私声明、手机号接口权限。当前明确继续使用测试号，未切换；正式上线前必须切换并重新做登录/手机号验收。此前外泄的 AppSecret 是否重置，先评估对线上服务的影响，由生产维护方安排。
2. **真机验收环境**：测试号的 LAN 真机体验已由用户确认正常，临时网关、独立实例、数据库副本及预览目录已清理。正式 AppID 的独立 HTTPS 环境、正式合法域名/隐私声明、正式主体手机号能力和高德/腾讯打开方式仍需在正式发布前重验；系统代理绕过后地图才能在开发者工具正常显示。
3. **真实业务资料核对**：当前 5 店、17 位公开展示老师、排除演示后 2 份公开阿姨、4 个已确认坐标；建国门缺地址/坐标/图，11 条老师资料未自动关联员工账号，另有演示标识、重复/缺失图和审核状态待业务确认。不补推算坐标、不自动绑定账号、不修改真实资料。
4. **微信订阅消息**：模板、合法域名、隐私和真实投递（本地仅站内通知/模拟接口，未验证真实订阅推送）。
5. **生产代理与登记系统保护**：人工核对生产 Caddy/反向代理、只切后台 upstream，保留 `/form/` 独立挂载及优先级、历史照片与上传目录；禁止暴露 5432/5188，禁止沿用含本地测试凭证的镜像或容器导出。未访问生产确认。
6. **生产备份、迁移与回滚**：对数据库、上传、登记服务、历史照片分别备份；V034 须在备份后单独审批并在维护窗口按序执行。回滚使用整库备份或逐项保全新写入后另库恢复；不能简单重新创建旧全局唯一手机号约束（619/客户与 378/店长已合法跨域同号）。V001–V034 临时库已演练，生产未执行。
7. **最终门禁**：本轮 `d1f7cb6` 的 GitHub `tests` CI 已成功；后续文档提交需看最新 run，`origin/main` `merge-tree` 无冲突（未合并）。正式上线还须 PR 审查、生产环境变量、全量回归、上线前检查与发布审批。
