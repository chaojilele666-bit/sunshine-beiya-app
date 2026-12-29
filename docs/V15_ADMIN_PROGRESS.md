# V15 后台体验优化断点

基线 7de530f。分支 feature/v15-admin-ui。仅在 5188 备份恢复出的断网副本 v15check 做写入验收。截图在桌面 V15-后台验收。

## V15 1 本地录入及分组表单

阿姨与客户需求表单支持离线解析、逐项预览、确认覆盖、未保存提醒及定位无效字段。客户与需求沿用同一业务表单。
60 条样例通过。预期字段样本数为姓名 7、年龄 9、籍贯 6、年限 8、技能 7、工种 20、住家 7、薪资 8、到岗 5、电话 10、地址 14、预算 10、上户 9、家庭 7、客户名 7、城市 3。样例覆盖不代表真实识别率。
Edge 总部、店长、老师验证阿姨八区表单、手机布局、已有值默认跳过、拒绝覆盖、离开提醒。下一步整合列表与业务记录。

涉及文件：Backstage/public/app.js、Backstage/public/index.html、Backstage/public/v15.css、Backstage/public/v15.js、Backstage/public/intake.js、tests/v15-intake.test.js。

## V15 2 角色工作台与业务记录

首页直达新增客户及需求。店长增加本店阿姨与待办，老师优先待办和推荐。阿姨档案支持快捷筛选、分页、低频操作折叠和按权限查看推荐、面试、档期变更。客户详情关联派单、推荐、面试及获授权的成交收款。
新增 GET /api/ayis/:id/recommendations，先校验档案及需求权限，再按当前需求范围筛选。保留档期历史原有总部及运营限制，店长和老师从列表摘要看档期。没有为阿姨另建跟进表。
隔离 PostgreSQL 和 Edge 验收。前端 109、后端 26 通过。三角色验证新增需求解析、阿姨历史及筛选。总部对临时阿姨、需求分别验证新增、查重、修改、回读、删除。下一步检查移动布局、其他模块与 5188 部署。

涉及文件：Backstage/public/app.js、Backstage/public/operations.js、Backstage/public/v15.js、Backstage/public/v15.css、Backstage/server.js、Backstage/tests/operations.test.js。
