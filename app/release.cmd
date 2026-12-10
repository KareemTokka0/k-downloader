@echo off
title K Downloader release
setlocal
set "SRC=%~dp0"
set "ROOT=%SRC%.."
rem Publishes the reviewed installer from dist\review: older installers leave dist, the new one (and its blockmap)
rem moves in, INSTALL.txt is refreshed and latest.json is written, so installed copies on every PC see the update.
rem The files are moved by the official Node: Controlled Folder Access does not let cmd write into this folder.
set "NODE=%ROOT%\bin\node.exe"
if exist "%ProgramFiles%\nodejs\node.exe" set "NODE=%ProgramFiles%\nodejs\node.exe"
if not exist "%ROOT%\dist\review\K Downloader Setup*.exe" (
  echo Nothing in dist\review to release. Run app\build.cmd first.
  exit /b 1
)
"%NODE%" "%SRC%latest.js" "%ROOT%\dist" "%ROOT%\dist\review" || (echo Release failed. & exit /b 1)
echo.
echo Released: "%ROOT%\dist"
dir /b "%ROOT%\dist"
endlocal
exit /b 0
