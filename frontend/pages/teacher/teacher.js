const preview = require('../../utils/team-preview');
Page({
  data:{loading:true,person:null},
  onLoad(options) {
    this.id = Number(options.id);
  },
  async onShow() {
    const app = getApp();
    this.setData({loading:true,person:null,photo:''});
    await app.loadBackendData({force:true});
    const reviewing = preview.active();
    let stores = app.globalData.backendStores;
    if (reviewing) {
      try { stores = await preview.stores(); }
      catch { preview.clear(); return this.setData({loading:false}); }
    }
    const store = stores.find(s=>s.team?.some(p=>p.id===this.id));
    if (!store) return this.setData({loading:false});
    const person = store.team.find(p=>p.id===this.id);
    const photo = reviewing ? await preview.photo(person.photo) : await app.resolveImageForDisplay(person.photo,{storeId:store.id});
    if (reviewing!==preview.active()) return this.setData({loading:false});
    this.setData({preview:reviewing,loading:false,person,photo,branch:store.name});
  },
  imageFailed() {
    this.setData({photo:''});
  },
  async contact(event) {
    const app = getApp();
    if (!this.data.person || this.data.preview) return;
    const call = event.currentTarget.dataset.action==='call';
    if (call && !app.globalData.companyProfile.customerServicePhone && app.loadCatalog) {
      await app.loadCatalog({force:true});
    }
    const number = String(app.globalData.companyProfile.customerServicePhone || '').replace(/[\s()-]/g,'');
    if (call && !/^\+?\d{7,15}$/.test(number)) {
      return wx.showToast({title:'总部电话暂未配置',icon:'none'});
    }
    if (!app.isLoggedIn()) return app.requireLogin().catch(()=>{});
    if (app.globalData.authUser.role!=='customer') return wx.showToast({title:'请使用客户身份',icon:'none'});
    if (!call) return wx.navigateTo({url:'/pages/demand/demand?teacherId='+this.id});
    if (this.calling) return;
    this.calling = true;
    try {
      const result = await app.requestBackend('miniprogram/teacher-call','POST',{teacherId:this.id});
      wx.makePhoneCall({phoneNumber:result.phone});
    } catch {
      wx.showToast({title:'请刷新后重试',icon:'none'});
    } finally {
      this.calling = false;
    }
  }
});
