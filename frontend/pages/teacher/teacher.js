Page({
  data:{loading:true,person:null},
  onLoad(options) {
    this.id = Number(options.id);
  },
  async onShow() {
    const app = getApp();
    this.setData({loading:true,person:null});
    await app.loadBackendData({force:true});
    const store = app.globalData.backendStores.find(s=>s.team?.some(p=>p.id===this.id));
    if (!store) return this.setData({loading:false});
    const person = store.team.find(p=>p.id===this.id);
    const photo = await app.resolveImageForDisplay(person.photo,{storeId:store.id});
    this.setData({loading:false,person,photo,branch:store.name});
  },
  async contact(event) {
    const app = getApp();
    if (!this.data.person) return;
    const call = event.currentTarget.dataset.action==='call';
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
