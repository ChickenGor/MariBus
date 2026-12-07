$ErrorActionPreference = 'Stop'
$sourceRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$buildRoot = Join-Path $env:USERPROFILE ('mb-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
if (Test-Path -LiteralPath $buildRoot) { throw 'Refusing to overwrite an existing build folder.' }
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
if (-not (Test-Path -LiteralPath $env:ANDROID_HOME)) { throw 'Install the Android SDK and set ANDROID_HOME first.' }

# CMake/Ninja can exceed Windows path limits in the main project's deep path.
# Copy only source/config into a short-lived build workspace; never copy .env,
# node_modules, native output, signing files, or alter the main project.
New-Item -ItemType Directory -Path $buildRoot | Out-Null
foreach ($name in @('package.json', 'package-lock.json', 'app.json', 'app.config.js', 'tsconfig.json', 'expo-env.d.ts', 'app', 'assets', 'lib', 'components')) {
    Copy-Item -LiteralPath (Join-Path $sourceRoot $name) -Destination $buildRoot -Recurse
}
Write-Host "Android build workspace: $buildRoot"
Push-Location $buildRoot
try {
    npm ci --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
    $env:CI = '1'
    npx expo prebuild --platform android --no-install
    if ($LASTEXITCODE -ne 0) { throw 'Android native generation failed.' }
    # Explicitly hash generated C++ object paths below Ninja's Windows limit.
    Add-Content -LiteralPath (Join-Path $buildRoot 'android\app\build.gradle') -Value @'

// MariBus Windows object path limit (generated build only).
android {
    defaultConfig {
        externalNativeBuild {
            cmake { arguments "-DCMAKE_OBJECT_PATH_MAX=250" }
        }
    }
}
'@
    Push-Location (Join-Path $buildRoot 'android')
    try {
        # Physical Android preview. Normal release builds can include other ABIs.
        & .\gradlew.bat :app:assembleDebug '-PreactNativeArchitectures=arm64-v8a' --no-daemon --console=plain --max-workers=2
        if ($LASTEXITCODE -ne 0) { throw 'Android native compilation failed.' }
    } finally { Pop-Location }
    $outputDir = Join-Path $sourceRoot 'dist'
    New-Item -ItemType Directory -Force -Path $outputDir | Out-Null
    $apk = Join-Path $outputDir 'map-prototype-arm64.apk'
    Copy-Item -LiteralPath (Join-Path $buildRoot 'android\app\build\outputs\apk\debug\app-debug.apk') -Destination $apk
    Write-Host "Development APK: $apk"
    Write-Host 'Install on an arm64 Android phone; then run npm run start:dev from mobile/.'
} finally {
    Pop-Location
    Write-Host "Build cache retained at $buildRoot. It can be removed manually after testing."
}
