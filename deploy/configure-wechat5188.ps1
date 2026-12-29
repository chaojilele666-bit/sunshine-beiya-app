param([switch]$Restore, [switch]$Check)
$ErrorActionPreference='Stop'
$container='sunshine-beiya-v13-5188'
$project=Join-Path $PSScriptRoot '..\frontend\project.config.json'
$appid=(Get-Content -Raw -Encoding UTF8 -LiteralPath $project | ConvertFrom-Json).appid
if ($appid -notmatch '^wx[a-f0-9]{16}$') {throw 'Check frontend AppID'}
$folder=Join-Path $env:LOCALAPPDATA 'Ygby5188'
$path=Join-Path $folder 'wechat.dpapi'
$checkTarget=@'
if(process.env.POSTGRES_DB!=='sunshine_beiya_ops_acceptance'||process.env.POSTGRES_HOST!=='sunshine-beiya-postgres'||process.env.DATABASE_URL||process.getuid()!==1000)process.exit(10);
if(process.env.WECHAT_MINIPROGRAM_APPID||process.env.WECHAT_MINIPROGRAM_SECRET)process.exit(11);
'@
$checkTarget | docker exec -i $container node -
if($LASTEXITCODE){throw 'Check acceptance target or existing environment configuration'}
if($Check){
  $appid | docker exec -i $container node -e "const fs=require('fs');try{const conf=JSON.parse(fs.readFileSync('/home/node/.v14-wechat.json'));if(conf.appid===fs.readFileSync(0,'utf8').trim()&&/^[a-z0-9]{32}$/i.test(conf.secret))process.exit(0)}catch{}process.exit(2)"
  if($LASTEXITCODE){Write-Output 'Not configured or AppID mismatch'}else{Write-Output 'Credentials loaded for project (not authenticated)'}
  return
}
if($Restore){
  $saved=Get-Content -Raw -LiteralPath $path | ConvertFrom-Json
  if($saved.appid -cne $appid){throw 'AppID mismatch'}
  $secret=ConvertTo-SecureString $saved.encrypted
}else{
  $secret=Read-Host '5188 WeChat AppSecret (hidden)' -AsSecureString
}
try {
  $cred=New-Object Management.Automation.PSCredential('wechat',$secret)
  if($cred.GetNetworkCredential().Password -notmatch '^[a-z0-9]{32}$'){throw 'Invalid AppSecret format'}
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
  @{appid=$appid;secret=$cred.GetNetworkCredential().Password} | ConvertTo-Json -Compress | docker exec -i $container node -e $install
  if ($LASTEXITCODE){throw 'Local installation failed'}
  if(!$Restore){
    New-Item -ItemType Directory -Force -Path $folder |Out-Null
    @{appid=$appid;encrypted=ConvertFrom-SecureString $secret} |ConvertTo-Json -Compress |Set-Content -LiteralPath $path -Encoding ASCII
  }
  docker restart $container |Out-Null
  if ($LASTEXITCODE){throw 'Restart failed'}
  curl.exe -fsS --retry 10 --retry-connrefused --retry-delay 1 http://127.0.0.1:5188/api/health/database -o NUL
  if ($LASTEXITCODE){throw '5188 health check failed'}
  Write-Output '5188 ready. Verify sign-in in WeChat.'
}finally{$secret.Dispose()}
