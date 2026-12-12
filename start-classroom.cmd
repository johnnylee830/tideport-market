@echo off
setlocal
pushd "%~dp0" || exit /b 1
where pwsh.exe >nul 2>nul
if errorlevel 1 (
  powershell.exe -NoLogo -NoProfile -File "%~dp0scripts\start-classroom.ps1"
) else (
  pwsh.exe -NoLogo -NoProfile -File "%~dp0scripts\start-classroom.ps1"
)
set "TIDEPORT_EXIT=%errorlevel%"
popd
if not "%TIDEPORT_EXIT%"=="0" echo See docs for setup instructions. No system settings were changed.
pause
exit /b %TIDEPORT_EXIT%
