[CmdletBinding()]
param(
    [string]$OutputDirectory,
    [switch]$Latest
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoSlug = "roseforljh/RayBox-rx"
$requiredLocalAssets = @("raybox-windows-amd64.exe", "LICENSE", "RayBox-Protocol-LICENSE", "SOURCE.txt")

$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$defaultOutputDirectory = Join-Path $root "kunbox-electron\resources\libs\raybox"
if ([string]::IsNullOrWhiteSpace($OutputDirectory)) {
    $OutputDirectory = $defaultOutputDirectory
}

$lockPath = Join-Path (Split-Path $OutputDirectory -Parent) "raybox-windows.lock.json"
if (-not $Latest -and -not (Test-Path -LiteralPath $lockPath)) {
    $lockPath = Join-Path $root "kunbox-electron\resources\libs\raybox-windows.lock.json"
}

function Get-Sha256([string]$Path) {
    $sha = [Security.Cryptography.SHA256]::Create()
    $stream = [IO.File]::OpenRead($Path)
    try { return ([BitConverter]::ToString($sha.ComputeHash($stream))).Replace('-', '').ToLowerInvariant() }
    finally { $stream.Dispose(); $sha.Dispose() }
}

function Parse-WindowsReleaseTag([string]$Tag) {
    if ($Tag -cmatch '^(?:windows-)?v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$') {
        return [pscustomobject]@{
            Version = "$($Matches[1]).$($Matches[2]).$($Matches[3])"
            Major   = [int]$Matches[1]
            Minor   = [int]$Matches[2]
            Patch   = [int]$Matches[3]
        }
    }
    return $null
}

function Get-ReleaseAssetName([string]$Tag, [string]$LocalName) {
    if ($Tag.StartsWith("windows-") -or $LocalName -ceq "raybox-windows-amd64.exe") {
        return $LocalName
    }
    return "windows-$LocalName"
}

function Get-AssetDigest($Asset) {
    $prop = $Asset.PSObject.Properties["digest"]
    if ($null -eq $prop -or [string]::IsNullOrWhiteSpace([string]$prop.Value)) {
        return $null
    }
    $raw = [string]$prop.Value
    if ($raw -cmatch '^sha256:([0-9a-f]{64})$') {
        return $Matches[1]
    }
    return $null
}

function Get-WindowsReleaseAssetMap($Release) {
    $assetsProp = $Release.PSObject.Properties["assets"]
    if ($null -eq $assetsProp -or $null -eq $assetsProp.Value) {
        return $null
    }
    $tag = [string]$Release.tag_name
    $assetsVal = $assetsProp.Value
    $assetList = if ($assetsVal -is [System.Array]) { $assetsVal } else { @($assetsVal) }
    $map = @{}
    foreach ($asset in $assetList) {
        $remoteName = [string]$asset.name
        if ($tag.StartsWith("windows-")) {
            $localName = $remoteName
        } elseif ($remoteName -ceq "raybox-windows-amd64.exe") {
            $localName = $remoteName
        } elseif ($remoteName.StartsWith("windows-")) {
            $localName = $remoteName.Substring("windows-".Length)
        } else {
            continue
        }
        if ($localName -notmatch '^[A-Za-z0-9][A-Za-z0-9._-]*$') {
            return $null
        }
        $digest = Get-AssetDigest $asset
        if ($null -eq $digest -or [int64]$asset.size -le 0) {
            return $null
        }
        $map[$localName] = [pscustomobject]@{
            RemoteName = $remoteName
            LocalName  = $localName
            Size       = [int64]$asset.size
            Sha256     = $digest
        }
    }
    foreach ($req in (@("manifest.json") + $requiredLocalAssets)) {
        if (-not $map.ContainsKey($req)) {
            return $null
        }
    }
    return $map
}

function Resolve-TagCommit([string]$Repository, [string]$Tag) {
    $refJson = (& gh api "repos/$Repository/git/ref/tags/$Tag") -join "`n"
    if ($LASTEXITCODE -ne 0) { throw "Failed to resolve RayBox release tag: $Tag" }
    $ref = $refJson | ConvertFrom-Json
    $depth = 0
    while ($ref.object.type -eq 'tag' -and $depth -lt 8) {
        $tagJson = (& gh api "repos/$Repository/git/tags/$($ref.object.sha)") -join "`n"
        if ($LASTEXITCODE -ne 0) { throw "Failed to resolve annotated RayBox tag: $Tag" }
        $ref = $tagJson | ConvertFrom-Json
        $depth += 1
    }
    if ($ref.object.type -ne 'commit' -or $ref.object.sha -notmatch '^[0-9a-f]{40}$') {
        throw "RayBox tag does not point to a valid commit: $Tag"
    }
    return [string]$ref.object.sha
}

function Resolve-LatestWindowsRelease([string]$Repository) {
    $candidates = @()
    for ($page = 1; $page -le 20; $page += 1) {
        $raw = (& gh api "repos/$Repository/releases?per_page=100&page=$page") -join "`n"
        if ($LASTEXITCODE -ne 0) { throw "Failed to query GitHub releases for $Repository" }
        $parsedJson = ConvertFrom-Json -InputObject $raw
        $items = if ($null -eq $parsedJson) { @() } elseif ($parsedJson -is [System.Array]) { $parsedJson } else { @($parsedJson) }
        foreach ($release in $items) {
            if ($release.draft -or $release.prerelease) { continue }
            $parsed = Parse-WindowsReleaseTag ([string]$release.tag_name)
            if ($null -eq $parsed) { continue }
            $assetMap = Get-WindowsReleaseAssetMap $release
            if ($null -eq $assetMap) { continue }
            $candidates += [pscustomobject]@{
                Tag      = [string]$release.tag_name
                Version  = $parsed.Version
                Major    = $parsed.Major
                Minor    = $parsed.Minor
                Patch    = $parsed.Patch
                Assets   = $assetMap
            }
        }
        if ($items.Count -lt 100) { break }
    }
    if ($candidates.Count -eq 0) {
        throw "No valid official RayBox Windows release found in $Repository"
    }
    $best = $candidates | Sort-Object -Property @{ Expression = "Major"; Descending = $true }, @{ Expression = "Minor"; Descending = $true }, @{ Expression = "Patch"; Descending = $true } | Select-Object -First 1
    $commit = Resolve-TagCommit $Repository $best.Tag
    return [pscustomobject]@{
        Repository     = $Repository
        Tag            = $best.Tag
        Version        = $best.Version
        Commit         = $commit
        ManifestSha256 = $best.Assets["manifest.json"].Sha256
        Assets         = $best.Assets
    }
}

function Assert-LockSchema($Lock) {
    $legacyIdentity = $Lock.commit -cmatch '^[0-9a-f]{40}$' -and
        $Lock.tag -ceq "windows-$($Lock.commit)" -and $Lock.version -ceq "1.0.0-$($Lock.commit.Substring(0, 12))"
    $semanticIdentity = $Lock.version -cmatch '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$' -and
        ($Lock.tag -ceq "windows-v$($Lock.version)" -or $Lock.tag -ceq "v$($Lock.version)")
    if ($Lock.repository -ne $repoSlug -or
        $Lock.commit -notmatch '^[0-9a-f]{40}$' -or
        -not ($legacyIdentity -or $semanticIdentity) -or
        $Lock.product -ne "RayBox" -or
        $Lock.manifestSha256 -notmatch '^[0-9a-f]{64}$' -or
        $Lock.sourceDigest -notmatch '^[0-9a-f]{64}$') {
        throw "RayBox Windows lock is invalid"
    }
}

function Assert-Release([string]$Directory, $Expected) {
    $manifestPath = Join-Path $Directory "raybox-windows-manifest.json"
    $executablePath = Join-Path $Directory "raybox-windows-amd64.exe"
    if (-not (Test-Path -LiteralPath $manifestPath) -or -not (Test-Path -LiteralPath $executablePath)) {
        return $false
    }
    if ((Get-Sha256 $manifestPath) -ne $Expected.manifestSha256) {
        throw "RayBox manifest SHA-256 mismatch"
    }
    $manifest = [Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($manifestPath)) | ConvertFrom-Json
    $repoMatches = $manifest.repository -eq $Expected.repository -or $manifest.repository -eq "https://github.com/$($Expected.repository)"
    if (-not $repoMatches -or
        $manifest.commit -ne $Expected.commit -or
        $manifest.fullHead -ne $Expected.commit -or
        $manifest.tag -ne $Expected.tag -or
        $manifest.product -ne $Expected.product -or
        $manifest.version -ne $Expected.version -or
        $manifest.dirty -or
        $manifest.goos -ne "windows" -or
        $manifest.goarch -ne "amd64" -or
        $manifest.sourceDigest -notmatch '^[0-9a-f]{64}$') {
        throw "RayBox manifest does not match the trusted release"
    }
    if ($Expected.PSObject.Properties["sourceDigest"] -and -not [string]::IsNullOrWhiteSpace([string]$Expected.sourceDigest)) {
        if ($manifest.sourceDigest -ne $Expected.sourceDigest) {
            throw "RayBox manifest sourceDigest does not match the trusted lock"
        }
    }
    foreach ($req in $requiredLocalAssets) {
        if ($null -eq $manifest.assets.PSObject.Properties[$req]) {
            throw "Missing required RayBox asset in manifest: $req"
        }
    }
    foreach ($name in $manifest.assets.PSObject.Properties.Name) {
        $asset = $manifest.assets.$name
        if ($asset.file -cne $name -or $name -notmatch '^[A-Za-z0-9][A-Za-z0-9._-]*$') {
            throw "Invalid RayBox asset path"
        }
        $path = Join-Path $Directory $asset.file
        if (-not (Test-Path -LiteralPath $path)) { throw "Missing RayBox asset: $($asset.file)" }
        $item = Get-Item -LiteralPath $path
        if ($item.Length -ne [int64]$asset.size -or (Get-Sha256 $path) -ne $asset.sha256) {
            throw "RayBox asset checksum mismatch: $($asset.file)"
        }
    }
    if ((Get-Sha256 $executablePath) -ne $manifest.assets.'raybox-windows-amd64.exe'.sha256) {
        throw "RayBox executable checksum mismatch"
    }
    return $manifest
}

function Write-RayBoxLock([string]$Path, $Manifest, [string]$ManifestSha256) {
    $lockObj = [ordered]@{
        repository     = $repoSlug
        commit         = [string]$Manifest.commit
        tag            = [string]$Manifest.tag
        sourceDigest   = [string]$Manifest.sourceDigest
        product        = [string]$Manifest.product
        version        = [string]$Manifest.version
        manifestSha256 = $ManifestSha256
    }
    New-Item -ItemType Directory -Path (Split-Path $Path -Parent) -Force | Out-Null
    $json = ($lockObj | ConvertTo-Json -Depth 4) + "`n"
    [IO.File]::WriteAllText($Path, $json, [Text.UTF8Encoding]::new($false))
}

function Install-DirectoryAtomically([string]$SourceDir, [string]$TargetDir) {
    $parent = Split-Path $TargetDir -Parent
    New-Item -ItemType Directory -Path $parent -Force | Out-Null
    $backupDir = "$TargetDir.bak-$PID"
    $hadExisting = Test-Path -LiteralPath $TargetDir
    if ($hadExisting) {
        if (Test-Path -LiteralPath $backupDir) { Remove-Item -LiteralPath $backupDir -Recurse -Force }
        Move-Item -LiteralPath $TargetDir -Destination $backupDir
    }
    try {
        Move-Item -LiteralPath $SourceDir -Destination $TargetDir
        if ($hadExisting -and (Test-Path -LiteralPath $backupDir)) {
            Remove-Item -LiteralPath $backupDir -Recurse -Force
        }
    } catch {
        if ($hadExisting -and -not (Test-Path -LiteralPath $TargetDir) -and (Test-Path -LiteralPath $backupDir)) {
            Move-Item -LiteralPath $backupDir -Destination $TargetDir
        }
        throw
    }
}

$remoteAssets = $null
if ($Latest) {
    $latestRelease = Resolve-LatestWindowsRelease $repoSlug
    $remoteAssets = $latestRelease.Assets
    $expected = [pscustomobject]@{
        repository     = $repoSlug
        commit         = $latestRelease.Commit
        tag            = $latestRelease.Tag
        product        = "RayBox"
        version        = $latestRelease.Version
        manifestSha256 = $latestRelease.ManifestSha256
    }
    if (Test-Path -LiteralPath $OutputDirectory) {
        $existingManifest = $null
        try {
            $existingManifest = Assert-Release $OutputDirectory $expected
        } catch {
            $existingManifest = $null
        }
        if ($null -ne $existingManifest -and $existingManifest -ne $false) {
            Write-RayBoxLock $lockPath $existingManifest $expected.manifestSha256
            Write-Host "RayBox $($expected.version) ($($expected.tag)) already up to date at $OutputDirectory"
            return
        }
    }
} else {
    $lock = Get-Content $lockPath -Raw -Encoding UTF8 | ConvertFrom-Json
    Assert-LockSchema $lock
    $expected = $lock
    if (Test-Path -LiteralPath $OutputDirectory) {
        $verified = Assert-Release $OutputDirectory $expected
        if ($null -ne $verified -and $verified -ne $false) {
            Write-Host "RayBox $($expected.version) already verified at $OutputDirectory"
            return
        }
        throw "Existing RayBox directory is present but does not match the trusted release"
    }
    $commit = Resolve-TagCommit $expected.repository $expected.tag
    if ($commit -ne $expected.commit) {
        throw "RayBox tag does not point to the locked commit"
    }
}

$temp = Join-Path ([IO.Path]::GetTempPath()) "kunbox-raybox-$PID"
New-Item -ItemType Directory -Path $temp | Out-Null
try {
    $manifestRemoteName = Get-ReleaseAssetName $expected.tag "manifest.json"
    & gh release download $expected.tag --repo $expected.repository --dir $temp --pattern $manifestRemoteName
    if ($LASTEXITCODE -ne 0) { throw "Failed to download RayBox manifest ($manifestRemoteName)" }
    $downloadedManifestPath = Join-Path $temp $manifestRemoteName
    if ((Get-Sha256 $downloadedManifestPath) -ne $expected.manifestSha256) {
        throw "RayBox manifest SHA-256 mismatch"
    }
    $manifest = [Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($downloadedManifestPath)) | ConvertFrom-Json
    foreach ($name in $manifest.assets.PSObject.Properties.Name) {
        if ($name -notmatch '^[A-Za-z0-9][A-Za-z0-9._-]*$' -or $manifest.assets.$name.file -cne $name) {
            throw "Invalid RayBox asset path"
        }
        $remoteName = Get-ReleaseAssetName $expected.tag $name
        if ($null -ne $remoteAssets) {
            if (-not $remoteAssets.ContainsKey($name)) {
                throw "GitHub release missing manifest asset: $remoteName"
            }
            $remoteMeta = $remoteAssets[$name]
            if ($remoteMeta.Size -ne [int64]$manifest.assets.$name.size -or $remoteMeta.Sha256 -ne $manifest.assets.$name.sha256) {
                throw "GitHub release asset digest does not match manifest: $remoteName"
            }
        }
        & gh release download $expected.tag --repo $expected.repository --dir $temp --pattern $remoteName
        if ($LASTEXITCODE -ne 0) { throw "Failed to download RayBox asset: $remoteName" }
        if ($remoteName -cne $name) {
            Move-Item -LiteralPath (Join-Path $temp $remoteName) -Destination (Join-Path $temp $name)
        }
    }
    Move-Item -LiteralPath $downloadedManifestPath -Destination (Join-Path $temp "raybox-windows-manifest.json")
    $verifiedManifest = Assert-Release $temp $expected
    if ($null -eq $verifiedManifest -or $verifiedManifest -eq $false) {
        throw "Downloaded RayBox release failed validation"
    }
    Install-DirectoryAtomically $temp $OutputDirectory
    if ($Latest) {
        Write-RayBoxLock $lockPath $verifiedManifest $expected.manifestSha256
    }
    Write-Host "Downloaded and verified RayBox $($expected.version) ($($expected.tag))"
} finally {
    if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Recurse -Force }
}
