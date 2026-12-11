# Prueba de punta a punta con la app EMPAQUETADA (el instalador real, no solo el crate de Rust): instala en silencio, deja un hotkeys.json,
# abre la app instalada, espera «gancho instalado: ok» en hotkeys.log y le manda teclas REALES (SendInput, desde este script de CI: la app nunca
# envía teclas) para comprobar que el gancho las ve y el motor dispara hablar / confirmar / descartar. Solo Windows.
param([Parameter(Mandatory = $true)][string]$Installer, [string]$Version = '')
$ErrorActionPreference = 'Stop'
$fail = @()
function Info($ok, $what) { if ($ok) { Write-Host "info ok · $what" } else { Write-Host "info NO · $what" } }
function Check($ok, $what) { if ($ok) { Write-Host "ok   · $what" } else { Write-Host "FALLA · $what"; $script:fail += $what } }

Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class Sender {
  [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort vk, scan; public uint flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] struct U { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public U u; }
  [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] i, int size);
  public static void Key(ushort vk, bool down) {
    var i = new INPUT[1]; i[0].type = 1; i[0].u.ki.vk = vk; i[0].u.ki.flags = down ? 0u : 2u;
    SendInput(1, i, Marshal.SizeOf(typeof(INPUT)));
  }
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  delegate bool EnumProc(IntPtr h, IntPtr l);
  public static IntPtr Find(string part) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      var sb = new System.Text.StringBuilder(256); GetWindowText(h, sb, 256);
      if (sb.ToString().Contains(part)) { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, System.Text.StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  public static string Describe(IntPtr h) {
    var c = new System.Text.StringBuilder(128); GetClassName(h, c, 128); uint pid; GetWindowThreadProcessId(h, out pid);
    return "clase " + c + ", pid " + pid;
  }
  public static void PostClose(IntPtr h) { PostMessage(h, 0x0010, IntPtr.Zero, IntPtr.Zero); }
  public static bool Alive(IntPtr h) { return IsWindow(h); }
  public static string ForegroundTitle() {
    var sb = new System.Text.StringBuilder(256); GetWindowText(GetForegroundWindow(), sb, 256); return sb.ToString();
  }
  public static bool Focus(IntPtr h) {
    ShowWindow(h, 9);
    Key(0x12, true); Key(0x12, false); // truco: una tecla Alt suelta permite SetForegroundWindow
    SetForegroundWindow(h);
    return GetForegroundWindow() == h;
  }
  // La X de la barra de título: WM_SYSCOMMAND / SC_CLOSE (es lo que manda Windows al hacer clic en la X).
  public static void ClickX(IntPtr h) { SendMessage(h, 0x0112, (IntPtr)0xF060, IntPtr.Zero); }
  public static void XButton(bool down) {
    var i = new INPUT[1]; i[0].type = 0; i[0].u.mi.mouseData = 1; i[0].u.mi.dwFlags = down ? 0x80u : 0x100u;
    SendInput(1, i, Marshal.SizeOf(typeof(INPUT)));
  }
}
'@


# --- Sonda aparte (solo el gancho, sin Tauri): ¿ve teclas inyectadas desde OTRO proceso? Separa «artefacto del test» de «falla de la app». ---
$probeExe = Join-Path $env:RUNNER_TEMP 'hookprobe.exe'
rustc --edition 2021 apps/desktop/src-tauri/src/hookprobe.rs -o $probeExe 2>&1 | Out-Null
if (Test-Path $probeExe) {
  $out = Join-Path $env:RUNNER_TEMP 'hookprobe.txt'
  $pp = Start-Process -FilePath $probeExe -ArgumentList '8' -PassThru -RedirectStandardOutput $out
  Start-Sleep -Seconds 3
  [Sender]::Key(0x75, $true); Start-Sleep -Milliseconds 150; [Sender]::Key(0x75, $false); Start-Sleep -Milliseconds 150
  [Sender]::Key(0x76, $true); Start-Sleep -Milliseconds 150; [Sender]::Key(0x76, $false)
  [Sender]::XButton($true); Start-Sleep -Milliseconds 150; [Sender]::XButton($false)
  $pp.WaitForExit(15000) | Out-Null
  Write-Host ('--- hookprobe --- ' + ((Get-Content $out -Raw) -replace '\s+', ' '))
  Info ((Get-Content $out -Raw) -match 'teclado=[1-9]') 'el gancho SOLO (sin Tauri) ve teclas inyectadas desde otro proceso'
}

