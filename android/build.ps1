# Builds BigSky.apk with this machine's Java and Android Studio (nothing is downloaded).
# For an update: raise -Code and keep the "key" folder (never publish it): phones refuse an update signed with another key.
param([int]$Code = 3, [string]$Version = '1.05', [string]$Studio = 'C:\Program Files\Android\Android Studio')
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot; $site = Split-Path $here; $tmp = Join-Path ([IO.Path]::GetTempPath()) ('bigsky-' + $PID)
$fw = "$Studio\plugins\design-tools\lib\layoutlib.jar"; $r8 = "$Studio\plugins\android\lib\r8.jar"
function Test-Step($what) { if ($LASTEXITCODE -ne 0) { throw "Failed: $what" } }
New-Item -ItemType Directory -Force "$tmp\stubs", "$tmp\app", "$tmp\dex", "$here\key" | Out-Null
try {
  if (-not (Test-Path "$here\key\key.p12")) {
    $pass = [Guid]::NewGuid().ToString('N'); [IO.File]::WriteAllText("$here\key\password.txt", $pass)
    & keytool -genkeypair -keystore "$here\key\key.p12" -storetype PKCS12 -storepass $pass -alias bigsky -keyalg RSA -keysize 2048 -validity 10950 -dname 'CN=Big Sky'; Test-Step 'key'
  }
  $pass = [IO.File]::ReadAllText("$here\key\password.txt").Trim()
  & javac -nowarn -Xlint:-options --release 8 -encoding UTF-8 -cp $fw -d "$tmp\stubs" (Get-ChildItem "$here\stubs" -Recurse -Filter *.java).FullName; Test-Step 'stubs'
  & javac -nowarn -Xlint:-options --release 8 -encoding UTF-8 -cp "$tmp\stubs;$fw" -d "$tmp\app" (Get-ChildItem "$here\src" -Recurse -Filter *.java).FullName; Test-Step 'application'
  & java -cp $r8 com.android.tools.r8.D8 --release --min-api 26 --lib (Split-Path (Split-Path (Get-Command java).Source)) --lib "$tmp\stubs" --lib $fw --output "$tmp\dex" (Get-ChildItem "$tmp\app" -Recurse -Filter *.class).FullName; Test-Step 'dex'
  & java "$here\tools\Apk.java" $site "$tmp\dex\classes.dex" "$here\key\key.p12" $pass $Code $Version "$site\BigSky.apk"; Test-Step 'assembly'
} finally { Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue }
