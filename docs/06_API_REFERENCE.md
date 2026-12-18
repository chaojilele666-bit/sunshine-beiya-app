# API 参考（V12 后端 8b42e77）

Base URL：`http://localhost:5177/api`

## 通用约定

- JSON 字段使用 camelCase。
- 受保护接口使用 `Authorization: Bearer <token>`。
- 成功响应通常包含 `ok: true`；失败响应包含 `ok: false`、`error`，部分包含 `code`、`detail`。
- 不在日志、URL 或文档中记录 token。需求访问凭证只通过 `X-Demand-Access-Token` 请求头传递。

## 已实现：健康检查与认证

| 接口 | 认证 | 请求字段 | 主要返回字段 |
| --- | --- | --- | --- |
| `GET /health/database` | 否 | - | `ok`, `source`, `database`, `result` |
| `POST /auth/login` | 否 | `identifier`, `password` | `ok`, `token`, `expiresAt`, `user`, `role`, `permissions` |
| `POST /auth/wechat-login` | 否 | `code`, `role`, `source` | `ok`, `token`, `expiresAt`, `user` |
| `POST /auth/wechat-phone-login` | 否 | `loginCode`, `phoneCode`, `role`, `source` | `ok`, `token`, `expiresAt`, `user` |
| `GET /auth/me` | 是 | - | `ok`, `user`, `allowedResources`, `canUseBackstage` |
| `POST /auth/logout` | 是 | - | `ok` |
| `POST /auth/change-password` | 是 | `currentPassword`, `newPassword`, `confirmPassword` | `ok`, `user` |

微信登录路由已存在，但本地环境未配置 `WECHAT_MINIPROGRAM_APPID` / `WECHAT_MINIPROGRAM_SECRET` 时不可用。

微信和手机号登录均应发送 `role`（`customer` 或 `ayi`）。后端 `8b42e77` 验证微信身份后按 V020 映射选择或创建对应账号。已绑定同一微信另一角色的手机号不会重复写入。前端 `185243f` 校验 `user.role`，不匹配时拒存并尝试注销返回的会话。旧后台 `8f3b437` 可能返回先前绑定的角色。

| 登录异常 | 处理 |
| --- | --- |
| 400 `INVALID_MINIPROGRAM_ROLE` | 检查角色值 |
| 403 `ACCOUNT_DISABLED` | 停用账号不能登录 |
| 409 `ACCOUNT_MERGE_REQUIRED` | 身份或手机号归属冲突，交由人工核对 |
| 503 `WECHAT_SCHEMA_OUTDATED` | 账号写入缺列时核查迁移。缺表时另查 V020 是否执行 |

## 已实现：小程序公共展示

### `GET /miniprogram`

返回字段：

- 顶层：`source`, `ayis`, `demands`, `stores`, `serviceModules`, `banners`, `companyProfile`。
- `ayis[]`：`id`, `image`, `name`, `phone`, `source`, `age`, `hometown`, `serviceType`, `experience`, `liveType`, `salary`, `availableTime`, `skills`, `storeId`, `featured`, `featuredTitle`, `status`, `intro`, `visible`, `serviceStatus`, `availableFrom`, `availableTo`, `preferenceRegions`, `preferenceServices`, `minSalary`, `maxSalary`, `recommendable`, `createdAt`, `updatedAt` 等。
- `demands[]`：`id`, `customerName`, `phone`, `source`, `serviceType`, `city`, `address`, `startTime`, `budget`, `familyInfo`, `consultant`, `followNote`, `status`, `assignedOperatorId`, `lastFollowedUpAt`, `nextFollowUpAt`, `createdAt`, `updatedAt` 等。
- `stores[]`：`id`, `image`, `name`, `district`, `address`, `phone`, `area`, `tags`, `canStay`, `visible`, `intro`, `businessHours`, `managerName`, `managerTitle`, `managerImage`, `managerIntro`, `staffCount`, `consultantCount`, `ayiCount`, `teamIntro`, `latitude`, `longitude`, `createdAt`, `updatedAt`。
- `serviceModules[]`：`id`, `title`, `summary`, `image`, `moduleType`, `iconText`, `iconImage`, `theme`, `targetType`, `targetValue`, `sort`, `visible`, `createdAt`, `updatedAt`。
- `banners[]`：`id`, `title`, `subtitle`, `image`, `targetType`, `sort`, `visible`, `createdAt`, `updatedAt`。
- `companyProfile`：`companyName`, `shortName`, `companyLogo`, `defaultCity`, `introduction`, `customerServicePhone`, `address`, `businessHours`。

PostgreSQL 正常时 `source=postgres`。数据库异常时当前服务仍可能返回 `200`，并以 `source=data-json-fallback`、`databaseUnavailable=true` 标识降级数据。

### 服务目录

| 接口 | 主要返回字段 |
| --- | --- |
| `GET /service-categories` | `source`, `data[]`；条目含 `id`, `code`, `name`, `description`, `sortOrder`, `isActive`, `createdAt`, `updatedAt` |
| `GET /service-items` | `source`, `data[]`；条目含 `id`, `categoryId`, `categoryCode`, `categoryName`, `code`, `name`, `unit`, `basePriceMin`, `basePriceMax`, `isActive`, `createdAt`, `updatedAt` |
| `GET /service-catalog` | `source`, `data.categories[]`, `data.items[]` |

