$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$backendDir = Join-Path $projectRoot 'backend'
$frontendIndex = Join-Path $projectRoot 'frontend\dist\index.html'
$databasePath = Join-Path $backendDir 'data\tracking.db'

if (-not (Test-Path -LiteralPath $databasePath)) { throw 'The database is missing: backend\data\tracking.db' }
if (-not (Test-Path -LiteralPath (Join-Path $backendDir '.env'))) { throw 'The backend .env file is missing.' }

$nodePath = (Get-Command node.exe -ErrorAction Stop).Source
$isAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { throw 'Run this script in PowerShell as Administrator.' }

$npmPath = (Get-Command npm.cmd -ErrorAction Stop).Source
& $npmPath install --prefix $backendDir
if ($LASTEXITCODE -ne 0) { throw 'Backend dependency installation failed.' }
& $npmPath install --prefix (Join-Path $projectRoot 'frontend')
if ($LASTEXITCODE -ne 0) { throw 'Frontend dependency installation failed.' }
& $npmPath run build --prefix (Join-Path $projectRoot 'frontend')
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $frontendIndex)) { throw 'Frontend build failed.' }

$taskName = 'Tracking Surface Server'
$action = New-ScheduledTaskAction -Execute $nodePath -Argument 'src/server.js' -WorkingDirectory $backendDir
$trigger = New-ScheduledTaskTrigger -AtStartup
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) `
  -ExecutionTimeLimit (New-TimeSpan -Seconds 0)
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings `
  -User 'SYSTEM' -RunLevel Highest -Force | Out-Null

$firewallName = 'Tracking Surface App (TCP 3000)'
if (-not (Get-NetFirewallRule -DisplayName $firewallName -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -DisplayName $firewallName -Direction Inbound -Action Allow -Protocol TCP `
    -LocalPort 3000 -Profile Private -RemoteAddress LocalSubnet | Out-Null
}

$startupDir = [Environment]::GetFolderPath('Startup')
$shortcutPath = Join-Path $startupDir 'Tracking App.lnk'
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe')
$shortcut.Arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' +
  (Join-Path $PSScriptRoot 'open-surface-app.ps1') + '"'
$shortcut.WorkingDirectory = $projectRoot
$shortcut.Save()
Copy-Item -LiteralPath $shortcutPath -Destination (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Tracking App.lnk') -Force

Start-ScheduledTask -TaskName $taskName
Write-Host 'Installed. The server starts at boot, and the app window opens when this user signs in.'
Write-Host 'Tablet URL: http://<Surface-IP>:3000'
