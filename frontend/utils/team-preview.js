const {getNetworkConfig} = require('../config/network');
let session;
let timer;
const files = new Set();
const downloads = [];
let running = 0;

function drain() {
  while (running<5 && downloads.length) {
    const {current,src,resolve} = downloads.shift();
    if (current!==session || !active()) {
      resolve('');
      continue;
    }
    running++;
    wx.downloadFile({
      url:config().origin+src,header:{Authorization:'Bearer '+current.token},timeout:12000,
      success(res) {
        if (res.statusCode!==200 || !res.tempFilePath) return resolve('');
        const filePath = res.tempFilePath;
        if (current!==session || !active()) {
          wx.getFileSystemManager().unlink({filePath,fail:()=>{}});
          return resolve('');
        }
        files.add(filePath);
        resolve(filePath);
      },
      fail:()=>resolve(''),
      complete() {
        running--;
        drain();
      }
    });
  }
}

function config() {
  return getNetworkConfig(typeof wx==='undefined' ? null : wx);
}

function active() {
  return Boolean(session && session.expires>Date.now() && config().local);
}

function clear() {
  clearTimeout(timer);
  session = null;
  for (const filePath of files) wx.getFileSystemManager().unlink({filePath,fail:()=>{}});
  files.clear();
  for (const page of getCurrentPages()) {
    if (page.data.preview) page.setData({preview:false,stores:[],visibleStores:[],teachers:[],
      person:null,photo:'',store:null,notFound:true,loading:false,teacherEmpty:true,
      teacherMessage:'预览已结束',emptyText:'预览已结束'});
  }
}

function request(path, token, method) {
  const network = config();
  if (!network.local) return Promise.reject(Error('仅限开发者工具'));
  return new Promise((resolve,reject)=>wx.request({
    url:network.origin+'/api/team-preview/'+path, method,timeout:12000,
    header:{Authorization:'Bearer '+token},
    success:res=>res.statusCode===200 ? resolve(res.data) : reject(Error('预览授权失效')),
    fail:reject
  }));
}

async function start(code) {
  clear();
  session = await request('exchange',code.trim(),'POST');
  timer = setTimeout(clear,Math.max(0,session.expires-Date.now()));
}

async function stores() {
  if (!active()) throw Error('预览已结束');
  const current = session;
  if (!current.request) {
    current.request = request('stores',current.token,'GET').finally(()=>{current.request=null;});
  }
  const data = await current.request;
  if (!active() || current!==session) throw Error('预览已结束');
  return data.stores;
}

async function photo(src) {
  if (!src || !active() || !/^\/api\/team-preview\/photo\/\d+\/\d+\/\d+$/.test(src)) return '';
  const current = session;
  if (!current.images) current.images = new Map();
  if (!current.images.has(src)) {
    const download = new Promise(resolve=>{
      downloads.push({current,src,resolve});
      drain();
    });
    current.images.set(src,download.then(file=>{
      if (!file) current.images.delete(src);
      return file;
    }));
  }
  return current.images.get(src);
}

module.exports = {config,active,start,stores,photo,clear};
