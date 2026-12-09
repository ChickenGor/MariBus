param([switch]$Standalone)
$ErrorActionPreference = 'Stop'
$sourceRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
# Load only the native Maps key from the local configuration into this process.
# The .env file stays outside the generated workspace and source control.
if (-not $env:GOOGLE_MAPS_ANDROID_API_KEY) {
    $localEnv = Join-Path $sourceRoot '.env'
    if (Test-Path -LiteralPath $localEnv) {
        foreach ($line in [System.IO.File]::ReadAllLines($localEnv)) {
            if ($line -match '^\s*GOOGLE_MAPS_ANDROID_API_KEY\s*=\s*(.*?)\s*$') {
                $env:GOOGLE_MAPS_ANDROID_API_KEY = $Matches[1].Trim([char[]]@('"', "'"))
            }
        }
    }
}
if (-not $env:GOOGLE_MAPS_ANDROID_API_KEY -or $env:GOOGLE_MAPS_ANDROID_API_KEY -notmatch '^AIza[\w-]+$') {
    throw 'Set GOOGLE_MAPS_ANDROID_API_KEY in mobile/.env or your environment before building. Journey maps require it.'
}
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
    [xml]$manifest = Get-Content -LiteralPath (Join-Path $buildRoot 'android/app/src/main/AndroidManifest.xml') -Raw
    $androidNamespace = 'http://schemas.android.com/apk/res/android'
    $mapMetadata = @($manifest.manifest.application.'meta-data') | Where-Object { $_.GetAttribute('name', $androidNamespace) -eq 'com.google.android.geo.API_KEY' }
    if (-not $mapMetadata -or $mapMetadata.GetAttribute('value', $androidNamespace) -ne $env:GOOGLE_MAPS_ANDROID_API_KEY) {
        throw 'Generated Android manifest is missing the configured Google Maps key. Refusing to build an APK that can crash when opening a journey.'
    }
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
    Add-Content -LiteralPath (Join-Path $buildRoot 'android\build.gradle') -Value @'

// Keep third-party native library object paths below Windows/Ninja limits too.
subprojects { subproject ->
    subproject.plugins.withId('com.android.library') {
        subproject.android.defaultConfig.externalNativeBuild.cmake.arguments '-DCMAKE_OBJECT_PATH_MAX=200'
    }
}
'@
    Push-Location (Join-Path $buildRoot 'android')
    try {
        # Physical Android preview. Normal release builds can include other ABIs.
        $buildTask = if ($Standalone) { ':app:assembleRelease' } else { ':app:assembleDebug' }
        & .\gradlew.bat $buildTask '-PreactNativeArchitectures=arm64-v8a' --no-daemon --console=plain --max-workers=2
        if ($LASTEXITCODE -ne 0) { throw 'Android native compilation failed.' }
    } finally { Pop-Location }
    $outputDir = Join-Path $sourceRoot 'dist'
    New-Item -ItemType Directory -Force -Path $outputDir | Out-Null
    $apkName = if ($Standalone) { 'maribus-preview-arm64.apk' } else { 'map-prototype-arm64.apk' }
    $apk = Join-Path $outputDir $apkName
    $variant = if ($Standalone) { 'release' } else { 'debug' }
    Copy-Item -LiteralPath (Join-Path $buildRoot "android\app\build\outputs\apk\$variant\app-$variant.apk") -Destination $apk
    Write-Host "APK: $apk"
    if ($Standalone) { Write-Host 'Standalone internal preview: no Metro server required. Not a store-signed release.' }
    else { Write-Host 'Development client: run npm run start:dev from mobile/.' }
} finally {
    Pop-Location
    Write-Host "Build cache retained at $buildRoot. It can be removed manually after testing."
}
