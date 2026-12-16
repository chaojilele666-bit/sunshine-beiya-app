-- 公司服务页面配置默认值：来自当前小程序前端实际使用的默认内容。
-- 仅在该分区完全没有数据时初始化；已有自定义配置不会覆盖。
-- 小程序前端未使用的默认对象（如 about 的 DEFAULT_PROCESS）不在此初始化，
-- 动态默认值（申请数量等）保持由小程序计算，不在后台固化。
-- 后台的显示项/区域项列表存放在 icon_text；原 varchar(20) 容不下完整列表，先扩到 varchar(255)。
ALTER TABLE service_modules ALTER COLUMN icon_text TYPE varchar(255);

-- 来源：frontend/pages/home/home.js DEFAULT_PROCESS
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('提交需求', '填写服务类型、地址和时间', '1', '', NULL, 'customer_home_flow', '', 10, true, 'highlight'),
  ('顾问匹配', '根据家庭情况推荐合适阿姨', '2', '', NULL, 'customer_home_flow', '', 20, true, 'highlight'),
  ('预约面试', '线上提交预约，线下确认上户', '3', '', NULL, 'customer_home_flow', '', 30, true, 'highlight')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'highlight' AND target_type = 'customer_home_flow');

-- 来源：frontend/pages/home/home.js DEFAULT_CUSTOMER_HERO（按钮和跳转保存为 targetValue JSON）
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('找靠谱阿姨，先看档案再预约', '保姆、月嫂、育儿嫂、小时工，一站式匹配', '', '', NULL, 'customer_home_hero', '{"primaryButtonText":"发布需求","primaryButtonTarget":"demand","primaryTargetType":"demand","secondaryButtonText":"找阿姨","secondaryButtonTarget":"find_ayi","secondaryTargetType":"find_ayi"}', 0, true, 'highlight')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'highlight' AND target_type = 'customer_home_hero');

-- 来源：当前首页 fallback 使用的旧 shortcut 数据（id 11-14），转为 customer_home_shortcuts 分组，保证小程序展示不变
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('找阿姨', '查看认证档案', '找', '', 'green', 'find_ayi', 'customer_home_shortcuts', 5, true, 'shortcut'),
  ('发布需求', '顾问快速匹配', '需', '', 'mint', 'demand', 'customer_home_shortcuts', 10, true, 'shortcut'),
  ('客服咨询', '电话沟通需求', '客', '', 'blue', 'customer_service', 'customer_home_shortcuts', 15, true, 'shortcut'),
  ('公司介绍', '了解流程与保障', '介', '', 'warm', 'about', 'customer_home_shortcuts', 20, true, 'shortcut')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'shortcut' AND target_value = 'customer_home_shortcuts');

-- 来源：frontend/pages/home/home.js DEFAULT_AYI_TOP
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('阿姨接单', '今日可申请工作', '', '', NULL, 'ayi_home_top', '', 0, true, 'highlight')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'highlight' AND target_type = 'ayi_home_top');

-- 来源：frontend/pages/home/home.js defaultAyiQuickEntries（{count} 由小程序按实时申请数量替换）
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('个人资料', '经验、薪资、服务类型', '', '', NULL, 'ayi_profile', 'ayi_home_quick', 10, true, 'shortcut'),
  ('我的接单', '{count} 条申请', '', '', NULL, 'applications', 'ayi_home_quick', 20, true, 'shortcut')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'shortcut' AND target_value = 'ayi_home_quick');

-- 来源：frontend/pages/home/home.js defaultAyiNavItems（{count} 由小程序按实时申请数量替换）
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('工作', '', '', '', NULL, 'work', 'ayi_home_nav', 10, true, 'shortcut'),
  ('我的接单 {count}', '', '', '', NULL, 'applications', 'ayi_home_nav', 20, true, 'shortcut'),
  ('实名认证', '', '', '', NULL, 'certs', 'ayi_home_nav', 30, true, 'shortcut')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'shortcut' AND target_value = 'ayi_home_nav');

-- 来源：frontend/pages/home/home.js DEFAULT_AYI_PROFILE_PROMPT（按钮文案保存为 targetValue.profileButtonText / certButtonText）
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('完善资料，优先推荐', '', '资料', '', NULL, 'ayi_home_profile_prompt', '{"profileButtonText":"资料","certButtonText":"证件"}', 0, true, 'highlight')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'highlight' AND target_type = 'ayi_home_profile_prompt');

-- 来源：frontend/pages/home/home.js DEFAULT_AYI_RECOMMENDED_JOBS（文案和数量保存为 targetValue.moreText / limit）
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('今日推荐工作', '', '查看更多', '', NULL, 'ayi_home_recommended_jobs', '{"moreText":"查看更多","limit":3}', 0, true, 'highlight')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'highlight' AND target_type = 'ayi_home_recommended_jobs');

-- 来源：frontend/pages/service/service.js DEFAULT_CUSTOMER_TOP
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('阿姨姓名/籍贯/工种', '', '', '', NULL, 'customer_service_search_top', '', 0, true, 'highlight')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'highlight' AND target_type = 'customer_service_search_top');

