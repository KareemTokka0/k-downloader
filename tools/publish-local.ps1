# Publishes the reviewed local build as the GitHub Release of a tag, so the release holds the exact installer that is
# already installed on Karim's PC (K Guard's files.json then matches his files). Run only after Karim approves:
#   powershell -ExecutionPolicy Bypass -File tools\publish-local.ps1 -Version 3.15.0
# Merge into main and push main first, but do not push the tag: this script makes the tag on main together with the
# release, and the Actions run for that tag then finds the release and only tests.
param([Parameter(Mandatory = $true)][string]$Version)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$setup = Join-Path $root "dist\review\K Downloader Setup $Version.exe"
$unpacked = Join-Path $env:LOCALAPPDATA 'K Downloader\build\dist\win-unpacked'
if (-not (Test-Path $setup)) { throw "No reviewed installer: $setup" }
if (-not (Test-Path "$setup.blockmap")) { throw "No blockmap beside $setup" }
$exe = (Get-Item (Join-Path $unpacked 'K Downloader.exe')).VersionInfo.ProductVersion
if (-not $exe.StartsWith($Version)) { throw "win-unpacked is $exe, not ${Version}: rebuild before publishing" }
# The tag is made on GitHub's main: it must be exactly the code this installer was built from.
git -C $root fetch origin main --quiet
if ($LASTEXITCODE -ne 0) { throw 'git fetch failed' }
$remote = (git -C $root rev-parse origin/main).Trim(); $local = (git -C $root rev-parse HEAD).Trim()
if ($remote -ne $local) { throw "origin/main is $remote but the build is from ${local}: merge and push main first" }
if (git -C $root status --porcelain) { throw 'Uncommitted changes: the installer may not match the committed code' }

$out = Join-Path $env:TEMP "kd-release-$Version"
Remove-Item $out -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force $out | Out-Null
$name = "K-Downloader-Setup-$Version.exe"
Copy-Item $setup (Join-Path $out $name)
Copy-Item "$setup.blockmap" (Join-Path $out "$name.blockmap")
$sha = (Get-FileHash (Join-Path $out $name) -Algorithm SHA256).Hash.ToLower()
@{ version = $Version; file = $name; sha256 = $sha; blockmap = "$name.blockmap"; date = (Get-Date).ToUniversalTime().ToString('o') } |
  ConvertTo-Json | Set-Content (Join-Path $out 'latest.json') -Encoding ascii
Copy-Item (Join-Path $root 'bin\versions.json') (Join-Path $out 'tool-versions.json')
& (Join-Path $root 'bin\node.exe') (Join-Path $root 'tools\hash-files.js') $unpacked (Join-Path $out 'files.json') $Version
if ($LASTEXITCODE -ne 0) { throw 'files.json failed' }

$notes = 'Windows installer. Bundled tool versions are in tool-versions.json; licences in THIRD-PARTY-NOTICES.md.'
gh release create "v$Version" (Get-ChildItem $out).FullName --target main --title "K Downloader $Version" --notes $notes --generate-notes
if ($LASTEXITCODE -ne 0) { throw 'gh release create failed' }
# Read back what installed copies will read.
$check = Join-Path $out 'check'
gh release download "v$Version" -p latest.json -D $check --clobber
$pub = Get-Content (Join-Path $check 'latest.json') -Raw | ConvertFrom-Json
if ($pub.sha256 -ne $sha) { throw "The published latest.json says $($pub.sha256), the installer is $sha" }
Write-Host "Published v$Version from the reviewed build (sha256 $sha)."
