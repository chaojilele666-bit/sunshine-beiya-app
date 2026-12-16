-- 联调时以 V12-frontend 最新代码为基线，同步两处已变更的默认文案。
-- 只更新仍保持旧默认值的种子行，不覆盖后台自定义内容。

UPDATE service_modules
SET summary = '查看核验方式'
WHERE module_type = 'shortcut'
  AND target_value = 'ayi_service_top_actions'
  AND title = '实名认证'
  AND summary = '上传证件资料';

UPDATE service_modules
SET target_value = '{"profileButtonText":"完善资料","certButtonText":"证件核验"}'
WHERE module_type = 'highlight'
  AND target_type = 'ayi_service_job_top'
  AND target_value = '{"profileButtonText":"完善资料","certButtonText":"上传证件"}';