-- 来源：frontend/pages/service/service.js DEFAULT_FILTER_ITEMS
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('从业年限', '', '', '', NULL, 'customer_service_filter', '', 10, true, 'highlight'),
  ('价格', '', '', '', NULL, 'customer_service_filter', '', 20, true, 'highlight'),
  ('人气', '', '', '', NULL, 'customer_service_filter', '', 30, true, 'highlight'),
  ('筛选', '', '', '', NULL, 'customer_service_filter', '', 40, true, 'highlight')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'highlight' AND target_type = 'customer_service_filter');

-- 来源：frontend/pages/service/service.js DEFAULT_AYI_LIST_CONFIG
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('暂时没有符合条件的阿姨', '换个工种或关键词再试试。', 'rating,age,experience,hometown,intro,salary,schedule', '', NULL, 'customer_service_ayi_list', '{"showRating":true,"showAge":true,"showExperience":true,"showHometown":true,"showIntro":true,"showSalary":true,"showSchedule":true,"emptyTitle":"暂时没有符合条件的阿姨","emptyDescription":"换个工种或关键词再试试。"}', 0, true, 'highlight')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'highlight' AND target_type = 'customer_service_ayi_list');

-- 来源：frontend/pages/service/service.js DEFAULT_AYI_SERVICE_TOP_ACTIONS
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('加入阳光北亚', '完善个人资料', '', '', NULL, 'ayi_profile', 'ayi_service_top_actions', 10, true, 'shortcut'),
  ('实名认证', '查看核验方式', '', '', NULL, 'ayi_certificates', 'ayi_service_top_actions', 20, true, 'shortcut')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'shortcut' AND target_value = 'ayi_service_top_actions');

-- 来源：frontend/pages/service/service.js DEFAULT_AYI_JOB_TOP（按钮文案保存为 targetValue JSON）
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('今日工作机会', '按工种、区域、预算筛选合适上户单。', '找工作', '', NULL, 'ayi_service_job_top', '{"profileButtonText":"完善资料","certButtonText":"证件核验"}', 0, true, 'highlight')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'highlight' AND target_type = 'ayi_service_job_top');

-- 来源：frontend/pages/service/service.js DEFAULT_AYI_JOB_LIST_CONFIG
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('工作列表展示', '换个工种看看，后续后台可以随时更新今日工作。', 'serviceType,budget,address,startTime,status,familyInfo', '', NULL, 'ayi_service_job_list', '', 0, true, 'highlight')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'highlight' AND target_type = 'ayi_service_job_list');

-- 来源：frontend/pages/service/service.js DEFAULT_AYI_APPLY_CONFIG（另含 target_value='已申请接单'）
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('申请接单', '请先完善个人资料', '已申请', '', NULL, 'ayi_service_apply_action', '已申请接单', 0, true, 'highlight')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'highlight' AND target_type = 'ayi_service_apply_action');

-- 来源：frontend/pages/stores/stores.js DEFAULT_FILTER_CONFIG
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('搜索门店/小区/大厅名称', '没有符合条件的门店，换个条件试试', '东城区,朝阳区,海淀区,丰台区,通州区,西城区', '', NULL, 'stores_page_filter', '{"searchPlaceholder":"搜索门店/小区/大厅名称","districts":["东城区","朝阳区","海淀区","丰台区","通州区","西城区"],"showCanStayFilter":true,"emptyText":"没有符合条件的门店，换个条件试试"}', 0, true, 'highlight')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'highlight' AND target_type = 'stores_page_filter');

-- 来源：frontend/pages/stores/stores.js DEFAULT_ACTION_CONFIG（文案与显示开关保存为 targetValue JSON）
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('导航', '', '电话', '', NULL, 'stores_page_actions', '{"navigationButtonText":"导航","phoneButtonText":"电话","detailHint":"","navigationUnavailableText":"当前门店暂未配置地图坐标。","showNavigationButton":true,"showPhoneButton":true}', 0, true, 'highlight')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'highlight' AND target_type = 'stores_page_actions');

-- 来源：frontend/pages/about/about.js DEFAULT_INTRO_CONFIG
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('公司介绍', '', '', '', NULL, 'about_company_intro', '', 0, true, 'highlight')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'highlight' AND target_type = 'about_company_intro');

-- 来源：frontend/pages/about/about.js DEFAULT_CUSTOMER_SERVICE
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('客服咨询', '如果不确定适合哪类阿姨，可以先电话沟通需求。', '联系客服', '', NULL, 'about_customer_service', '', 0, true, 'highlight')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'highlight' AND target_type = 'about_customer_service');

-- 来源：frontend/pages/mine/mine.js DEFAULT_TOP.customer
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('客户中心', '需求、预约和顾问跟进', '客户', '', NULL, 'customer_mine_top_user', '', 0, true, 'highlight')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'highlight' AND target_type = 'customer_mine_top_user');

