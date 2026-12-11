# Builds BriefReady.apk from ../docs without Gradle or Android Studio.
# Needs: JDK (javac, keytool), Android build-tools 35.0.0 and platform android-35 in $env:LOCALAPPDATA\Android\Sdk.
# Run from anywhere:  powershell -ExecutionPolicy Bypass -File android\build_apk.ps1
$ErrorActionPreference = "Stop"
$here = $PSScriptRoot
$root = Split-Path $here -Parent
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { "$env:LOCALAPPDATA\Android\Sdk" }
$bt = "$sdk\build-tools\35.0.0"
$jar = "$sdk\platforms\android-35\android.jar"
foreach ($p in @("$bt\aapt2.exe", "$bt\d8.bat", "$bt\zipalign.exe", "$bt\apksigner.bat", $jar)) { if (-not (Test-Path $p)) { throw "Missing $p" } }

$out = "$here\build"
if (Test-Path $out) { Remove-Item -Recurse -Force $out }
New-Item -ItemType Directory -Force "$out\res", "$out\gen", "$out\classes", "$out\dex", "$out\assets" | Out-Null

function Invoke-Tool($exe, [string[]]$toolArgs) {
  & $exe @toolArgs
  if ($LASTEXITCODE -ne 0) { throw "$exe failed ($LASTEXITCODE)" }
}

# 1. Web app -> assets (only the files the app needs)
foreach ($f in @("index.html", "styles.css", "rules.js", "engine.js", "app.js", "icon.svg")) {
  Copy-Item "$root\docs\$f" "$out\assets\$f"
}

# 2. Resources
Invoke-Tool "$bt\aapt2.exe" @("compile", "--dir", "$here\res", "-o", "$out\res\res.zip")
Invoke-Tool "$bt\aapt2.exe" @("link", "-I", $jar, "--manifest", "$here\AndroidManifest.xml",
  "-A", "$out\assets", "--java", "$out\gen", "--min-sdk-version", "24", "--target-sdk-version", "34",
  "--version-code", "1", "--version-name", "1.0", "-o", "$out\unsigned.apk", "$out\res\res.zip")

# 3. Java -> classes -> dex
$src = @(Get-ChildItem -Recurse "$here\src", "$out\gen" -Filter *.java | ForEach-Object { $_.FullName })
Invoke-Tool "javac" (@("-nowarn", "-Xlint:-options", "-source", "8", "-target", "8", "-encoding", "UTF-8", "-bootclasspath", $jar, "-classpath", $jar, "-d", "$out\classes") + $src)
$classes = @(Get-ChildItem -Recurse "$out\classes" -Filter *.class | ForEach-Object { $_.FullName })
Invoke-Tool "$bt\d8.bat" (@("--release", "--min-api", "24", "--lib", $jar, "--output", "$out\dex") + $classes)

# 4. Add classes.dex to the APK (other entries are kept exactly as aapt2 wrote them)
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open("$out\unsigned.apk", "Update")
[System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, "$out\dex\classes.dex", "classes.dex") | Out-Null
$zip.Dispose()

# 5. Align and sign
Invoke-Tool "$bt\zipalign.exe" @("-p", "-f", "4", "$out\unsigned.apk", "$out\aligned.apk")
$ks = "$here\briefready-release.jks"
$pass = "briefready-ascend"   # hackathon signing key, kept out of the public repo (.gitignore)
$keytool = (Get-Command keytool -ErrorAction SilentlyContinue).Source
if (-not $keytool) {
  $jdk = if ($env:JAVA_HOME) { $env:JAVA_HOME } else { (Get-ChildItem "C:\Program Files\Java" -Directory -Filter "jdk*" | Sort-Object Name -Descending | Select-Object -First 1).FullName }
  $keytool = "$jdk\bin\keytool.exe"
}
if (-not (Test-Path $ks)) {
  Invoke-Tool $keytool @("-genkeypair", "-keystore", $ks, "-alias", "briefready", "-keyalg", "RSA", "-keysize", "2048",
    "-validity", "10000", "-storepass", $pass, "-keypass", $pass, "-dname", "CN=BriefReady, OU=ASCEND, O=ASCEND, C=ID")
}
$apk = "$root\BriefReady.apk"
Invoke-Tool "$bt\apksigner.bat" @("sign", "--ks", $ks, "--ks-key-alias", "briefready", "--ks-pass", "pass:$pass", "--key-pass", "pass:$pass", "--out", $apk, "$out\aligned.apk")
Invoke-Tool "$bt\apksigner.bat" @("verify", "--verbose", $apk)
Copy-Item $apk "$root\docs\BriefReady.apk" -Force   # the website offers it for download
Write-Host ("Built {0} ({1:N0} KB)" -f $apk, ((Get-Item $apk).Length / 1KB))
