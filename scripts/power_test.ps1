# Run a short training job and log battery / GPU power every 10 s,
# to check whether the charger keeps up under full load.
#
#   powershell -File scripts\power_test.ps1 -Minutes 10 [-Workers 4] [-Batch 16]
#
# Output: runs\power\power_<time>.csv  (DischargeW > 0 means the battery is draining)
param(
    [double]$Minutes = 10,
    [int]$Workers = 2,
    [int]$Batch = 16
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$outDir = Join-Path $root 'runs\power'
New-Item -ItemType Directory -Force $outDir | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$csv = Join-Path $outDir "power_$stamp.csv"
$log = Join-Path $outDir "train_$stamp.log"

$py = Join-Path $root '.venv\Scripts\python.exe'
$pyArgs = @("`"$root\scripts\train.py`"", '--minutes', $Minutes, '--batch', $Batch, '--workers', $Workers,
            '--project', "`"$outDir`"", '--name', "train_$stamp")
$proc = Start-Process -FilePath $py -ArgumentList $pyArgs -RedirectStandardOutput $log -RedirectStandardError "$log.err" -PassThru -WindowStyle Hidden

# DischargeRate is not reliable on this laptop (stays 0 while the % drops), so also log
# RemainingCapacity (mWh); the drain is computed from its change.
'Time,BatteryPct,RemainingmWh,PowerOnline,DischargeW,ChargeW,GpuW,GpuUtil,GpuTempC,CpuPct,CommitFreeGB' | Set-Content $csv -Encoding utf8
$end = (Get-Date).AddMinutes($Minutes + 3)
while (-not $proc.HasExited -and (Get-Date) -lt $end) {
    $b = Get-CimInstance -Namespace root\wmi -ClassName BatteryStatus | Select-Object -First 1
    $pct = (Get-CimInstance Win32_Battery | Select-Object -First 1).EstimatedChargeRemaining
    $g = (nvidia-smi --query-gpu=power.draw,utilization.gpu,temperature.gpu --format=csv,noheader,nounits) -split ',\s*'
    $cpu = [math]::Round((Get-CimInstance Win32_Processor | Measure-Object LoadPercentage -Average).Average)
    $row = '{0},{1},{2},{3},{4},{5},{6},{7},{8},{9},{10}' -f (Get-Date -Format 'HH:mm:ss'), $pct, $b.RemainingCapacity, $b.PowerOnline,
        [math]::Round($b.DischargeRate / 1000, 1), [math]::Round($b.ChargeRate / 1000, 1), $g[0], $g[1], $g[2], $cpu, [math]::Round((Get-CimInstance Win32_OperatingSystem).FreeVirtualMemory/1MB, 1)
    Add-Content $csv $row
    # Safety: stop training before Windows runs out of commit memory and starts killing apps.
    if ((Get-CimInstance Win32_OperatingSystem).FreeVirtualMemory / 1MB -lt 4) {
        Add-Content $csv 'STOPPED: commit memory below 4 GB'
        Get-CimInstance Win32_Process -Filter "ParentProcessId=$($proc.Id)" | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
        Stop-Process -Id $proc.Id -Force
        break
    }
    Start-Sleep -Seconds 10
}
if (-not $proc.HasExited) { Stop-Process -Id $proc.Id -Force }
"CSV: $csv"