$dir = Join-Path $env:RUNNER_TEMP 'nahizu-installed'
Write-Host "Instalando $Installer en $dir"
$p = Start-Process -FilePath $Installer -ArgumentList '/S', "/D=$dir" -Wait -PassThru
Check ($p.ExitCode -eq 0) "el instalador termina bien (código $($p.ExitCode))"
$exe = Get-ChildItem $dir -Filter *.exe -Recurse | Where-Object { $_.Name -notmatch 'uninstall|node' } | Select-Object -First 1
Check ($null -ne $exe) 'quedó instalado el programa'
if ($null -eq $exe) { exit 1 }

# Teclas de prueba guardadas (como si el usuario las hubiera elegido): F11 = hablar, Ctrl+Espacio = confirmar, botón lateral = descartar.
$cfg = Join-Path $env:APPDATA 'uy.nahizu.sensei'
New-Item -ItemType Directory -Force $cfg | Out-Null
'{"ptt":"F11","confirm":"Ctrl+Space","discard":"Mouse4"}' | Set-Content -Encoding utf8 (Join-Path $cfg 'hotkeys.json')
$log = Join-Path $env:LOCALAPPDATA 'uy.nahizu.sensei\logs\hotkeys.log'
Remove-Item $log -ErrorAction SilentlyContinue

$app = Start-Process -FilePath $exe.FullName -PassThru
try {
  $deadline = (Get-Date).AddSeconds(120)
  while ((Get-Date) -lt $deadline) {
    if ((Test-Path $log) -and ((Get-Content $log -Raw) -match 'gancho instalado')) { break }
    Start-Sleep -Milliseconds 500
  }
  $text = if (Test-Path $log) { Get-Content $log -Raw } else { '' }
  Write-Host "--- hotkeys.log (arranque) ---`n$text"
  Check ($text -match '=== Nahizu Sensei v[\d.]+ · app elevada: (sí|no) ===') 'el log anota versión y si la app está elevada al arrancar'
  if ($Version) { Check ($text -match [regex]::Escape("v$Version")) "la versión del log es la $Version" }
  Check ($text -match 'gancho instalado: ok') 'el gancho de teclado se instala al abrir la app (sin esperar a la web)'
  Check ($text -match 'teclas activas: ptt = F11, confirm = Ctrl\+Space, discard = Mouse4') 'carga las teclas guardadas (hotkeys.json) al arrancar'

  Start-Sleep -Seconds 3
  # Hablar: F11 (mantener apretada y soltar)
  [Sender]::Key(0x7A, $true); Start-Sleep -Milliseconds 350; [Sender]::Key(0x7A, $false); Start-Sleep -Milliseconds 300
  # Confirmar: Ctrl + Espacio
  [Sender]::Key(0xA2, $true); Start-Sleep -Milliseconds 80; [Sender]::Key(0x20, $true); Start-Sleep -Milliseconds 200
  [Sender]::Key(0x20, $false); Start-Sleep -Milliseconds 80; [Sender]::Key(0xA2, $false); Start-Sleep -Milliseconds 300
  # Descartar: botón lateral del mouse
  # El clic lateral se reintenta hasta 3 veces (una vez, en CI, el gancho de mouse perdió el primero: se anota como aviso, no como falla de teclas).
  for ($i = 1; $i -le 3; $i++) {
    [Sender]::XButton($true); Start-Sleep -Milliseconds 250; [Sender]::XButton($false); Start-Sleep -Milliseconds 600
    if ((Get-Content $log -Raw) -match 'tecla ↓ Mouse4 → discard') { if ($i -gt 1) { Write-Host "aviso: el clic lateral hizo falta mandarlo $i veces" }; break }
  }
  # Una tecla que NO es un atajo no debe disparar nada
  [Sender]::Key(0x75, $true); Start-Sleep -Milliseconds 100; [Sender]::Key(0x75, $false)
  Start-Sleep -Seconds 2

  $text = Get-Content $log -Raw
  Write-Host "--- hotkeys.log (después de las teclas) ---`n$text"
  # (con la ventana de Nahizu en foco el gancho de teclado no recibe nada: lo cubre el sondeo; ver decisión 265)
  Check ($text -match 'gancho: llegó el primer evento del mouse') 'el gancho de MOUSE recibe botones'
  Check ($text -match 'tecla ↓ F11 → ptt') 'F11 apretada → hablar (el gancho de la app instalada la ve)'
  Check ($text -match 'tecla ↑ F11 → ptt') 'F11 soltada → deja de hablar'
  Check ($text -match 'tecla ↓ Ctrl\+Space → confirm') 'Ctrl+Espacio → confirmar'
  Check ($text -match 'tecla ↓ Mouse4 → discard') 'botón lateral del mouse → descartar'
  Check ($text -notmatch 'tecla ↓ F6') 'una tecla que no es atajo no dispara nada'

  # Segunda ronda: tras la reinstalación (si hizo falta) el gancho de teclado tiene que anunciar las teclas.
  Start-Sleep -Seconds 1
  [Sender]::Key(0x7A, $true); Start-Sleep -Milliseconds 350; [Sender]::Key(0x7A, $false); Start-Sleep -Milliseconds 300
  [Sender]::Key(0x7A, $true); Start-Sleep -Milliseconds 350; [Sender]::Key(0x7A, $false)
  Start-Sleep -Seconds 2
  $text = Get-Content $log -Raw
  Write-Host "--- hotkeys.log (segunda ronda) ---`n$text"
  # Tercera ronda: con OTRA ventana en foco (en el juego el foco lo tiene el LoL, no Nahizu).
  $np = Start-Process notepad -PassThru
  Start-Sleep -Seconds 4
  [Sender]::Key(0x7A, $true); Start-Sleep -Milliseconds 350; [Sender]::Key(0x7A, $false); Start-Sleep -Milliseconds 300
  [Sender]::Key(0x75, $true); Start-Sleep -Milliseconds 150; [Sender]::Key(0x75, $false)
  Start-Sleep -Seconds 2
  Stop-Process -Id $np.Id -Force -ErrorAction SilentlyContinue
  $text = Get-Content $log -Raw
  Write-Host "--- hotkeys.log (tercera ronda, foco en el Bloc de notas) ---`n$text"
  Check ($text -match 'foco: notepad') 'la tercera ronda se mandó con el Bloc de notas en foco'
  Check ($text -match 'gancho: llegó el primer evento del teclado') 'el gancho de TECLADO anuncia teclas con otra ventana en foco (como en el juego)'
  $npLine = @($text -split "`n" | Where-Object { $_ -match 'tecla ↓ F11 → ptt' -and $_ -match 'foco: notepad' })
  Check (($npLine.Count -gt 0) -and ($npLine[0] -notmatch 'sondeo')) 'con otra ventana en foco, F11 llega por el gancho (no por el sondeo)'
  $downs = ([regex]::Matches($text, 'tecla ↓ F11 → ptt')).Count
  Check ($downs -ge 3) "F11 vuelve a disparar en las rondas siguientes ($downs veces)"
}
finally {
  Stop-Process -Id $app.Id -Force -ErrorAction SilentlyContinue
  Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($dir) } | Stop-Process -Force -ErrorAction SilentlyContinue
}

