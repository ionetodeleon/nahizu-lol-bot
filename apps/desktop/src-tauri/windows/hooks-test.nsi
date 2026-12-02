; Solo para comprobar en CI que `hooks.nsh` COMPILA con makensis (sintaxis de macros y de escapes). No se distribuye.
Unicode true
Name "hooks-test"
OutFile "hooks-test.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Nahizu Sensei"
!include "hooks.nsh"
Section "install"
  !insertmacro NSIS_HOOK_PREINSTALL
SectionEnd
Section "Uninstall"
  !insertmacro NSIS_HOOK_PREUNINSTALL
SectionEnd
