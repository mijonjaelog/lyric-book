# 이 컴퓨터에서만 열리는 미리보기 서버. GitHub Pages 처럼 /lyric-book/ 하위 경로로 제공한다.
param([int]$Port = 8123, [string]$Root = (Split-Path $PSScriptRoot -Parent), [switch]$Open, [string]$Page = '')
$Root = [IO.Path]::GetFullPath($Root).TrimEnd('\')
$prefix = '/lyric-book/'
$mime = @{ '.html'='text/html; charset=utf-8'; '.css'='text/css; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.json'='application/json; charset=utf-8'; '.svg'='image/svg+xml'; '.png'='image/png'; '.jpg'='image/jpeg'; '.jpeg'='image/jpeg'; '.webp'='image/webp'; '.mp3'='audio/mpeg'; '.wav'='audio/wav'; '.ogg'='audio/ogg'; '.m4a'='audio/mp4'; '.lrc'='text/plain; charset=utf-8'; '.txt'='text/plain; charset=utf-8' }
$srv = New-Object Net.HttpListener
$srv.Prefixes.Add("http://localhost:$Port/")
try { $srv.Start() } catch {
  # 이미 켜져 있으면 그 서버의 화면만 연다
  Write-Host "미리보기가 이미 켜져 있거나 $Port 포트를 쓸 수 없습니다. 열려 있던 미리보기 창을 닫고 다시 실행해 보세요."
  if ($Open) { Start-Process "http://localhost:$Port$prefix$Page" }
  exit 1
}
Write-Host "미리보기: http://localhost:$Port$prefix  (끝내려면 이 창을 닫으세요)"
if ($Open) { Start-Process "http://localhost:$Port$prefix$Page" }
$utf8 = New-Object Text.UTF8Encoding($false)
function Send-Text($r, [int]$code, [string]$text) {
  $r.StatusCode = $code; $r.ContentType = 'text/plain; charset=utf-8'
  $b = $utf8.GetBytes($text); $r.ContentLength64 = $b.Length; $r.OutputStream.Write($b, 0, $b.Length)
}
# 싱크 도구의 저장 요청. 이 서버가 띄운 화면에서 온 요청만 받고, 등록된 곡의 LRC 만 쓴다.
function Save-Sync($q, $r) {
  if ($q.HttpMethod -eq 'GET') { $r.StatusCode = 204; return }
  if ($q.HttpMethod -ne 'POST' -or $q.Headers['Origin'] -ne "http://localhost:$Port" -or $q.ContentType -notlike 'application/json*') { Send-Text $r 403 '허용되지 않은 요청입니다.'; return }
  if ($q.ContentLength64 -lt 0 -or $q.ContentLength64 -gt 500000) { Send-Text $r 413 '내용이 너무 큽니다.'; return }
  $body = ConvertFrom-Json (New-Object IO.StreamReader($q.InputStream, $utf8)).ReadToEnd()
  $slug = [string]$body.slug; $lrc = [string]$body.lrc
  $file = "$Root\data\tracks.json"; $json = [IO.File]::ReadAllText($file, $utf8)
  $tracks = @(ConvertFrom-Json $json | ForEach-Object { $_ })
  if ($slug -cnotmatch '^[a-z0-9]+(-[a-z0-9]+)*$' -or $tracks.slug -cnotcontains $slug) { Send-Text $r 400 '등록되지 않은 곡입니다.'; return }
  if ($lrc -notmatch '(?m)^\[\d+:\d\d\.\d\d\]') { Send-Text $r 400 'LRC 형식이 아닙니다.'; return }
  $rel = "assets/lyrics-sync/$slug.lrc"
  # 해당 곡 항목 안의 lyricsSync 값만 바꾼다. 다른 내용과 줄 모양은 그대로 둔다.
  $rx = New-Object Text.RegularExpressions.Regex ('("slug"\s*:\s*"' + $slug + '"(?:(?!"slug"\s*:)[\s\S])*?"lyricsSync"\s*:\s*)(?:null|"[^"]*")')
  if (-not $rx.IsMatch($json)) { Send-Text $r 409 'tracks.json 의 이 곡에 lyricsSync 항목이 없습니다. "lyricsSync": null 을 slug 아래에 추가해 주세요.'; return }
  $new = $rx.Replace($json, ('${1}"' + $rel + '"'), 1)
  [void][IO.Directory]::CreateDirectory("$Root\assets\lyrics-sync")
  [IO.File]::WriteAllText("$Root\assets\lyrics-sync\$slug.lrc", $lrc, $utf8)
  if ($new -cne $json) { [IO.File]::WriteAllText($file, $new, $utf8) }
  Write-Host "저장: $rel"
  Send-Text $r 200 $rel
}
while ($srv.IsListening) {
  $c = $srv.GetContext(); $q = $c.Request; $r = $c.Response
  try {
    $p = $q.Url.AbsolutePath
    if ($p -eq '/') { $r.Redirect($prefix); continue }
    if ($p -eq "${prefix}__sync") {
      try { Save-Sync $q $r } catch { Write-Host $_; Send-Text $r 500 '파일을 쓰지 못했습니다.' }
      continue
    }
    $file = $null
    if ($p.StartsWith($prefix)) {
      $rel = [Uri]::UnescapeDataString($p.Substring($prefix.Length)).Replace('/', '\')
      $file = [IO.Path]::GetFullPath("$Root\$rel")
      if ([IO.Directory]::Exists($file)) { $file = Join-Path $file 'index.html' }
      if (-not $file.StartsWith("$Root\")) { $file = $null }
    }
    if (-not $file -or -not [IO.File]::Exists($file)) { $r.StatusCode = 404; $file = "$Root\404.html" }
    $type = $mime[[IO.Path]::GetExtension($file).ToLower()]
    $r.ContentType = if ($type) { $type } else { 'application/octet-stream' }
    $r.Headers['Cache-Control'] = 'no-cache'
    $fs = [IO.File]::Open($file, 'Open', 'Read', 'ReadWrite')
    try {
      $from = [long]0; $to = $fs.Length - 1
      if ($r.StatusCode -eq 200) {
        $r.Headers['Accept-Ranges'] = 'bytes'
        if ($q.Headers['Range'] -match '^bytes=(\d+)-(\d*)$') {
          $from = [long]$Matches[1]
          if ($from -gt $to) { $r.StatusCode = 416; $r.Headers['Content-Range'] = "bytes */$($fs.Length)"; continue }
          if ($Matches[2]) { $to = [Math]::Min($to, [long]$Matches[2]) }
          $to = [Math]::Min($to, $from + 1048575)
          $r.StatusCode = 206; $r.Headers['Content-Range'] = "bytes $from-$to/$($fs.Length)"
        }
      }
      $left = $to - $from + 1; $r.ContentLength64 = $left
      if ($q.HttpMethod -ne 'HEAD') {
        [void]$fs.Seek($from, 'Begin'); $buf = New-Object byte[] 65536
        while ($left -gt 0) { $n = $fs.Read($buf, 0, [Math]::Min($buf.Length, $left)); if ($n -le 0) { break }; $r.OutputStream.Write($buf, 0, $n); $left -= $n }
      }
    } finally { $fs.Dispose() }
  } catch { } finally { try { $r.Close() } catch { } }
}
