[CmdletBinding()]
param([switch]$WithSdk)

$ErrorActionPreference = 'Stop'
$project = Split-Path $PSScriptRoot -Parent
Push-Location $project
try {
    $buildScript = if ($WithSdk) { 'build:crazygames' } else { 'build:crazygames:basic' }
    & npm.cmd run $buildScript
    if ($LASTEXITCODE -ne 0) { throw 'CrazyGames build failed' }
    $output = if ($WithSdk) { 'dist-crazygames' } else { 'dist-crazygames-basic' }
    $files = Get-ChildItem -LiteralPath $output -File -Recurse | Measure-Object -Property Length -Sum
    $sizeLimit = if ($WithSdk) { 250000000 } else { 50000000 }
    if ($files.Count -gt 1500 -or $files.Sum -gt $sizeLimit) {
        throw "CrazyGames build exceeds the package limits: $($files.Count) files, $($files.Sum) bytes."
    }
    $buildTime = [DateTimeOffset]::UtcNow.ToOffset([TimeSpan]::FromHours(4))
    $variant = if ($WithSdk) { 'SDK' } else { 'Basic' }
    $name = "EchoHunt-CrazyGames-$variant-" + $buildTime.ToString('yyyy-MM-dd-HHmmss')
    New-Item -ItemType Directory -Path 'releases' -Force | Out-Null
    $archive = Join-Path $project "releases/$name.zip"
    # CrazyGames expects index.html directly at the archive root, without the Windows launcher.
    Compress-Archive -Path "$output/*" -DestinationPath $archive -CompressionLevel Optimal
    Get-Item -LiteralPath $archive | Select-Object FullName, Length
} finally {
    Pop-Location
}
