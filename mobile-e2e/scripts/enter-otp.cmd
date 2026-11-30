@echo off
rem Types an OTP into the GreenRabbit OTP screen on the running emulator and taps CONTINUE.
rem The OTP is passed by the person running it and is never stored. Usage:  enter-otp.cmd 1235
set ADB=C:\Android\Sdk\platform-tools\adb.exe
if "%~1"=="" (
  echo Usage: enter-otp.cmd ^<OTP^>
  exit /b 1
)
"%ADB%" shell input tap 309 1271
"%ADB%" shell input text %~1
timeout /t 1 /nobreak >nul
"%ADB%" shell input tap 540 2234
echo OTP entered and CONTINUE tapped.
