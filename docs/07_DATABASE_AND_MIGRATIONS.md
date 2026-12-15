# 数据库和迁移

## 本地数据库

- Docker 服务：`postgres`
- 容器名：`sunshine-beiya-postgres`
- 数据库：`sunshine_beiya`
- 端口：`5432`

## 当前主要业务表

- `backstage_accounts`
- `user_accounts`
- `auth_sessions`
- `ayis`
- `demands`
- `demand_matches`
- `appointments`
- `applications`
- `orders`
- `order_dispatches`
- `stores`
- `service_modules`
- `banners`
- `audit_logs`

## V001

初始核心业务规划表，包含 `customers`、`housekeepers`、`service_orders`、`manual_dispatches` 等标准化表。

当前 V2/V3 实际业务流程不以这些表为主。

## V002

后台资源表：

- 账号
- 阿姨
- 需求
- 预约
- 申请
- 订单
- 派单
- 门店
- 服务模块
- 轮播
- 审计日志

## V003

认证和权限：

- `user_accounts`
- `auth_sessions`
- 密码哈希
- token 哈希
- 登录失败限制
- 微信 openid/unionid 预留字段

## V004

门店详情字段和阿姨门店关联：

- 门店介绍
- 营业时间
- 店长信息
- 团队规模
- 经纬度
- 阿姨所属门店和金牌推荐字段
- 演示阿姨关联门店时不依赖固定 `stores.id=1`，通过门店名称查找实际门店 ID；找不到门店时允许 `store_id=NULL`。

## V005

客户需求匹配：

- `demands.customer_access_token_hash`
- `demand_matches`
- `(demand_id, ayi_id)` 唯一约束
- 匹配状态：已推荐、客户已确认、客户已拒绝、已失效

## V006

服务中心字段：

- `module_type`
- `icon_text`
- `icon_image`
- `theme`
- `target_type`
- `target_value`

V006 还会补充可编辑的默认服务中心记录。

## V007

公司基础信息单条配置：

- `company_profile`
- 公司名称
- 公司简称
- 公司简介
- 客服电话
- 公司地址
- 营业时间

迁移文件显式设置 `client_encoding='UTF8'`，避免中文默认值在本地执行时被错误编码。

## V008

首页快捷入口：

- 扩展 `service_modules.module_type` 约束，允许 `shortcut`
- 默认快捷入口：找阿姨、发布需求、客服咨询、公司介绍
- 复用 `title`、`summary`、`icon_text`、`icon_image`、`theme`、`target_type`、`target_value`、`sort`、`visible`

## V009 至 V019

| 编号 | 涉及范围 |
| --- | --- |
| V009、V010 | 需求分配与跟进、阿姨可用性和工作偏好 |
| V011、V012 | 公司公开字段、预约面试字段 |
| V013 | 小程序微信登录字段及唯一索引。缺字段时新账号写入可能失败 |
| V014、V018 | 通知相关结构，按两个脚本各自定义核对 |
| V015、V016 | 后台员工认证、角色和门店数据范围 |
| V017 | 操作归属和每日统计 |
| V019 | `applications.applicant_account_id` 关联账号。同一非空账号和需求组合唯一，需求与预约增加创建人查询索引 |

## V020 双身份（V12-backend）

[迁移脚本](https://github.com/chaojilele666-bit/sunshine-beiya-app/blob/8b42e77031c81b2ea5b07fdc518dd067a4666f6f/database/init/V020__miniprogram_wechat_roles.sql) 在后端分支。前端基线自带的 SQL 到 V019。启动双身份联调前核对后台来源。

- `miniprogram_wechat_roles` 以 `(openid, role)` 为主键，角色限 `customer`、`ayi`。每个 `account_id` 只能关联一次，复合外键保证关联账号角色匹配。
- 从旧账号回填非空微信标识，冲突行会跳过。验收要核对旧账号映射覆盖率，不能只看脚本执行成功。
- 新角色使用独立账号。保留原客户归属和手机号唯一约束。

### 已有数据库升级

[SQL 目录](../database/init/)中的文件表示代码包含的结构。已有数据卷启动后，需逐项核对字段、索引、约束和回填结果。仅看到 V019 或健康检查成功，不能证明 V013 已完整执行。

1. 核对目标库和运行分支。备份后在隔离副本恢复，核对表记录数、唯一键冲突和历史账号归属。
2. 只应用已审查的缺失迁移，检查事务边界和回滚方案。保留已有账号 ID，禁止按手机号批量合并账号。
3. 验证登录、历史记录和跨身份访问。2026-12-15 本机反馈已完成 V020 原库迁移，详见[变更记录](09_CHANGELOG.md)。无需重复执行，仍需重启新版后台并验证真实微信登录。

## data.json

`Backstage/data.json` 保留为迁移来源、历史备份和只读兜底参考。正常后台写入使用 PostgreSQL。