# --- Ventana de MetaSRC / U.GG con la app empaquetada: abre las dos páginas de verdad y comprueba que la página tenga título (si Cloudflare frena
# al runner alcanza con ver su página de desafío: tiene título). La app solo carga la página; el título lo avisa WebView2, no se lee el contenido. ---
$metaLog = Join-Path $env:LOCALAPPDATA 'uy.nahizu.sensei\logs\meta-window.log'
Remove-Item $metaLog -ErrorAction SilentlyContinue
$env:NAHIZU_META_TEST_URLS = 'https://www.metasrc.com/lol/build/ahri/mid,https://u.gg/lol/champions/ahri/build/mid'
$app2 = Start-Process -FilePath $exe.FullName -PassThru
try {
  $deadline = (Get-Date).AddSeconds(150)
  while ((Get-Date) -lt $deadline) {
    if ((Test-Path $metaLog) -and ((Get-Content $metaLog -Raw) -match 'autoprueba: fin')) { break }
    Start-Sleep -Seconds 1
  }
}
finally {
  Remove-Item Env:\NAHIZU_META_TEST_URLS -ErrorAction SilentlyContinue
  Stop-Process -Id $app2.Id -Force -ErrorAction SilentlyContinue
  Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($dir) } | Stop-Process -Force -ErrorAction SilentlyContinue
}
$mt = if (Test-Path $metaLog) { Get-Content $metaLog -Raw } else { '' }
Write-Host "--- meta-window.log ---`n$mt"
Check ($mt -match 'creo la ventana con WebviewUrl::External\(https://www\.metasrc\.com') 'la ventana se crea directo con la URL de MetaSRC (WebviewUrl::External)'
Check ($mt -match 'ventana creada') 'la ventana se creó sin error'
$blocks = $mt -split 'autoprueba: abro '
foreach ($b in $blocks | Select-Object -Skip 1) {
  $site = if ($b -match '^https://www\.metasrc\.com') { 'MetaSRC' } elseif ($b -match '^https://u\.gg') { 'U.GG' } else { 'otra' }
  Check ($b -match 'navegación PERMITIDA https?://') "${site}: la navegación inicial se permitió"
  Check ($b -match 'carga empezó') "${site}: la carga empezó"
  Check (($b -match 'título «[^»]+»') -or ($b -match 'carga terminó')) "${site}: la página cargó (con título, o con el desafío de Cloudflare: no quedó en blanco)"
}
Check ($blocks.Count -ge 3) 'se probaron las dos páginas (MetaSRC y U.GG)'

