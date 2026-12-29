# 文档总目录

- [V15 4 派单跟进防重复验](V15_ADMIN_PROGRESS.md)

- [V15 3 录入防重与多端验收](V15_ADMIN_PROGRESS.md)

- [V15 2 角色工作台与业务记录](V15_ADMIN_PROGRESS.md)

- [V15 1 本地录入及分组表单](V15_ADMIN_PROGRESS.md)

- [V14 发布候选技术收尾](V14_RC_TECH.md)

- [夜间验收 7 最终复测与上线门禁](V14_UI_PROGRESS.md#夜间验收-7-最终复测与上线门禁)

- [夜间验收 6 部署与回滚](V14_UI_PROGRESS.md#夜间验收-6-部署与回滚)

- [V14 · 夜间验收 5 隐私与性能](V14_UI_PROGRESS.md#夜间验收-5-隐私与性能)

- [V14 · 夜间验收 4 隔离业务与并发](V14_UI_PROGRESS.md#夜间验收-4-隔离业务与并发)

- [V14 · 夜间验收 3 后台角色与表单](V14_UI_PROGRESS.md#夜间验收-3-后台角色与表单)

- [V14 · 夜间验收 2 双端交互](V14_UI_PROGRESS.md#夜间验收-2-双端交互)

- [V14 · 夜间验收 1 数据一致性](V14_UI_PROGRESS.md#夜间验收-1-数据一致性)

- [V14 · 门店返回定位复核](V14_UI_PROGRESS.md#门店返回定位复核)

- [V14 · 总部电话与门店定位联调](V14_UI_PROGRESS.md#总部电话与门店定位联调)

- [V14 · 配置联动与回归断点](V14_UI_PROGRESS.md#配置联动与回归断点)

- [V14 · 后台工作台与角色验收](V14_UI_PROGRESS.md#后台工作台与角色验收)

- [V14 · 双端页面与加载反馈](V14_UI_PROGRESS.md#双端页面与加载反馈)

- [V14 · 双身份首页与设计规范](V14_UI_PROGRESS.md#双身份首页与设计规范)

先看[当前状态](01_CURRENT_PROJECT_STATUS.md)，找代码看[目录说明](DOCUMENT_INTRODUCTION.md)，查版本差异看[变更记录](09_CHANGELOG.md)。

## 按任务查找

- `DOCUMENT_INTRODUCTION.md`：快速了解项目主要目录和文件职责。
- `01_CURRENT_PROJECT_STATUS.md`：当前分支、已实现功能、未提交修改、stash、风险和待验证内容。
- `02_SYSTEM_ARCHITECTURE.md`：小程序、后台、Node.js、PostgreSQL、图片和数据流关系。
- `03_LOCAL_DEVELOPMENT_GUIDE.md`：本地启动、Docker、数据库、微信开发者工具、端口和常见问题。
- `04_ADMIN_BACKEND_GUIDE.md`：后台首页、hash 路由、各管理模块和日常操作。
- `05_MINIPROGRAM_GUIDE.md`：小程序客户端和阿姨端功能，分开说明。
- `06_API_REFERENCE.md`：当前后台和小程序 API。
- `07_DATABASE_AND_MIGRATIONS.md`：当前数据库表，以及 V001 到 V006 做了什么。
- `08_AUTH_AND_PERMISSIONS.md`：管理端、运营端、内部角色 `boss`/`operator` 和权限范围。
- `09_CHANGELOG.md`：V2、V3、V3.1、需求匹配、后台路由、首页和服务中心开发历史。
- `10_ROADMAP.md`：正式微信登录、订单闭环、服务器、大模型、一键识别、OCR 等计划。
- `11_TESTING_CHECKLIST.md`：自动测试和人工验收清单。
- `16_SERVICE_CONFIG_CONTRACT.md`：公司服务配置字段与小程序实际读取值的对应关系、默认值初始化和验收。

## 兼容入口

- `API_POSTGRES.md` -> `06_API_REFERENCE.md`
- `AUTH_AND_PERMISSIONS.md` -> `08_AUTH_AND_PERMISSIONS.md`
- `DATA_JSON_MIGRATION.md` -> `07_DATABASE_AND_MIGRATIONS.md`
- `PROJECT_LOG.md` -> `09_CHANGELOG.md`


## 2026-12-16 · V12 管理工作台（独立分支）

[使用、接口、权限、迁移与验收说明](15_OPERATIONS.md)。新增客户公池、分配留痕、跨店调用、签单收款及员工考核。先在副本执行 V021。

Backstage/public/operations.js、operations.css 负责工作台和导航，repositories/operations.js 负责事务及汇总，tests/operations.test.js 验证权限和金额。database/init/V021__operations.sql 保存操作、签单、私有收款凭证。

第一阶段权限、离职交接、财务审批、手机号查重和提醒见 [15 运营工作台](15_OPERATIONS.md#第一阶段--交接财务和客户跟进)。结构修复由 V028 管理。
