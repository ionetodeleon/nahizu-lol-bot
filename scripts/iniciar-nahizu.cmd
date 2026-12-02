@echo off
rem Nahizu Sensei — inicio rápido en Windows (para quien corre desde el código; con el instalador no hace falta).
rem Requiere Node 22.13 o más nuevo y pnpm (https://pnpm.io/installation). Abre la app en el navegador.
setlocal
cd /d "%~dp0\.."
if not exist node_modules (
  echo Instalando dependencias (solo la primera vez)...
  call pnpm install || goto :error
)
if not exist .env if exist .env.example copy /y .env.example .env >nul
start "" "http://localhost:3000"
call pnpm dev
goto :eof
:error
echo.
echo No pude instalar las dependencias. Revisa que Node y pnpm esten instalados.
pause