## 已实现：客户需求与推荐

| 接口 | 请求 | 主要返回字段 |
| --- | --- | --- |
| `POST /miniprogram/demands` | 必填 `customerName`, `phone`, `address`, `startTime`；可含 `serviceType`, `city`, `budget`, `familyInfo`, `consultant`, `followNote` | `ok`, `demandId`, `accessToken`, `demand` |
| `GET /miniprogram/demands/:id` | 请求头 `X-Demand-Access-Token` | `ok`, `demand` |
| `GET /miniprogram/demands/:id/matches` | 请求头 `X-Demand-Access-Token` | `ok`, `demandId`, `matches[]` |
| `POST /miniprogram/demand-matches/:id/decision` | 请求头同上；`decision` 为 `confirm` 或 `reject` | `ok`, `match` |

`demand` 含 `id`, `customerName`, `phone`, `source`, `serviceType`, `city`, `address`, `startTime`, `budget`, `familyInfo`, `consultant`, `followNote`, `status`, `createdAt`, `updatedAt`。

`matches[]` 含 `id`, `demandId`, `ayiId`, `status`, `recommendNote`, `customerDecisionAt`, `createdAt`, `updatedAt`, `ayi`；其中 `ayi` 为公开阿姨资料。

## 已实现：小程序登录业务接口

以下接口均要求 `customer` 或 `ayi` 的 Bearer token，并按登录账号的数据归属隔离：

| 接口 | 身份 | 请求字段 | 主要返回字段 |
| --- | --- | --- | --- |
| `POST /miniprogram/appointments` | `customer` | `ayiId`, `customerName`, `phone`, `date`, `address`；可选 `note` | `id`, `ayiId`, `ayiName`, `role`, `name`, `phone`, `date`, `address`, `status`, `createdAt` |
| `POST /miniprogram/ayi-profile` | `ayi` | `name`, `phone`, `age`, `experience`, `serviceType`；可选 `skills`, `liveType`, `hometown`, `salary`, `availableTime`, `intro` | `id`, `name`, `phone`, `age`, `hometown`, `experience`, `skills`, `intro`, `status`, `salary`, `serviceType`, `liveType`, `availableTime` |
| `POST /miniprogram/applications` | `ayi` | `demandId` | `id`, `demandId`, `serviceType`, `startTime`, `budget`, `status`, `createdAt`, `customerAddress` |
| `GET /miniprogram/me` | `customer` / `ayi` | - | 客户：`ok`, `demands`, `appointments`；阿姨：`ok`, `profile`, `applications` |

客户只能读取自己账号创建的需求和预约；阿姨只能读取自己绑定的档案和申请。旧 V10 需求若没有账号归属，只能继续通过原 `X-Demand-Access-Token` 访问，不能按手机号自动认领。

公开 `GET /miniprogram` 只返回展示所需字段：阿姨不返回手机号、证件、账号归属和内部维护字段；需求不返回客户姓名、手机号、详细地址、家庭情况、顾问和跟进备注。自由文本疑似包含电话或详细地址时返回“请咨询顾问”。

## 已实现：消息通知

以下接口需要登录：

- `GET /notifications`：返回 `ok`, `items`, `total`, `page`, `pageSize`, `totalPages`。
- `GET /notifications/unread-count`：返回 `ok`, `count`。
- `PUT /notifications/:id/read`：返回 `ok`, `notification`。
- `PUT /notifications/read-all`：返回 `ok`。
- `GET /notifications/subscription-config`：返回 `ok`, `templates`。

`items[]` 含 `id`, `recipientUserId`, `recipientRole`, `messageType`, `title`, `summary`, `entityType`, `entityId`, `storeId`, `pagePath`, `pageParams`, `isRead`, `readAt`, `scheduledAt`, `createdAt`, `updatedAt`。

## 已实现：后台接口

- 通用资源：`/accounts`, `/ayis`, `/demands`, `/appointments`, `/applications`, `/orders`, `/orderDispatches`, `/stores`, `/serviceModules`, `/banners`。
- 管理端：`GET /dashboard`, `GET /auditLogs`, `GET|PUT /company-profile`。
- 账号管理：`/auth/staff-accounts` 及新增、编辑、重置密码、停用、启用、解锁、强制退出操作。
- 推荐管理：`GET|POST /demands/:id/matches`, `POST /demandMatches/:id/expire`。

具体读写权限由角色、账号权限和门店数据范围共同决定。

## 尚未实现或当前不可用

1. 客户确认推荐后自动生成预约或订单尚未实现。
2. 客户决策历史接口尚未实现。
3. 客户侧订单列表、订单详情和订单进度接口尚未实现。
4. 正式微信账号与客户/阿姨业务资料的完整绑定流程尚未完成；现有微信登录依赖环境配置。
5. 忘记密码/自助找回密码接口尚未实现。
6. V11 的 HTTPS 入口已部署，V12 云端兼容性和正式上传能力尚待验证。
7. 线上支付、支付回调、退款、分账、对账接口均未实现，`payStatus` 仅为历史展示字段。
8. OCR、一键识别、大模型资料提取和需求解析接口未实现。


## 2026-12-16 · V12 管理工作台（独立分支）

[使用、接口、权限、迁移与验收说明](15_OPERATIONS.md)。新增客户公池、分配留痕、跨店调用、签单收款及员工考核。先在副本执行 V021。