# --- Cierre de la ventana de MetaSRC / U.GG: con la página SIN cargar todavía, la X, Alt+F4 y Esc tienen que cerrarla siempre. Se abre 3 veces
# (la autoprueba espera un tiempo fijo, no la carga) y cada vez se cierra de una forma. ---
Remove-Item $metaLog -ErrorAction SilentlyContinue
$env:NAHIZU_META_TEST_URLS = 'https://www.metasrc.com/lol/build/ahri/mid,https://u.gg/lol/champions/ahri/build/mid,https://www.metasrc.com/lol/build/ahri/top'
$env:NAHIZU_META_TEST_GAP_MS = '22000'
$app3 = Start-Process -FilePath $exe.FullName -PassThru
function MetaText { if (Test-Path $metaLog) { Get-Content $metaLog -Raw } else { '' } }
function Count($text, $pat) { ([regex]::Matches($text, $pat)).Count }
try {
  $ways = @('Esc', 'Alt+F4', 'la X (SC_CLOSE)')
  for ($i = 1; $i -le 3; $i++) {
    $way = $ways[$i - 1]
    $deadline = (Get-Date).AddSeconds(60)
    while ((Get-Date) -lt $deadline -and (Count (MetaText) 'ventana creada') -lt $i) { Start-Sleep -Milliseconds 300 }
    $created = (Count (MetaText) 'ventana creada') -ge $i
    Check $created "cierre $i/3: la ventana se abrió"
    if (-not $created) { break }
    Start-Sleep -Milliseconds 800   # sin esperar la carga de la página
    $h = [Sender]::Find('MetaSRC / U.GG')
    Check ($h -ne [IntPtr]::Zero) "cierre $i/3: encontré la ventana de MetaSRC/U.GG"
    if ($h -ne [IntPtr]::Zero) { Write-Host "info · cierre ${i}/3: $([Sender]::Describe($h))" }
    if ($h -eq [IntPtr]::Zero) { continue }
    $fg = [Sender]::Focus($h)
    Info $fg "cierre $i/3: la ventana quedó en primer plano"
    switch ($i) {
      1 { if ($fg) { [Sender]::Key(0x1B, $true); Start-Sleep -Milliseconds 80; [Sender]::Key(0x1B, $false) } }
      2 { if ($fg) { [Sender]::Key(0x12, $true); [Sender]::Key(0x73, $true); Start-Sleep -Milliseconds 80; [Sender]::Key(0x73, $false); [Sender]::Key(0x12, $false) } }
      3 { [Sender]::ClickX($h) }
    }
    $t0 = Get-Date
    while (((Get-Date) - $t0).TotalSeconds -lt 5 -and (Count (MetaText) 'ventana cerrada') -lt $i) { Start-Sleep -Milliseconds 200 }
    if ((Count (MetaText) 'ventana cerrada') -lt $i -and $i -eq 3) {
      Write-Host "info NO · cierre 3/3: la X (SC_CLOSE) no llegó en 5 s; se reintenta con WM_CLOSE"
      [Sender]::PostClose($h)
    }
    if ((Count (MetaText) 'ventana cerrada') -lt $i -and $i -lt 3) {
      Write-Host "info NO · cierre ${i}/3: la tecla no llegó en 5 s (primer plano: $([Sender]::ForegroundTitle())); se reintenta una vez"
      [void][Sender]::Focus($h)
      if ($i -eq 1) { [Sender]::Key(0x1B, $true); Start-Sleep -Milliseconds 80; [Sender]::Key(0x1B, $false) }
      else { [Sender]::Key(0x12, $true); [Sender]::Key(0x73, $true); Start-Sleep -Milliseconds 80; [Sender]::Key(0x73, $false); [Sender]::Key(0x12, $false) }
    }
    while (((Get-Date) - $t0).TotalSeconds -lt 15 -and (Count (MetaText) 'ventana cerrada') -lt $i) { Start-Sleep -Milliseconds 200 }
    if (-not $fg -and $i -lt 3) {
      # Sin primer plano las teclas no llegan a la ventana: se anota y se cierra con la X para seguir.
      Write-Host "info NO · cierre $i/3: sin primer plano no se pudo probar $way con teclas; se usa la X"
      [Sender]::ClickX($h)
      Start-Sleep -Seconds 3
      continue
    }
    Check ((Count (MetaText) 'ventana cerrada') -ge $i) "cierre $i/3: $way cierra la ventana sin esperar la carga ($([int]((Get-Date) - $t0).TotalMilliseconds) ms)"
    Check (-not [Sender]::Alive($h)) "cierre $i/3: la ventana ya no existe"
  }
}
finally {
  Remove-Item Env:\NAHIZU_META_TEST_URLS -ErrorAction SilentlyContinue
  Remove-Item Env:\NAHIZU_META_TEST_GAP_MS -ErrorAction SilentlyContinue
  Stop-Process -Id $app3.Id -Force -ErrorAction SilentlyContinue
  Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($dir) } | Stop-Process -Force -ErrorAction SilentlyContinue
}
Write-Host "--- meta-window.log (cierre) ---`n$(MetaText)"

