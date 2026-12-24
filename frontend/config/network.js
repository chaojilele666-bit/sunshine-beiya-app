// Local HTTP is reserved for the development simulator. Previews use HTTPS too.
// 独立联调目录：本地仅连接 5188 验收副本，不指向原 5177 后端，也不改线上 HTTPS。
const LOCAL_ORIGIN = 'http://localhost:5188';
const HTTPS_ORIGIN = 'https://api.ygbyservice.com';
const ORIGINS = { develop: HTTPS_ORIGIN, trial: HTTPS_ORIGIN, release: HTTPS_ORIGIN };

function getNetworkConfig(api) {
  let version = 'release';
  let simulator = false;
  try {
    const value = api.getAccountInfoSync().miniProgram.envVersion;
    if (Object.prototype.hasOwnProperty.call(ORIGINS, value)) version = value;
    const device = api.getDeviceInfo ? api.getDeviceInfo() : api.getSystemInfoSync();
    simulator = version === 'develop' && device.platform === 'devtools';
  } catch (error) {
    // Old clients or unavailable platform information must never enable HTTP.
  }
  return {
    version,
    local: simulator,
    origin: simulator ? LOCAL_ORIGIN : ORIGINS[version]
  };
}

function imageUrl(value, config) {
  if (typeof value !== 'string') return '';
  const src = value.trim();
  const photo = src.match(/^(?:https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?)?(\/api\/registration-photo\/\d+\/\d+\/\d+)$/);
  if (photo) return config.origin + photo[1];
  const path = src.replace(/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?=\/uploads\/)/i, '');
  if (path.startsWith('/uploads/')) return config.origin + path;
  if (src.startsWith('/assets/') || /^https:\/\//i.test(src)) return src;
  if (/^(?:wxfile:\/\/|data:image\/(?:png|jpe?g|gif|webp);base64,)/i.test(src)) return src;
  return '';
}

module.exports = { getNetworkConfig, imageUrl };
