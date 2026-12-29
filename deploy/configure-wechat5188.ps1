param(
  [switch]$Restore,
  [switch]$Check,
  [switch]$Probe,
  [switch]$BackupOnly,
  [string]$TargetAppId
)
$ErrorActionPreference='Stop'
$container='sunshine-beiya-v13-5188'
$project=Join-Path $PSScriptRoot '..\frontend\project.config.json'
$projectRaw=[System.IO.File]::ReadAllText($project)
$projectAppId=($projectRaw | ConvertFrom-Json).appid
if ($projectAppId -notmatch '^wx[a-f0-9]{16}$') { throw 'frontend/project.config.json 中的 AppID 格式不正确' }
# 本机微信开发者工具资料（appName）确认此 AppID 为“小程序测试号”，不是正式小程序。
$knownTestAppIds=@('wx99884da95f54ba23')
$targetAppId=$projectAppId
if ($TargetAppId) { $targetAppId=$TargetAppId.Trim() }
if ($targetAppId -notmatch '^wx[a-f0-9]{16}$') { throw 'AppID 格式不正确（应为 wx 加 16 位十六进制）' }
$folder=Join-Path $env:LOCALAPPDATA 'Ygby5188'
$path=Join-Path $folder 'wechat.dpapi'
$checkTarget=@'
if(process.env.POSTGRES_DB!=='sunshine_beiya_ops_acceptance'||process.env.POSTGRES_HOST!=='sunshine-beiya-postgres'||process.env.DATABASE_URL||process.getuid()!==1000)process.exit(10);
if(process.env.WECHAT_MINIPROGRAM_APPID||process.env.WECHAT_MINIPROGRAM_SECRET)process.exit(11);
'@
$checkTarget | docker exec -i $container node -
if($LASTEXITCODE -eq 10){throw '目标校验失败：只允许 5188 验收容器及其验收库'}
if($LASTEXITCODE -eq 11){throw '容器已使用 WECHAT_* 环境变量配置凭证，本脚本不覆盖，请先人工核对来源'}
if($LASTEXITCODE){throw '无法检查 5188 验收容器，请确认 Docker 已运行且容器存在'}
$isTestAccount=$knownTestAppIds -contains $targetAppId

function Show-TestAccountWarning {
  if(-not $isTestAccount){return}
  Write-Host '[注意] 当前 AppID 是微信测试号，不是正式小程序：' -ForegroundColor Yellow
  Write-Host "       $targetAppId" -ForegroundColor Yellow
  Write-Host '       测试号只能用于开发联调，不能作为正式微信登录、手机号授权和上线验收。' -ForegroundColor Yellow
}

function Write-DpapiBackup([string]$AppId,[System.Security.SecureString]$Secure) {
  New-Item -ItemType Directory -Force -Path $folder |Out-Null
  if(Test-Path -LiteralPath $path){
    try{
      $old=Get-Content -Raw -LiteralPath $path | ConvertFrom-Json
      if($old.appid -and $old.appid -cne $AppId){
        $archive=Join-Path $folder ('wechat.'+$old.appid+'.dpapi')
        if(Test-Path -LiteralPath $archive){$archive=Join-Path $folder ('wechat.'+$old.appid+'.'+(Get-Date -Format 'yyyyMMddHHmmss')+'.dpapi')}
        Copy-Item -LiteralPath $path -Destination $archive
        Write-Output "已归档旧 AppID 的 DPAPI 备份：$($old.appid)"
      }
    }catch{Write-Warning '现有 DPAPI 备份无法读取；仍将写入新的加密备份。'}
  }
  @{appid=$AppId;encrypted=(ConvertFrom-SecureString $Secure)} | ConvertTo-Json -Compress | Set-Content -LiteralPath $path -Encoding ASCII
  Write-Output 'DPAPI 加密备份已写入（不显示密钥）。'
}

