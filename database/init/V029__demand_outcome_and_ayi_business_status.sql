ALTER TABLE demands ADD COLUMN IF NOT EXISTS lost_reason text
  CHECK (lost_reason IN ('价格','人员不匹配','客户取消','同行成交','暂缓','其他'));
ALTER TABLE ayis ADD COLUMN IF NOT EXISTS business_status text
  CHECK (business_status IN ('在店','待岗','已上户','休息','暂不可用'));
