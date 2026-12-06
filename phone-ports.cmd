@echo off
rem ASCII only: cmd.exe reads .cmd in the OEM codepage, Cyrillic gets mangled
cd /d "%~dp0"

rem adb may not be in PATH for an already-open shell - fall back to the known folder
where adb >nul 2>&1
if errorlevel 1 (
  set "ADB=%USERPROFILE%\platform-tools\adb.exe"
) else (
  set "ADB=adb"
)

echo Project folder: %CD%
echo Forwarding ports to the phone...
"%ADB%" reverse tcp:4173 tcp:4173
"%ADB%" reverse tcp:5179 tcp:5179
echo.
echo Done. On the phone open: http://localhost:4173/?dev=1
pause
