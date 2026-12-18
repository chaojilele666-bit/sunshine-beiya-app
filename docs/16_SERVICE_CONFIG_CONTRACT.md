# 公司服务配置与小程序默认值契约

更新时间：2026-12-16

后台“公司服务配置”必须按小程序实际读取的字段保存，不能只根据后台表单改字段名。本轮逐个对照了 `frontend/pages/home/home.js`、`service/service.js`、`stores/stores.js`、`mine/mine.js`、`about/about.js` 的读取逻辑。

## 后台字段与读取契约

### targetType / targetValue 被占用的分区

服务模块分组依赖 `module_type` + `target_type` 或 `target_value`。因此不能把这两个列直接当业务文案列使用。后台用 `serviceModuleFieldCodecs` 在表单和实际存储之间转换：

| 分区 | 实际存储 |
| --- | --- |
| 客户首页 / 顶部主视觉 | `target_value = {"primaryButtonText","primaryButtonTarget","primaryTargetType","secondaryButtonText","secondaryButtonTarget","secondaryTargetType"}` |
| 客户首页 / 公司服务概览 | `target_value = {"targetType","targetValue"}`；`targetType` 是分区标识 `customer_home_overview`，卡片点击目标写在 JSON 中 |
| 阿姨首页 / 完善资料提示区 | `target_value = {"profileButtonText","certButtonText"}` |
| 阿姨首页 / 推荐工作区域 | `target_value = {"moreText","limit"}`；数量 1-20 |
| 阿姨服务页 / 找工作顶部说明 | `target_value = {"profileButtonText","certButtonText"}` |
| 客户服务页 / 阿姨列表展示 | `target_value = {"showRating","showAge","showExperience","showHometown","showIntro","showSalary","showSchedule","emptyTitle","emptyDescription"}`；`icon_text` 保留显示项逗号列表 |
| 门店页 / 页面与筛选配置 | `target_value = {"searchPlaceholder","districts","showCanStayFilter","emptyText"}` |
| 门店页 / 门店操作配置 | `target_value = {"navigationButtonText","phoneButtonText","detailHint","navigationUnavailableText","showNavigationButton","showPhoneButton"}` |
| 阿姨“我的” / 资料审核区域 | `target_value = {"incompleteText","pendingText","approvedText","rejectedText","buttonText"}` |
| 阿姨“我的” / 提示横幅 | `target_value` 是跳转目标；分区标识仍保持 `target_type='ayi_mine_tip_banner'` |
| 客户服务页 / 功能入口 | `icon_text` 是筛选参数（家政服务类型）；`target_value` 仍为分组标识 `customer_service_actions`；`targetType=demand` 直接进入需求表单，其余目标按 `icon_text` 筛选 |

其他分区直接使用 `title / summary(description) / iconText / targetValue / sort / visible`，后台字段名已按小程序读取含义调整。客户首页快捷入口额外支持图标底色（`theme`），公司服务概览支持图标、底色和点击跳转，阿姨服务页顶部入口支持自定义图标。

### 尚未初始化默认记录的分区

- `service-page/customer/actions`：默认内容包含当前服务类型列表，不固化；后台新增配置后覆盖默认。
- `home/customer/overview`、`about-page/service-flow`、`about-page/service-guarantee`：小程序没有实际生效的默认对象（`about` 中旧的 `DEFAULT_PROCESS`/`DEFAULT_GUARANTEES` 当前没有被使用），不初始化；需要展示时由后台新增。

## 默认值初始化

`database/init/V022__service_module_defaults.sql` 初始化 29 个分区、49 条小程序默认配置，来自前端当前实际生效的常量/兜底逻辑：

- 客户首页顶部主视觉、服务流程、快捷入口；阿姨首页顶部/完善资料提示/推荐工作；
- 阿姨首页快捷入口（2 条）和功能导航（3 条）：带 `{count}` 占位符，由小程序按实时申请数量替换，避免把数量写死；
- 客户服务页搜索、筛选、阿姨列表；阿姨服务页顶部入口/找工作说明/工作列表/接单文案；
- 门店页筛选与操作配置；
- 关于页公司介绍与客服；
- 客户/阿姨“我的”顶部、快捷入口、需求/预约/接单空状态、资料审核提示、阿姨提示横幅。

规则：

- 只有该分区完全没有数据时才插入；已有自定义配置不会覆盖。
- 每条默认值都带前端常量来源注释。
- `icon_text` 需要存放显示项/区域列表，从 `varchar(20)` 扩到 `varchar(255)`；不涉及数据重写。
- 小程序前端没有使用的默认对象（关于页旧 `DEFAULT_PROCESS`/`DEFAULT_GUARANTEES`）不会写入数据库。
- 客户功能入口仍使用动态默认内容（含前两个家政服务类型），不写死；后台新增配置后覆盖。

与 V12-frontend 最新代码联调时，前端默认文案已更新两处：`ayi_service_top_actions` 的“实名认证”说明为“查看核验方式”，`ayi_service_job_top` 的证件按钮为“证件核验”。`V024__sync_v12_frontend_defaults.sql` 仅同步仍保持旧默认值的种子行，不覆盖已自定义内容。

`database/init/V023__cleanup_demo_rows.sql` 按完整内容特征清理演示记录：`service_modules` 的 `123`、`11111` 和名为 `1` 的门店。仅在原库副本验收，未改原库。

## 小程序端兼容修正

只修正配置读取，不改页面结构、流程和样式：

- `frontend/pages/home/home.js`：首页旧快捷入口兜底只读取没有分组值的旧数据，避免其他页面的快捷入口分组进入客户首页。
- `frontend/pages/home/home.js`：阿姨首页快捷入口/功能导航标题和说明支持 `{count}` 实时申请数量占位；公司服务概览的点击目标从 `targetValue` JSON 读取（`none` 不跳转）。
- `frontend/pages/service/service.js`：找工作顶部说明从 `targetValue` 的 JSON 读取两个按钮文案；客户功能入口优先用 `iconText` 作为筛选参数。
- `frontend/pages/mine/mine.js`：阿姨提示横幅把可配置的 `target_value` 还原为点击目标，不再把分区标识当跳转目标。

## 验证

- 29 个默认分区（49 条）在后台的卡片数量与编辑表单值逐项核对，JSON 配置保存往返后字段不变；概览/快捷入口主题、图标及动态 `{count}` 均已核对。
- 用前端源码 VM 实际执行构建函数：种子配置产出的默认内容与前端默认对象一致；首页快捷入口兜底不串组；阿姨首页快捷入口/导航按实时申请数量替换 `{count}`；概览点击目标从 JSON 读取；客户功能入口按 `iconText` 筛选；阿姨提示横幅跳转目标为 `ayi_profile`。
- 后端自动测试（mini + operations）通过。
- 浏览器验收：桌面 1440 与手机布局、角色权限、保存响应、无控制台错误；详细脚本见 `ops-acceptance/browser/ux-default-config-audit.js`。

## 已知限制

- 门店 `1`（东城安定门服务点）和 `9`（朝阳服务联络点）的历史图片文件在本地和原桌面项目都找不到；后台仍提示重新上传，不能凭空补图。
- 门店 `10` 的缺失图片已从原桌面项目补回 `Backstage/public/uploads/stores/`。
- `home/customer/overview`、`about-page/service-flow`、`about-page/service-guarantee` 没有实际默认内容；`service-page/customer/actions` 清空配置后会回到小程序动态默认入口；阿姨首页快捷入口/导航清空后回到动态默认入口。
