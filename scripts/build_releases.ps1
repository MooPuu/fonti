$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $root "dist"
New-Item -ItemType Directory -Force -Path $dist | Out-Null

Write-Host "1. Ensuring fonti.ico & fonti.png are up to date..."
python (Join-Path $root "scripts\make_icon.py")

Write-Host "2. Packaging wwwroot.zip for standalone Portable EXE..."
$wwwroot = Join-Path $root "FontiApp\wwwroot"
$wwwrootZip = Join-Path $root "FontiApp\Assets\wwwroot.zip"
if (Test-Path $wwwrootZip) { Remove-Item $wwwrootZip -Force }
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory($wwwroot, $wwwrootZip, [System.IO.Compression.CompressionLevel]::Optimal, $false)

Write-Host "3. Publishing single-file Fonti.Portable.exe..."
$portableOut = Join-Path $dist "portable_stage"
if (Test-Path $portableOut) { Remove-Item $portableOut -Recurse -Force }
dotnet publish (Join-Path $root "FontiApp\FontiApp.csproj") `
  -c Release -r win-x64 --self-contained false `
  -p:PublishSingleFile=true `
  -p:IncludeNativeLibrariesForSelfExtract=true `
  -p:DebugType=None -p:DebugSymbols=false `
  -o $portableOut

$portableExe = Join-Path $dist "Fonti.Portable.exe"
Copy-Item (Join-Path $portableOut "Fonti.exe") $portableExe -Force

Write-Host "4. Embedding Fonti.exe payload and building Fonti_Setup_x64.exe..."
$payloadDir = Join-Path $root "FontiSetup\Payload"
New-Item -ItemType Directory -Force -Path $payloadDir | Out-Null
Copy-Item $portableExe (Join-Path $payloadDir "Fonti.exe") -Force

$setupOut = Join-Path $dist "setup_stage"
if (Test-Path $setupOut) { Remove-Item $setupOut -Recurse -Force }
dotnet publish (Join-Path $root "FontiSetup\FontiSetup.csproj") `
  -c Release -r win-x64 --self-contained false `
  -p:PublishSingleFile=true `
  -p:IncludeNativeLibrariesForSelfExtract=true `
  -p:DebugType=None -p:DebugSymbols=false `
  -o $setupOut

$setupExe = Join-Path $dist "Fonti_Setup_x64.exe"
Copy-Item (Join-Path $setupOut "Fonti_Setup_x64.exe") $setupExe -Force

# Cleanup intermediate staging dirs
Remove-Item $portableOut -Recurse -Force
Remove-Item $setupOut -Recurse -Force

Write-Host "`n=== Release Artifacts Built ==="
Get-Item $portableExe, $setupExe | ForEach-Object {
  $mb = [math]::Round($_.Length / 1MB, 2)
  Write-Host "$($_.Name) : $mb MB ($($_.FullName))"
}
