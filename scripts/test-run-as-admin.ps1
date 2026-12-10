# Prueba (en Windows) de «Iniciar como administrador»:
#   1) el instalador (gancho de hooks.nsh) marca los accesos directos con «Ejecutar como administrador» SOLO si existe el archivo `run-as-admin`,
#   2) el acceso directo sigue siendo válido (apunta al mismo programa) y el resto de sus flags no cambia,
#   3) las pruebas de Rust de elevation.rs: estado propio, hijos (el server local) con la misma elevación y marcado de un .lnk real.
$ErrorActionPreference = 'Stop'
$win = Join-Path $PSScriptRoot '..\apps\desktop\src-tauri\windows'
$src = Join-Path $PSScriptRoot '..\apps\desktop\src-tauri\src\elevation.rs'

function Get-Lnk($path) {
  $b = [IO.File]::ReadAllBytes($path)
  [pscustomobject]@{ Flag = (($b[0x15] -band 0x20) -ne 0); Byte14 = $b[0x14]; Target = (New-Object -ComObject WScript.Shell).CreateShortcut($path).TargetPath }
}

if (-not (Get-Command makensis -ErrorAction SilentlyContinue)) {
  choco install nsis -y --no-progress | Out-Null
  $env:PATH += ';C:\Program Files (x86)\NSIS'
}
$sm = Join-Path ([Environment]::GetFolderPath('Programs')) 'Nahizu Sensei Test.lnk'
$dt = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Nahizu Sensei Test.lnk'
$flagDir = Join-Path $env:APPDATA 'uy.nahizu.sensei'
$flag = Join-Path $flagDir 'run-as-admin'

Push-Location $win
try {
  makensis -V2 lnk-test.nsi
  if ($LASTEXITCODE -ne 0) { throw 'makensis no pudo compilar lnk-test.nsi' }

  # Sin la preferencia: los accesos directos quedan normales.
  Remove-Item $flag -ErrorAction SilentlyContinue
  Start-Process .\lnk-test.exe -ArgumentList '/S' -Wait
  foreach ($p in $sm, $dt) {
    $l = Get-Lnk $p
    if ($l.Flag) { throw "$p quedó con «Ejecutar como administrador» sin haberlo pedido" }
  }
  Write-Output 'ok: sin preferencia, accesos directos normales'

  # Con la preferencia: ambos se marcan, siguen apuntando a notepad y no cambian otros flags.
  New-Item -ItemType Directory -Force $flagDir | Out-Null
  Set-Content $flag '1'
  $before = Get-Lnk $sm
  Start-Process .\lnk-test.exe -ArgumentList '/S' -Wait
  foreach ($p in $sm, $dt) {
    $l = Get-Lnk $p
    if (-not $l.Flag) { throw "$p NO quedó con «Ejecutar como administrador»" }
    if ($l.Target -notmatch 'notepad\.exe$') { throw "$p dejó de apuntar a notepad: $($l.Target)" }
    if ($l.Byte14 -ne $before.Byte14) { throw "$p cambió otros flags ($($before.Byte14) -> $($l.Byte14))" }
  }
  Write-Output 'ok: con preferencia, accesos directos marcados y válidos'
} finally {
  Pop-Location
  Remove-Item $flag -ErrorAction SilentlyContinue
  Remove-Item $sm, $dt -ErrorAction SilentlyContinue
}

# Pruebas de Rust: estado, hijos con la misma elevación y un .lnk real creado por el shell.
$lnk = Join-Path $env:RUNNER_TEMP 'rust-test.lnk'
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk); $s.TargetPath = "$env:WINDIR\notepad.exe"; $s.Save()
$exe = Join-Path $env:RUNNER_TEMP 'elevation-tests.exe'
$build = (rustc --test $src -o $exe 2>&1 | Out-String)
if ($LASTEXITCODE -ne 0) { Write-Output "::error::$($build -replace '\s+',' ')"; exit 1 }
$env:NAHIZU_TEST_LNK = $lnk
$out = (& $exe 2>&1 | Out-String)
if ($LASTEXITCODE -ne 0) { Write-Output "::error::$($out -replace '\s+',' ')"; exit 1 }
Write-Output $out
if (-not (Get-Lnk $lnk).Flag) { throw 'Rust no marcó el .lnk real' }
Write-Output 'ok: Rust marcó un .lnk real y sigue válido'
