; Ganchos del instalador NSIS de Nahizu Sensei (Tauri los incluye con `bundle.windows.nsis.installerHooks`).
;
; PROBLEMA: la app lleva el server local como *sidecar* (`node.exe`, en la carpeta de instalación). Al actualizar, la app vieja se cierra pero su
; `node.exe` puede seguir vivo, y el instalador falla con "Error abriendo archivo para escritura: ...\Nahizu Sensei\node.exe".
; SOLUCIÓN: antes de copiar archivos (y antes de desinstalar) se mata CUALQUIER `node.exe` cuya ruta esté dentro de la carpeta de instalación
; (con sus hijos) y se espera a que suelte el archivo. Así también funciona al instalar a mano encima de una versión abierta.
; Solo toca procesos de ESA carpeta: otros Node del equipo no se tocan.
;
; Ojo con los escapes: `$$` = un `$` literal de PowerShell; las comillas externas son acentos graves para poder usar comillas simples adentro.
; El comando es UNA línea porque la prueba de CI (`scripts/test-nsis-hook.ps1`) la extrae de este archivo y la ejecuta tal cual.

!macro NahizuKillSidecar
  DetailPrint "Cerrando el servidor local de Nahizu Sensei..."
  nsExec::ExecToLog `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "$$d='$INSTDIR'; Get-CimInstance Win32_Process | Where-Object { $$_.Name -eq 'node.exe' -and $$_.ExecutablePath -and $$_.ExecutablePath.StartsWith($$d, [StringComparison]::OrdinalIgnoreCase) } | ForEach-Object { taskkill /F /T /PID $$_.ProcessId | Out-Null }; for ($$i=0; $$i -lt 30; $$i++) { $$left = Get-CimInstance Win32_Process | Where-Object { $$_.Name -eq 'node.exe' -and $$_.ExecutablePath -and $$_.ExecutablePath.StartsWith($$d, [StringComparison]::OrdinalIgnoreCase) }; if (-not $$left) { break }; Start-Sleep -Milliseconds 500 }"`
  Pop $0
  ; Un respiro más: Windows tarda un instante en soltar los archivos del proceso que acaba de morir.
  Sleep 800
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro NahizuKillSidecar
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro NahizuKillSidecar
!macroend

; Íconos: al actualizar encima de una versión con otro ícono, Windows sigue mostrando el viejo (caché del Explorador, accesos directos y
; barra de tareas). Al terminar de instalar se le avisa al shell que los íconos cambiaron (SHCNE_ASSOCCHANGED = 0x08000000) y se refresca la caché.
; «Iniciar como administrador»: si el usuario lo activó en Configuración, la app dejó el archivo `run-as-admin` en su carpeta de datos. Entonces los accesos
; directos se crean con «Ejecutar como administrador» (bit 0x20 del byte 0x15 del .lnk = SLDF_RUNAS_USER). Hace falta porque el juego corre elevado y Windows
; (UIPI) no deja que una app sin elevar lea las teclas globales (el push-to-talk). NO va en el manifiesto: es opcional y se aplica solo a los accesos directos.
; Cada instrucción cuenta para los saltos relativos (`+9`): ojo al editar.
!macro NahizuPatchLnk LNK
  IfFileExists "${LNK}" 0 +9
  FileOpen $R0 "${LNK}" a
  IfErrors +7
  FileSeek $R0 21 SET
  FileReadByte $R0 $R1
  IntOp $R1 $R1 | 32
  FileSeek $R0 21 SET
  FileWriteByte $R0 $R1
  FileClose $R0
!macroend

!macro NahizuRunAsAdminShortcuts
  IfFileExists "$APPDATA\uy.nahizu.sensei\run-as-admin" 0 nahizu_sin_admin
  DetailPrint "Marcando los accesos directos como «Ejecutar como administrador»..."
  !insertmacro NahizuPatchLnk "$SMPROGRAMS\${PRODUCTNAME}.lnk"
  !insertmacro NahizuPatchLnk "$DESKTOP\${PRODUCTNAME}.lnk"
  nahizu_sin_admin:
!macroend

!macro NSIS_HOOK_POSTINSTALL
  !insertmacro NahizuRunAsAdminShortcuts
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  nsExec::Exec 'ie4uinit.exe -show'
  Pop $0
!macroend
