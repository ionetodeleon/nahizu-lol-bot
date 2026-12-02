# Prueba (en Windows) del gancho NSIS que mata el sidecar de Node antes de instalar/actualizar.
# Reproduce el bug: con `node.exe` vivo dentro de la carpeta de instalación NO se puede sobrescribir ("Error abriendo archivo para escritura").
# Después ejecuta EXACTAMENTE el comando de `windows/hooks.nsh` (lo extrae del archivo) y comprueba:
#   - mueren los node.exe de la carpeta de instalación (incluidos los hijos),
#   - un node.exe de OTRA carpeta sigue vivo,
#   - ahora sí se puede sobrescribir el archivo.
$ErrorActionPreference = 'Stop'
$hook = Get-Content -Raw (Join-Path $PSScriptRoot '..\apps\desktop\src-tauri\windows\hooks.nsh')
$m = [regex]::Match($hook, 'nsExec::ExecToLog `([^`]+)`')
if (-not $m.Success) { throw 'No encontré el comando nsExec en hooks.nsh' }

$node = (Get-Command node).Source
$base = if ($env:RUNNER_TEMP) { $env:RUNNER_TEMP } else { $env:TEMP }
$root = Join-Path $base ('nahizu-hook-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$inst = Join-Path $root 'Nahizu Sensei'   # con espacio, como la carpeta real
$other = Join-Path $root 'otro-node'
New-Item -ItemType Directory -Force $inst, $other | Out-Null
Copy-Item $node (Join-Path $inst 'node.exe')
Copy-Item $node (Join-Path $other 'node.exe')

$sleepJs = 'setTimeout(()=>{},600000)'
$parentJs = "require('child_process').spawn(process.execPath,['-e','$sleepJs'],{stdio:'ignore'});$sleepJs"
$p1 = Start-Process (Join-Path $inst 'node.exe') -ArgumentList '-e', $sleepJs -PassThru -WindowStyle Hidden
$p2 = Start-Process (Join-Path $inst 'node.exe') -ArgumentList '-e', "`"$parentJs`"" -PassThru -WindowStyle Hidden
$po = Start-Process (Join-Path $other 'node.exe') -ArgumentList '-e', $sleepJs -PassThru -WindowStyle Hidden
Start-Sleep -Seconds 3

# 1) El bug: con el sidecar vivo, abrir node.exe para escribir falla.
$blocked = $false
try { [IO.File]::Open((Join-Path $inst 'node.exe'), 'Open', 'Write').Close() } catch { $blocked = $true }
if (-not $blocked) { throw 'Se esperaba que node.exe estuviera bloqueado mientras el proceso vive (no reproduce el bug)' }
Write-Host 'OK: con el sidecar vivo, node.exe no se puede sobrescribir (el bug)'

# 2) El comando del gancho, tal cual lo recibe nsExec (línea de comandos cruda), con $INSTDIR reemplazado.
$cmd = $m.Groups[1].Value.Replace('$INSTDIR', $inst).Replace('$$', '$')
$exe, $rest = $cmd -split ' ', 2
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $exe
$psi.Arguments = $rest
$psi.UseShellExecute = $false
$psi.CreateNoWindow = $true
$sw = [Diagnostics.Stopwatch]::StartNew()
$proc = [Diagnostics.Process]::Start($psi)
if (-not $proc.WaitForExit(60000)) { $proc.Kill(); throw 'El gancho tardó más de 60 s' }
$sw.Stop()
Write-Host ("Gancho terminó en {0:N1} s (código {1})" -f $sw.Elapsed.TotalSeconds, $proc.ExitCode)

# 3) Resultado
$left = Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.ExecutablePath -and $_.ExecutablePath.StartsWith($inst, [StringComparison]::OrdinalIgnoreCase) }
if ($left) { throw ('Quedaron node.exe vivos en la carpeta de instalación: ' + ($left.ProcessId -join ', ')) }
Write-Host 'OK: no queda ningún node.exe de la carpeta de instalación (hijos incluidos)'
if ($po.HasExited) { throw 'El gancho mató un node.exe de OTRA carpeta' }
Write-Host 'OK: el node.exe de otra carpeta sigue vivo'
Copy-Item $node (Join-Path $inst 'node.exe') -Force   # lo que necesita el instalador
Write-Host 'OK: node.exe se puede sobrescribir'

$po.Kill()
Remove-Item -Recurse -Force $root -ErrorAction SilentlyContinue
Write-Host 'Prueba del gancho NSIS: TODO OK'
