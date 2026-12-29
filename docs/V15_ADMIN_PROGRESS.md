# V15 后台体验优化断点

基线 7de530f。分支 feature/v15-admin-ui。仅在 5188 备份恢复出的断网副本 v15check 做写入验收。截图在桌面 V15-后台验收。

## V15 1 本地录入及分组表单

阿姨与客户需求表单支持离线解析、逐项预览、确认覆盖、未保存提醒及定位无效字段。客户与需求沿用同一业务表单。
60 条样例通过。预期字段样本数为姓名 7、年龄 9、籍贯 6、年限 8、技能 7、工种 20、住家 7、薪资 8、到岗 5、电话 10、地址 14、预算 10、上户 9、家庭 7、客户名 7、城市 3。样例覆盖不代表真实识别率。
Edge 总部、店长、老师验证阿姨八区表单、手机布局、已有值默认跳过、拒绝覆盖、离开提醒。下一步整合列表与业务记录。

涉及文件：Backstage/public/app.js、Backstage/public/index.html、Backstage/public/v15.css、Backstage/public/v15.js、Backstage/public/intake.js、tests/v15-intake.test.js。
