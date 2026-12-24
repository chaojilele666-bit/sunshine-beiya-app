module.exports = function callHeadquarters() {
  const phoneNumber = String(getApp().globalData.companyProfile?.customerServicePhone || '').replace(/[\s()-]/g,'');
  if (!/^\+?\d{7,15}$/.test(phoneNumber)) {
    return wx.showToast({title:'总部电话暂未配置',icon:'none'});
  }
  wx.makePhoneCall({phoneNumber});
};