if($BackupOnly){
  $readSecret=@'
const fs=require('node:fs');
try {
  const conf=JSON.parse(fs.readFileSync('/home/node/.v14-wechat.json','utf8'));
  if(conf.appid!==fs.readFileSync(0,'utf8').trim()||!/^[a-z0-9]{32}$/i.test(conf.secret||''))process.exit(3);
  process.stdout.write(conf.secret);
} catch {process.exit(4);}
'@
  $plainSecret=$targetAppId | docker exec -i $container node -e $readSecret
  if($LASTEXITCODE){throw '无法从 5188 容器读取凭证：AppID 不匹配或私有配置无效'}
  if($plainSecret -notmatch '^[a-z0-9]{32}$'){throw '容器内 AppSecret 格式不正确'}
  $secure=$null
  try{
    $secure=ConvertTo-SecureString -String $plainSecret -AsPlainText -Force
    Write-DpapiBackup -AppId $targetAppId -Secure $secure
  }finally{
    $plainSecret=$null
    if($secure){$secure.Dispose()}
  }
  Show-TestAccountWarning
  Write-Output 'Backup only: container credentials and project config were not changed or restarted.'
  return
}

if($Check){
  Show-TestAccountWarning
  $targetAppId | docker exec -i $container node -e "const fs=require('fs');try{const conf=JSON.parse(fs.readFileSync('/home/node/.v14-wechat.json'));if(conf.appid===fs.readFileSync(0,'utf8').trim()&&/^[a-z0-9]{32}$/i.test(conf.secret))process.exit(0)}catch{}process.exit(2)"
  if($LASTEXITCODE){Write-Output 'Not configured or AppID mismatch'}else{Write-Output 'Credentials loaded for project (not authenticated)'}
  return
}
if($Probe){
  Show-TestAccountWarning
  $probeScript=@'
const fs=require('node:fs'), https=require('node:https');
const conf=JSON.parse(fs.readFileSync('/home/node/.v14-wechat.json','utf8'));
const url='https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid='+encodeURIComponent(conf.appid)+'&secret='+encodeURIComponent(conf.secret);
const done=(obj)=>{console.log(JSON.stringify(obj));process.exit(0);};
const req=https.get(url,{timeout:8000},(res)=>{let raw='';res.setEncoding('utf8');res.on('data',(c)=>{raw+=c;});res.on('end',()=>{try{const d=JSON.parse(raw);if(d.access_token){done({ok:true,expires_in:Number(d.expires_in)||0});}else{done({ok:false,errcode:Number.isSafeInteger(d.errcode)?d.errcode:'unknown'});}}catch{done({ok:false,errcode:'bad_response'});}});});
req.on('timeout',()=>{req.destroy();done({ok:false,errcode:'timeout'});});
req.on('error',()=>{done({ok:false,errcode:'network'});});
'@
  $probeScript | docker exec -i $container node -
  return
}

if((-not $Restore) -and (-not $TargetAppId) -and $isTestAccount){
  Write-Host ''
  Write-Host '[注意] frontend/project.config.json 当前使用微信测试号：' -ForegroundColor Yellow
  Write-Host "       $projectAppId" -ForegroundColor Yellow
  Write-Host '正式微信登录和手机号授权验收必须使用正式小程序 AppID。'
  Write-Host '请在微信公众平台“开发管理 → 开发设置 → 开发者ID”核对并复制 AppID（AppID 不是密钥）。'
  $entered=Read-Host '请输入正式小程序 AppID（直接回车继续使用测试号）'
  if($entered -and $entered.Trim()){
    $targetAppId=$entered.Trim()
    if ($targetAppId -notmatch '^wx[a-f0-9]{16}$') { throw 'AppID 格式不正确（应为 wx 加 16 位十六进制）' }
    $isTestAccount=$knownTestAppIds -contains $targetAppId
  }
}

