# tracks.json 을 읽어 곡별 공유 페이지(tracks/<slug>/index.html)와 404.html 을 만든다.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$utf8 = New-Object Text.UTF8Encoding($false)
function Read-Json($p) { ConvertFrom-Json ([IO.File]::ReadAllText((Join-Path $root $p), $utf8)) }
function Get-Attr($s) { [Net.WebUtility]::HtmlEncode([string]$s) }
$script:warn = 0
function Show-Warn($s) { $script:warn++; Write-Host "  [확인] $s" -ForegroundColor Yellow }

# MP3 앞뒤의 ID3 태그(제목, 아티스트, 제작 정보, 가사, 표지)를 잘라 낸다. 소리 데이터는 바꾸지 않는다.
function Remove-Id3($path) {
  $b = [IO.File]::ReadAllBytes($path); $s = 0; $e = $b.Length
  while ($e - $s -gt 10 -and $b[$s] -eq 0x49 -and $b[$s + 1] -eq 0x44 -and $b[$s + 2] -eq 0x33) {
    $n = 10 + ([int]$b[$s + 6] * 2097152) + ([int]$b[$s + 7] * 16384) + ([int]$b[$s + 8] * 128) + [int]$b[$s + 9]
    if ($b[$s + 5] -band 0x10) { $n += 10 }
    $s += $n
  }
  if ($e - $s -gt 128 -and $b[$e - 128] -eq 0x54 -and $b[$e - 127] -eq 0x41 -and $b[$e - 126] -eq 0x47) { $e -= 128 }
  if ($s -ge $e) { Show-Warn "태그를 읽지 못해 그대로 둡니다: $path"; return }
  if ($s -eq 0 -and $e -eq $b.Length) { return }
  $out = New-Object byte[] ($e - $s); [Array]::Copy($b, $s, $out, 0, $e - $s)
  [IO.File]::WriteAllBytes($path, $out)
  Write-Host "  태그 제거: $(Split-Path $path -Leaf)"
}
Get-ChildItem -LiteralPath (Join-Path $root 'assets/audio') -Filter *.mp3 | ForEach-Object { Remove-Id3 $_.FullName }
# 비트레이트가 변하는 MP3 는 재생 위치를 옮길 때 싱크가 어긋난다
Get-ChildItem -LiteralPath (Join-Path $root 'assets/audio') -Filter *.mp3 | ForEach-Object {
  $s = [IO.File]::OpenRead($_.FullName); $b = New-Object byte[] 200; [void]$s.Read($b, 0, 200); $s.Close()
  if ([Text.Encoding]::ASCII.GetString($b) -cmatch 'Xing|VBRI') { Write-Host "  [확인] 고정 비트레이트(CBR)로 바꿔야 싱크가 맞습니다: $($_.Name)" -ForegroundColor Yellow }
}

$site = Read-Json 'data/site.json'
$tracks = @(Read-Json 'data/tracks.json' | ForEach-Object { $_ })
$artists = @(Read-Json 'data/artists.json' | ForEach-Object { $_ })
$worlds = @(Read-Json 'data/worlds.json' | ForEach-Object { $_ })
$albums = @(Read-Json 'data/albums.json' | ForEach-Object { $_ })
$html = [IO.File]::ReadAllText((Join-Path $root 'index.html'), $utf8)
$base = ([string]$site.siteUrl).TrimEnd('/') + '/'

function New-Meta($title, $desc, $url, $image, $type) {
  $m = "<title>$(Get-Attr $title)</title>`n<meta name=`"description`" content=`"$(Get-Attr $desc)`">`n<link rel=`"canonical`" href=`"$(Get-Attr $url)`">`n<meta property=`"og:type`" content=`"$type`">`n<meta property=`"og:site_name`" content=`"$(Get-Attr $site.title)`">`n<meta property=`"og:title`" content=`"$(Get-Attr $title)`">`n<meta property=`"og:description`" content=`"$(Get-Attr $desc)`">`n<meta property=`"og:url`" content=`"$(Get-Attr $url)`">"
  if ($image) {
    $abs = if ($image -match '^https?://') { $image } else { $base + $image }
    $m += "`n<meta property=`"og:image`" content=`"$(Get-Attr $abs)`">`n<meta name=`"twitter:card`" content=`"summary_large_image`">"
  }
  $m
}
function Save-Page($rel, $meta, $up = "./") {
  $a = $html.IndexOf('<!--META-->') + 11; $b = $html.IndexOf('<!--/META-->')
  $out = $html.Substring(0, $a) + "`n" + $meta + "`n" + $html.Substring($b).Replace("<base href=`"./`">", "<base href=`"$up`">")
  $path = Join-Path $root $rel
  [void][IO.Directory]::CreateDirectory((Split-Path $path -Parent))
  [IO.File]::WriteAllText($path, $out, $utf8)
}

$seen = @{}; $made = 0
foreach ($t in $tracks) {
  if ($t.published -eq $false) { continue }
  Write-Host "- $($t.title)"
  if ([string]$t.slug -cnotmatch '^[a-z0-9]+(-[a-z0-9]+)*$') { Show-Warn "slug '$($t.slug)' 는 영문 소문자, 숫자, 하이픈만 쓸 수 있어 건너뜁니다."; continue }
  if ($seen[$t.slug]) { Show-Warn "slug '$($t.slug)' 가 중복되어 건너뜁니다."; continue }
  $seen[$t.slug] = $true
  foreach ($k in 'cover', 'coverThumb', 'audioSrc', 'lyrics', 'lyricsSync') {
    $v = $t.$k
    if ($v -and $v -notmatch '^https?://' -and -not (Test-Path -LiteralPath (Join-Path $root $v))) { Show-Warn "$k 파일이 없습니다: $v" }
  }
  foreach ($id in @($t.artists)) { if ($id -and $artists.id -notcontains $id) { Show-Warn "artists.json 에 없는 id: $id" } }
  foreach ($id in @($t.worlds)) { if ($id -and $worlds.id -notcontains $id) { Show-Warn "worlds.json 에 없는 id: $id" } }
  if ($t.album -and $albums.id -notcontains $t.album) { Show-Warn "albums.json 에 없는 id: $($t.album)" }
  $who = ($artists | Where-Object { @($t.artists) -contains $_.id } | ForEach-Object { $_.name }) -join ', '
  if (-not $who) { $who = ($albums | Where-Object { $_.id -eq $t.album }).title }
  if (-not $who) { $who = ($worlds | Where-Object { @($t.worlds)[0] -eq $_.id }).name }
  $desc = if ($t.intro) { @($t.intro)[0] } else { $site.description }
  $cover = if ($t.cover) { $t.cover } else { ($albums | Where-Object { $_.id -eq $t.album }).cover }
  $title = if ($t.shortTitle) { $t.shortTitle } else { $t.title }
  Save-Page "tracks/$($t.slug)/index.html" (New-Meta "$title | $who" $desc "${base}tracks/$($t.slug)/" $cover 'music.song') "../../"
  $made++
}
Save-Page '404.html' "<title>$(Get-Attr $site.title)</title>`n<meta name=`"robots`" content=`"noindex`">`n<meta name=`"page-404`" content=`"1`">"
Write-Host ''
Write-Host "곡 페이지 $made 개를 만들었습니다. 확인할 항목: $($script:warn)개"
