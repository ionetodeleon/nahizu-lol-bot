; Solo para CI (Windows): crea accesos directos de verdad, aplica el gancho de «Ejecutar como administrador» y deja que PowerShell verifique el resultado.
; No se distribuye. Se compila y ejecuta en `scripts/test-run-as-admin.ps1`.
Unicode true
Name "lnk-test"
OutFile "lnk-test.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Nahizu Sensei"
!define PRODUCTNAME "Nahizu Sensei Test"
!include "hooks.nsh"
Section "install"
  CreateShortCut "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$WINDIR\notepad.exe"
  CreateShortCut "$DESKTOP\${PRODUCTNAME}.lnk" "$WINDIR\notepad.exe"
  !insertmacro NSIS_HOOK_POSTINSTALL
SectionEnd