$switchProject=$false
$updatedProjectRaw=$null
if((-not $Restore) -and $targetAppId -cne $projectAppId){
  $switchProject=$true
  $regex=New-Object System.Text.RegularExpressions.Regex('("appid"\s*:\s*")wx[a-f0-9]{16}(")')
  if($regex.Matches($projectRaw).Count -ne 1){throw '无法安全更新 frontend/project.config.json：未找到唯一 appid 字段'}
  $updatedProjectRaw=$regex.Replace($projectRaw,'${1}'+$targetAppId+'${2}',1)
  if(($updatedProjectRaw | ConvertFrom-Json).appid -cne $targetAppId){throw '项目 AppID 更新校验失败'}
  Write-Host ''
  Write-Host "将把本地 frontend/project.config.json 的 AppID 从 $projectAppId 改为 $targetAppId。"
  Write-Host '其余本地设置保持不变，修改前会备份原文件；该本地配置不会进入 Git 提交。'
  $confirm=Read-Host '确认请输入 YES；其他输入将取消且不做任何修改'
  if($confirm -cne 'YES'){Write-Host '已取消，未修改任何配置。';return}
}
if($isTestAccount){Write-Host '继续使用测试号：只能验证换码流程，不能作为正式上线验收。' -ForegroundColor Yellow}

if($Restore){
  $saved=Get-Content -Raw -LiteralPath $path | ConvertFrom-Json
  if($saved.appid -cne $projectAppId){throw 'DPAPI 备份的 AppID 与当前项目不一致，请重新输入 AppSecret'}
  $secret=ConvertTo-SecureString $saved.encrypted
}else{
  $secret=Read-Host '请输入该 AppID 对应的微信 AppSecret（隐藏输入，不会显示或写入日志）' -AsSecureString
}
try{
  $cred=New-Object Management.Automation.PSCredential('wechat',$secret)
  $secretText=$cred.GetNetworkCredential().Password
  if($secretText -notmatch '^[a-z0-9]{32}$'){throw 'AppSecret 格式不正确（应为 32 位字母数字）'}
  $install=@'
const fs=require('fs'), file='/home/node/.v14-wechat.json';
try {
  const data=JSON.parse(fs.readFileSync(0,'utf8'));
  if(!/^wx[a-f0-9]{16}$/i.test(data.appid)||!/^[a-z0-9]{32}$/i.test(data.secret))process.exit(3);
  const tmp=file+'.'+process.pid;
  fs.writeFileSync(tmp,JSON.stringify(data),{mode:0o600,flag:'wx'});
  fs.renameSync(tmp,file);
} catch {process.exit(4)}
'@
  @{appid=$targetAppId;secret=$secretText} | ConvertTo-Json -Compress | docker exec -i $container node -e $install
  if($LASTEXITCODE){throw '写入 5188 验收容器失败'}

  if($switchProject){
    New-Item -ItemType Directory -Force -Path $folder |Out-Null
    $backup=Join-Path $folder ('project.config.'+$projectAppId+'.'+(Get-Date -Format 'yyyyMMddHHmmss')+'.json')
    Copy-Item -LiteralPath $project -Destination $backup
    $bytes=[System.IO.File]::ReadAllBytes($project)
    $hasBom=($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF)
    [System.IO.File]::WriteAllText($project,$updatedProjectRaw,(New-Object System.Text.UTF8Encoding($hasBom)))
    Write-Output "已更新本地 frontend/project.config.json，原文件备份于 $backup"
  }

  if(-not $Restore){
    Write-DpapiBackup -AppId $targetAppId -Secure $secret
  }

  docker restart $container | Out-Null
  if($LASTEXITCODE){throw '重启 5188 容器失败'}
  $healthy=$false
  for($i=0;$i -lt 30;$i++){
    try{
      $response=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:5188/api/health/database' -TimeoutSec 3 -ErrorAction Stop
      if($response.StatusCode -eq 200){$healthy=$true;break}
    }catch{}
    Start-Sleep -Seconds 1
  }
  if(-not $healthy){throw '5188 健康检查失败：30 秒内未恢复 200'}
  Show-TestAccountWarning
  Write-Output ''
  Write-Output '5188 已加载该 AppID 对应的微信配置（尚未验证真实登录）。'
  if($switchProject){Write-Output '请在微信开发者工具重新打开或编译 frontend 项目，确认项目 AppID 已切换为正式 AppID。'}
  Write-Output '请在开发者工具中重新编译并登录；如提示开发者权限或需要扫码，请由管理员本人在微信开发者工具中操作。'
}finally{
  $secretText=$null
  $secret.Dispose()
}