-- 来源：frontend/pages/mine/mine.js DEFAULT_CUSTOMER_SHORTCUTS
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('发布需求', '填写家庭服务需求', '需', '', NULL, 'demand', 'customer_mine_shortcuts', 10, true, 'shortcut'),
  ('找阿姨', '查看可预约阿姨', '找', '', NULL, 'service', 'customer_mine_shortcuts', 20, true, 'shortcut'),
  ('联系客服', '电话沟通服务问题', '客', '', NULL, 'customer_service', 'customer_mine_shortcuts', 30, true, 'shortcut'),
  ('切换身份', '客户 / 阿姨身份切换', '切', '', NULL, 'switch_role', 'customer_mine_shortcuts', 40, true, 'shortcut')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'shortcut' AND target_value = 'customer_mine_shortcuts');

-- 来源：frontend/pages/mine/mine.js DEFAULT_CUSTOMER_TIP
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('客户提示横幅', '服务顾问会根据地址、预算和家庭情况推荐合适阿姨。', '', '', NULL, 'customer_mine_tip_banner', '', 0, true, 'highlight')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'highlight' AND target_type = 'customer_mine_tip_banner');

-- 来源：frontend/pages/mine/mine.js DEFAULT_SECTION.demands（target_value='发布需求'）
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('我的需求', '填写家庭情况后，顾问会帮你推荐合适阿姨。', '还没有发布需求', '', NULL, 'customer_mine_demands', '发布需求', 0, true, 'highlight')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'highlight' AND target_type = 'customer_mine_demands');

-- 来源：frontend/pages/mine/mine.js DEFAULT_SECTION.appointments（target_value='去找阿姨'）
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('我的预约', '先看看合适的阿姨，提交后顾问会联系确认。', '还没有预约', '', NULL, 'customer_mine_appointments', '去找阿姨', 0, true, 'highlight')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'highlight' AND target_type = 'customer_mine_appointments');

-- 来源：frontend/pages/mine/mine.js DEFAULT_TOP.ayi
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('阿姨中心', '资料、证件和接单记录', '阿姨', '', NULL, 'ayi_mine_top_user', '', 0, true, 'highlight')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'highlight' AND target_type = 'ayi_mine_top_user');

-- 来源：frontend/pages/mine/mine.js DEFAULT_AYI_SHORTCUTS
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('我的资料', '经验、薪资、服务类型', '资', '', NULL, 'ayi_profile', 'ayi_mine_shortcuts', 10, true, 'shortcut'),
  ('我的证件', '身份证、健康证、技能证书', '证', '', NULL, 'ayi_certificates', 'ayi_mine_shortcuts', 20, true, 'shortcut'),
  ('找工作', '查看客户需求', '工', '', NULL, 'work', 'ayi_mine_shortcuts', 30, true, 'shortcut'),
  ('我的接单', '查看申请记录', '接', '', NULL, 'applications', 'ayi_mine_shortcuts', 40, true, 'shortcut'),
  ('联系客服', '电话沟通服务问题', '客', '', NULL, 'customer_service', 'ayi_mine_shortcuts', 50, true, 'shortcut'),
  ('切换身份', '客户 / 阿姨身份切换', '切', '', NULL, 'switch_role', 'ayi_mine_shortcuts', 60, true, 'shortcut')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'shortcut' AND target_value = 'ayi_mine_shortcuts');

-- 来源：frontend/pages/mine/mine.js DEFAULT_AYI_REVIEW（审核提示与按钮文案保存为 targetValue JSON）
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('资料状态', '', '', '', NULL, 'ayi_mine_review_status', '{"incompleteText":"资料越完整，越容易获得面试机会。","pendingText":"资料正在审核中，请保持电话畅通。","approvedText":"资料已通过审核，可以继续查看合适工作。","rejectedText":"资料审核未通过，请补充或修改后再提交。","buttonText":"完善资料"}', 0, true, 'highlight')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'highlight' AND target_type = 'ayi_mine_review_status');

-- 来源：frontend/pages/mine/mine.js DEFAULT_SECTION.applications（target_value='去找工作'）
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('我的接单', '去服务页查看客户需求，选择合适的工作。', '还没有接单申请', '', NULL, 'ayi_mine_orders_applications', '去找工作', 0, true, 'highlight')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'highlight' AND target_type = 'ayi_mine_orders_applications');

-- 来源：frontend/pages/mine/mine.js DEFAULT_AYI_TIP（跳转目标保存在 target_value='ayi_profile'）
INSERT INTO service_modules (title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
SELECT v.title, v.summary, v.icon_text, v.icon_image, v.theme, v.target_type, v.target_value, v.sort, v.visible, v.module_type
FROM (VALUES
  ('阿姨提示横幅', '完善资料和证件后，更容易获得顾问推荐。', '完善资料', '', NULL, 'ayi_mine_tip_banner', 'ayi_profile', 0, true, 'highlight')
) AS v(title, summary, icon_text, icon_image, theme, target_type, target_value, sort, visible, module_type)
WHERE NOT EXISTS (SELECT 1 FROM service_modules WHERE module_type = 'highlight' AND target_type = 'ayi_mine_tip_banner');
