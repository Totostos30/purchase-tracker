@echo off
rem ASCII only: cmd.exe reads .cmd in the OEM codepage, Cyrillic gets mangled
cd /d "%~dp0"

where adb >nul 2>&1
if errorlevel 1 (
  set "ADB=%USERPROFILE%\platform-tools\adb.exe"
) else (
  set "ADB=adb"
)

echo === Sdacha: phone test launcher ===

netstat -ano | findstr /c:":4173" | findstr /i "LISTENING" >nul
if errorlevel 1 (
  echo Starting built app on port 4173...
  start "Sdacha server" cmd /k "npm run preview"
  timeout /t 5 /nobreak >nul
) else (
  echo Server on 4173 is already running.
)

echo Forwarding ports over USB...
"%ADB%" reverse tcp:4173 tcp:4173 >nul 2>&1
"%ADB%" reverse tcp:5179 tcp:5179 >nul 2>&1
"%ADB%" reverse --list

echo.
echo Open on the phone:  http://localhost:4173/?dev=1
echo Live development:   http://localhost:5179  (npm run dev)
pause