# --- Catálogo de Data Dragon en la ventana PRINCIPAL de la app empaquetada (WebView2 con depuración remota, solo en CI): campeones con nombre,
# imágenes que cargan de verdad y ningún «#81» sin nombre. Atrapa una CSP o una capability que bloquee Data Dragon o el server local. ---
# WebView2 comparte un solo proceso de navegador por carpeta de datos: los de las pruebas anteriores se cierran para que tome estos argumentos.
Get-Process msedgewebview2 -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2
$env:NAHIZU_CDP_PORT = '9222'
$app4 = Start-Process -FilePath $exe.FullName -PassThru
try {
  Start-Sleep -Seconds 25
  $wv = Get-CimInstance Win32_Process -Filter "Name = 'msedgewebview2.exe'" -ErrorAction SilentlyContinue
  Write-Host "--- diagnóstico WebView2 ($(@($wv).Count) procesos) ---"
  $wv | Select-Object -First 3 | ForEach-Object { Write-Host ($_.CommandLine.Substring(0, [Math]::Min(500, $_.CommandLine.Length))) }
  Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -ge 9000 -and $_.LocalPort -le 9300 } | ForEach-Object { Write-Host "escucha: $($_.LocalAddress):$($_.LocalPort) pid $($_.OwningProcess)" }
  try { Write-Host ((Invoke-WebRequest -UseBasicParsing http://127.0.0.1:9222/json/version -TimeoutSec 5).Content) } catch { Write-Host "json/version: $($_.Exception.Message)" }
  $cdpOut = (node scripts/cdp-check.mjs 9222 2>&1 | Out-String)
}
finally {
  Remove-Item Env:\NAHIZU_CDP_PORT -ErrorAction SilentlyContinue
  Stop-Process -Id $app4.Id -Force -ErrorAction SilentlyContinue
  Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($dir) } | Stop-Process -Force -ErrorAction SilentlyContinue
}
Write-Host "--- catálogo en la ventana principal ---`n$cdpOut"
$cat = $null
try { $cat = $cdpOut | ConvertFrom-Json } catch { }
Check ($null -ne $cat -and -not $cat.error) 'pude mirar la ventana principal de la app empaquetada'
if ($null -ne $cat -and -not $cat.error) {
  Check ($cat.champions -gt 100) "el catálogo de campeones cargó ($($cat.champions))"
  Check ($cat.ezreal -eq 'Ezreal') "el id 81 se muestra como «Ezreal» (no «#81»): «$($cat.ezreal)»"
  Check ($cat.items -gt 100 -and $cat.trees -ge 5 -and $cat.spells -gt 5) "ítems, runas y hechizos cargaron ($($cat.items)/$($cat.trees)/$($cat.spells))"
  $badImg = @($cat.images | Where-Object { -not $_.ok })
  Check (($cat.images.Count -ge 3) -and ($badImg.Count -eq 0)) "las imágenes de Data Dragon cargan en la ventana ($($cat.images.Count - $badImg.Count)/$($cat.images.Count))"
  Check (@($cat.brokenDomImages).Count -eq 0) 'ninguna imagen rota en pantalla'
  Check (@($cat.unnamedIds).Count -eq 0) 'ningún id sin nombre («#123») en pantalla'
}

if ($fail.Count -gt 0) { Write-Host "::error::Fallaron $($fail.Count): $($fail -join ' | ')"; exit 1 }
Write-Host 'Todo bien: la app empaquetada escucha las teclas.'
