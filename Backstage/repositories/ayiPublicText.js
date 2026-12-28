// Use the same redaction rules on public profiles and customer recommendations.
module.exports = function withoutContact(value) {
  if (typeof value !== 'string') return value;
  const text = value.normalize('NFKC');
  const compact = text.replace(/[\s().-]/g,'');
  if (/@|微信|电话|身份证|证件号|手机号|联系方式|加微|\b(?:wx|qq)[:：\s]/i.test(text)
    || /1[3-9]\d{9}|0\d{9,11}|\d{15,17}[\dXx]?/.test(compact)
    || /1[3-9]\d{9}/.test(text.replace(/\D/g,''))) return '';
  return value;
};
