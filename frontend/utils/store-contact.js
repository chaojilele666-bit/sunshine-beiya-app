module.exports = async function callHeadquarters() {
  const app = getApp();
  if (app.loadCatalog) {
    try {
      await app.loadCatalog({force:true});
      if (app.globalData.backendError) throw new Error();
    } catch {
      return wx.showToast({title:'暂时无法获取客服电话',icon:'none'});
    }
  }
  const phoneNumber = String(app.globalData.companyProfile?.customerServicePhone || '').replace(/[\s()-]/g,'');
  if (!/^\+?\d{7,15}$/.test(phoneNumber)) {
    return wx.showToast({title:'总部电话暂未配置',icon:'none'});
  }
  wx.makePhoneCall({phoneNumber});
};
