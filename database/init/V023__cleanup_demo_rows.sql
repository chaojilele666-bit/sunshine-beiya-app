-- 清理验收库中明显的演示/测试记录；按完整特征匹配，避免误删同 ID 的正常配置。
-- 这些记录会出现在小程序服务类型/服务中心和门店列表中，不能作为生产内容。

DELETE FROM service_modules
WHERE id = 15
  AND module_type = 'service'
  AND title = '123'
  AND summary = '123'
  AND icon_text = '122';

DELETE FROM service_modules
WHERE id = 16
  AND module_type = 'highlight'
  AND title = '11111'
  AND summary = '111'
  AND icon_text = '11111';

DELETE FROM stores
WHERE id = 12
  AND name = '1'
  AND phone = '1'
  AND address = '1';
