[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$project = Split-Path $PSScriptRoot -Parent
Push-Location $project
try {
    & npm.cmd run build:yandex
    if ($LASTEXITCODE -ne 0) { throw 'Yandex Games build failed' }
    $output = 'dist-yandex'
    $index = Join-Path $project "$output/index.html"
    if (-not (Select-String -LiteralPath $index -Pattern '/sdk\.js' -Quiet)) {
        throw 'Yandex Games build is missing <script src="/sdk.js"></script> in index.html'
    }
    $buildTime = [DateTimeOffset]::UtcNow.ToOffset([TimeSpan]::FromHours(4))
    $name = 'EchoHunt-Yandex-' + $buildTime.ToString('yyyy-MM-dd-HHmmss')
    New-Item -ItemType Directory -Path 'releases' -Force | Out-Null
    $archive = Join-Path $project "releases/$name.zip"
    # Yandex Games expects index.html directly at the ZIP archive root.
    Compress-Archive -Path "$output/*" -DestinationPath $archive -CompressionLevel Optimal
    $item = Get-Item -LiteralPath $archive
    if ($item.Length -gt 100000000) {
        throw "Yandex Games archive exceeds the 100 MB limit: $($item.Length) bytes."
    }
    $item | Select-Object FullName, Length
} finally {
    Pop-Location
}
