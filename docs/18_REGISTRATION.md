# 5188 登记导入与审核

先核对 5188 容器使用 sunshine_beiya_ops_acceptance。用 pg_dump -Fc 备份到仓库外，以 pg_restore -f /dev/null 完整读取并核对副本 SHA-256。应用版本依赖 database/init/V031__registration_profiles.sql。

在本机 PowerShell 运行 Backstage/scripts/readRegistration.ps1，按提示隐藏输入口令。脚本通过登记页的 review 接口按最新顺序读取列表和原始图片，打印当前用户专用目录。每次使用新目录，保留数字文件名。

以仓库根目录为工作目录，使用 Node 22 和 Backstage 的依赖。在验收容器网络内将项目的 Backstage/scripts 和 database/init 按相对路径挂载，登记目录只读挂载为 /forms。使用现有验收配置，POSTGRES_HOST 为 sunshine-beiya-postgres，POSTGRES_DB 为 sunshine_beiya_ops_acceptance，使用独立 PostgreSQL 变量连接。

1. 运行 `node Backstage/scripts/importRegistration.js /forms`。预览在事务中回滚，检查新增、去重和异常计数。
2. 加上 `--apply` 写入，随后重新预览确认新增为零。按门店规范名、来源 ID 和人员手机号去重，重复或冲突资料由总部核对。新门店默认隐藏，缺表时只建门店条目。
3. 总部负责人在门店编辑页的“线上登记”区单条保存。原始资料和照片独立存储。人员仅在姓名、手机号、岗位与归属匹配时关联已有账号。账号开通和授权沿用人员审批流程。
4. 门店可见且登记审核通过、取得公开授权时展示对应内容。门店登记待审期间该门店从公开目录隐藏。人员使用对外称呼，服务电话中的手机号也会被过滤。撤回授权后旧图片地址返回 404。
5. 验证数据库健康、匿名访问、不同角色权限和小程序门店详情。备份、导出和日志按本地私有资料管理。
