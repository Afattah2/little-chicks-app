# Publishes a signed APK as the newest version. Reads its version from the APK itself.
param([Parameter(Mandatory)][string]$Apk)
$ErrorActionPreference = 'Stop'
. E:\dev\env.ps1
$aapt = (Get-ChildItem E:\dev\android-sdk\build-tools\*\aapt.exe | Select-Object -Last 1).FullName
$line = & $aapt dump badging $Apk | Select-String "^package:" | Select-Object -First 1
if ("$line" -notmatch "versionCode='(\d+)' versionName='([0-9.]+)'") { throw 'Could not read the version from the APK' }
$build = $Matches[1]; $version = $Matches[2]
$apksigner = (Get-ChildItem E:\dev\android-sdk\build-tools\*\apksigner.bat | Select-Object -Last 1).FullName
if ("$(& $apksigner verify --print-certs $Apk)" -notmatch 'aef8da6d432a74f511078bf026f87e0656fa11a7c7f69bb3b5ba226cd45315ae') { throw 'This APK is not signed with the nursery key' }
$work = Join-Path $env:TEMP "lc-publish-$version"; Remove-Item -Recurse -Force $work -EA SilentlyContinue
git clone -q --depth 1 (git -C $PSScriptRoot remote get-url origin) $work
Push-Location $work
foreach($k in "user.name","user.email"){ git config $k (git -C $PSScriptRoot config $k) }
git config core.autocrlf false
git checkout -q --orphan "publish/$version"; git rm -rqf --cached . ; Get-ChildItem -Force | Where-Object Name -ne '.git' | Remove-Item -Recurse -Force
Copy-Item $PSScriptRoot\.github -Recurse .; Copy-Item $Apk little-chicks.apk
$sha = (Get-FileHash little-chicks.apk -Algorithm SHA256).Hash.ToLower()
"{`"version`":`"$version`",`"build`":$build,`"sha256`":`"$sha`"}" | Set-Content -Encoding ascii -NoNewline version.json
git add -A; git commit -qm "Publish $version"; git push -q origin "publish/$version"
Pop-Location; Remove-Item -Recurse -Force $work
"Sent $version (build $build). GitHub makes the release in about a minute."
