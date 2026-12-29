# V14 发布候选技术收尾

2026-12-29，release/v14-rc 起点 8098c5e（前一提交 b804abb），本轮配置脚本修复已提交 1764bbf 并在其后继续修订。已获取主分支并用 git merge-tree 检查，无冲突，未合并。基线 GitHub Actions 成功。

## 本轮续接：员工与小程序手机号身份域隔离（V034）

- **根因**：`user_accounts.phone` 是全局唯一，`miniprogramAuthRepository.findCandidate` 换码又查询全部角色。店长 378 已占用该手机号，故同一微信 openid 关联的客户 619、阿姨 620 在手机号登录时命中 `ACCOUNT_MERGE_REQUIRED`。这是跨身份域的唯一约束冲突，不应通过合并账号解决。
- **方案**：V034 删除全局 `user_accounts_phone_unique` 与旧全局已验证手机号索引，改为员工域（operator/boss/management/store_manager/store_staff）和小程序域（customer/ayi）两个局部唯一索引。小程序候选账号查询只允许 `customer/ayi`；后台登录回退只允许员工角色；员工手机号唯一性只检查员工域及 `backstage_accounts`。同一手机号可以在员工域与小程序域各有一个独立账号，域内仍唯一。不会自动合并任何账号，不改变权限、审核、微信角色关联或历史业务数据。另一小程序账号占用同一手机号（非本 openid 已关联账号）仍返回 409 人工核对，不自动合并。
- **隔离验证**：在临时库从验收库快照恢复后执行 V034；前后 41 个账号、2 条微信角色关联、307 条会话及账号/关联数据哈希完全一致。事务内将 619 手机号设为与 378 相同成功且同号账号数为 2，回滚后 `phone_verified_at` 行数仍为 0。后台测试 26 项全过（新增同号店长/老师、客户/阿姨、手机号登录、账号不合并、员工登录不解析小程序账号等断言），前端测试 48 项通过。
- **5188 应用**：先备份验收库为 `C:\Users\24225\Desktop\yangguang\v14-wechat-acceptance-backups\acceptance-pre-v034-20261229-103358.dump`（SHA-256 `C31D41A44F4392C4B73EE749E68637CA913F54F70B802F3E1491BC36A941C4E4`），再以单事务执行 V034；迁移前后数据哈希和计数一致。更新 5188 容器 `authRepository.js`、`miniprogramAuthRepository.js` 两个运行文件（与仓库 SHA-256 一致）并重启，健康接口 200，`configure-wechat5188.ps1 -Check` 仍显示凭证已加载；微信测试号配置未改。
- **真实验证**：用户本人再次允许手机号授权后，5188 上的客户账号 619 通过手机号登录成功：`phone_verified_at` 与 `last_login_at` 已写入，新增有效会话，Mine 显示已登录；店长 378 仍为 store_manager、`phone_verified_at` 为空、`login_count` 为 0，手机号仍存在（未自动合并）；阿姨 620 的旧登录计数未被改动。未调用或改动生产、5177、腾讯云及线上登记。
- **回滚**：迁移不改任何行，但回滚应恢复上述 V034 前完整备份，不能直接重新创建全局唯一索引（619 与 378 现在合法共享手机号）。如只回退代码、不恢复库，旧代码会再次对 619 报同号冲突。
- **待续**：阿姨 620 的手机号登录复验、正式 AppID、真机/HTTPS 及后续发布清单。账号和数据在 V034 前无跨域同号，当前唯一新增同号是 619 与 378。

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

当前已验证的一键登录仅限测试号；手机号授权命中账号归属冲突、未完成成功登录，正式 AppID、独立 HTTPS 及真机验收仍未完成。业务资料缺口沿用夜间清单，未改人员、地址或照片。
