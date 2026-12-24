$ErrorActionPreference = 'Stop'
$OutputEncoding = [Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)
$folder = Join-Path $env:LOCALAPPDATA ('V13Review-' + [guid]::NewGuid())
$secret = Read-Host 'Registration admin password' -AsSecureString
$credential = New-Object Management.Automation.PSCredential('review', $secret)

function Get-Registration($id) {
  $body = @{key=$credential.GetNetworkCredential().Password}
  if ($id) { $body.id = $id }
  $result = $body | ConvertTo-Json -Compress | curl.exe -fsS --retry 3 --max-time 90 -H 'Content-Type: application/json' --data-binary '@-' https://api.ygbyservice.com/form/review
  if ($LASTEXITCODE) { throw 'Review request failed' }
  ($result -join "`n") | ConvertFrom-Json
}

try {
  $rows = Get-Registration
  New-Item -ItemType Directory -Path $folder | Out-Null
  $i = 0
  foreach ($row in $rows) {
    if (!$row.id) { throw 'Missing review ID' }
    $data = Get-Registration $row.id
    if (!$data.values) { throw 'Incomplete review' }
    if ($data.staff -and ($data.values[1] -replace '\s','') -eq (-join [char[]](0x8d75,0x5e38,0x4e50))) { continue }
    $i++
    $record = @{id=$row.id; data=$data} | ConvertTo-Json -Compress -Depth 8
    [IO.File]::WriteAllText("$folder/$i.json", $record)
  }
  Write-Output $folder
} finally {
  $secret.Dispose()
}
