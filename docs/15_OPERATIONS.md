# V12 后台工作台交接 · 2026-12-16

基线 V12-backend f55ce83。仅修改管理网页和本地服务，未更新微信小程序、原库或云端。原有每日数据、订单跟进和人工派单保留。

## 试运行

先在恢复的数据库副本确认 V013、V019、V020 和原有结构完整。用 psql -v ON_ERROR_STOP=1 -1 -f database/init/V021__operations.sql 对副本执行。V021 仅建 ops_events、ops_deals、ops_payments 和索引，无历史回填。绑定独立本机端口，NOTIFICATION_SCHEDULER_ENABLED=false，确认 DATABASE_URL 指向副本后在 Backstage 启动 node server.js。回退先停写和备份，切旧代码，保留新表，旧程序无法识别新台账，勿直接删表或覆盖已有订单。

## 页面与权限

工作台、客户管理、阿姨管理、业务办理、经营分析、系统管理分组。公池按需求编号区分。管理可直接分给店长或老师，店长限本店，老师可领取未分配客户，其他老师的客户只显示遮罩姓名和电话尾号。管理分配与订单派给阿姨分别记录。跨店调用限已认证可见阿姨，仅登记，不转移归属或改变排班。签单需要需求和订单权限。当前管理、本店店长及实际成交人按范围查凭证。技术人员沿用独立账号及模块授权，未新增技术角色。

## 接口

后台 Bearer 会话。GET /api/operations 返回 rows、staff、events、deals、follows、ayis、inventory、stats 等，无需求权限返回 limited。POST /api/operations/{claim,assign,call,sign,pay} 用 JSON 传需求 id，expected 为原负责人 ID，可传空。分配传 target，调用传 ayi，签单传 contract 新合同号、service、target 成交人、time 带时区、amount 元。收款传 time、amount、key UUID、可选 image PNG/JPEG data URL 最大 3MB。成功返回 ok，401 未登录、403 越权、400 输入错误、409 冲突。GET /api/operations/receipt/{付款ID} 单独鉴权返回 image。禁止暴露公网、导出或记录凭证。

签单一需求一合同，同事务新建订单。按北京时间今日、本月、累计汇总，金额统计单位分。员工按成交额降序，分次实收按到账时间。开发量仅员工录入需求，面试量按员工创建且填写面试方式。无自动提成、退款、上下户或床位管理。

## 验收与后续

MINI_TEST_DATABASE_URL 指定仅供创建和删除临时库的本机测试实例，执行 node --test Backstage/tests/*.test.js。13 项通过，含双身份、并发领取、越权、收款、跨月统计。四种账号 HTTP 读取及 24 个页面模板生成检查通过。未完成真实浏览器视觉及点击验收，需检查桌面与手机、切换账号、历史订单与台账一致性、转派后历史归属和跨店范围。当前列表前端分页，全量读取授权范围，正式放量前做服务端分页与性能测试。收款截图仅校验大小和文件头，生产前补解码校验。未部署。
