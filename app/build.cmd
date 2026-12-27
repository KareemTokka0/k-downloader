@echo off
title K Downloader build
setlocal
set "SRC=%~dp0"
set "ROOT=%SRC%.."
set "BUILD=%LOCALAPPDATA%\K Downloader\build"
rem Node for build steps: the official install when present. Controlled Folder Access allows it to write into this
rem (protected) folder; the copy in bin\ is for the app itself and is not on the allowed list.
set "NODE=%ROOT%\bin\node.exe"
if exist "%ProgramFiles%\nodejs\node.exe" set "NODE=%ProgramFiles%\nodejs\node.exe"

echo Building in "%BUILD%" (kept out of the cloud-synced folder).
rem Nothing ships unless the preflight passes: syntax, search modules, and a real helper doing real downloads.
if not "%KD_SKIP_TESTS%"=="1" (
  echo Running preflight tests...
  "%NODE%" "%ROOT%\tests\preflight.js" || goto :fail
  "%NODE%" "%ROOT%\tests\partials-test.js" || goto :fail
  "%NODE%" "%ROOT%\tests\update-test.js" || goto :fail
  "%NODE%" "%ROOT%\tests\clip-test.js" || goto :fail
  "%NODE%" "%ROOT%\tests\queue-test.js" || goto :fail
  "%NODE%" "%ROOT%\tests\k-test.js" || goto :fail
  "%NODE%" "%ROOT%\tests\grab-test.js" || goto :fail
  "%NODE%" "%ROOT%\tests\gaming-test.js" || goto :fail
  "%NODE%" "%ROOT%\tests\window-test.js" || goto :fail
  "%NODE%" "%ROOT%\tests\helper316-test.js" || goto :fail
  "%NODE%" "%ROOT%\tests\contracts-test.js" || goto :fail
  "%NODE%" "%ROOT%\tests\resume-fuzz-test.js" || goto :fail
  "%NODE%" "%ROOT%\tests\repair-test.js" || goto :fail
  "%NODE%" "%ROOT%\tests\have-test.js" || goto :fail
  "%NODE%" "%ROOT%\tests\footage-test.js" || goto :fail
  "%NODE%" "%ROOT%\tests\quit-test.js" || goto :fail
  "%NODE%" "%ROOT%\tests\readers-test.js" || goto :fail
  "%NODE%" "%ROOT%\tests\check-test.js" || goto :fail
  "%NODE%" "%ROOT%\tests\settings-scroll-test.js" || goto :fail
)
if not exist "%BUILD%" mkdir "%BUILD%"
robocopy "%SRC%." "%BUILD%" /MIR /XD node_modules dist payload /XF build.cmd /NFL /NDL /NJH /NJS >nul
robocopy "%ROOT%\helper" "%BUILD%\payload\helper" /MIR /NFL /NDL /NJH /NJS >nul
robocopy "%ROOT%\bin" "%BUILD%\payload\bin" /MIR /NFL /NDL /NJH /NJS >nul
robocopy "%ROOT%\assets" "%BUILD%\payload\assets" /MIR /NFL /NDL /NJH /NJS >nul
"%NODE%" "%ROOT%\helper\make-content.js" || goto :fail
robocopy "%ROOT%\extension" "%BUILD%\payload\extension" /MIR /NFL /NDL /NJH /NJS >nul
copy /Y "%ROOT%\kareem-downloader.user.js" "%BUILD%\payload\" >nul
copy /Y "%ROOT%\README.md" "%BUILD%\payload\" >nul

cd /d "%BUILD%"
if not exist node_modules\electron (
  echo Installing Electron and electron-builder...
  call npm.cmd install --no-audit --no-fund || goto :fail
)
if exist "%BUILD%\dist\K Downloader Setup*.exe" del /q "%BUILD%\dist\K Downloader Setup*.exe"
if exist "%BUILD%\dist\K Downloader Setup*.blockmap" del /q "%BUILD%\dist\K Downloader Setup*.blockmap"
echo Packaging...
rem The extension's Web Store id (extension\store-id.txt) turns the installer's browser checkboxes on.
set "KD_EXT_ID="
if exist "%ROOT%\extension\store-id.txt" set /p KD_EXT_ID=<"%ROOT%\extension\store-id.txt"
"%NODE%" "%SRC%extid.js" "%SRC%installer.nsh" "%BUILD%\installer.nsh" "%KD_EXT_ID%" || goto :fail
rem Store package: the extension folder as a zip, ready to upload. Written by Node: Controlled Folder Access does not
rem let PowerShell write into this folder.
"%NODE%" "%ROOT%\tools\copy-out.js" zip "%ROOT%\extension" "%ROOT%\extension-store\k-downloader-extension.zip" || goto :fail
rem Code signing happens only when a certificate is configured (see SIGNING.md).
set "SIGNARGS="
if defined KD_SIGN_SUBJECT set "SIGNARGS=--config.win.signtoolOptions.certificateSubjectName=%KD_SIGN_SUBJECT% --config.win.signtoolOptions.rfc3161TimeStampServer=http://timestamp.digicert.com"
if defined KD_SIGN_AZURE set "SIGNARGS=--config.win.azureSignOptions.endpoint=%KD_SIGN_AZURE_ENDPOINT% --config.win.azureSignOptions.codeSigningAccountName=%KD_SIGN_AZURE_ACCOUNT% --config.win.azureSignOptions.certificateProfileName=%KD_SIGN_AZURE_PROFILE%"
if defined SIGNARGS echo Signing with: %SIGNARGS%
rem --publish never: on a tagged commit electron-builder would otherwise try to publish a GitHub release itself.
call npx.cmd electron-builder --win --publish never %SIGNARGS% || goto :fail
rem A new build waits in dist\review until Karim has reviewed it; app\release.cmd then moves it into dist and
rem writes latest.json, which is the moment every installed copy learns about it.
rem The blockmap goes with it: installed copies use it to download only the parts that changed. Copied by Node, which
rem Controlled Folder Access allows to write here (cmd's copy is blocked).
"%NODE%" "%ROOT%\tools\copy-out.js" copy "%BUILD%\dist" "K Downloader Setup *.exe*" "%ROOT%\dist\review" || goto :fail
echo.
echo Built for review: "%ROOT%\dist\review"
dir /b "%ROOT%\dist\review"
echo After review, run app\release.cmd to publish it to dist and latest.json.
endlocal
exit /b 0

:fail
echo Build failed.
endlocal
exit /b 1
