param(
  [int]$Port = 4173,
  [string]$Root = $PSScriptRoot
)

$ErrorActionPreference = 'Stop'
$resolvedRoot = (Resolve-Path $Root).Path.TrimEnd('\')

$mimeTypes = @{
  '.html' = 'text/html; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.js'   = 'application/javascript; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.png'  = 'image/png'
  '.jpg'  = 'image/jpeg'
  '.jpeg' = 'image/jpeg'
  '.webp' = 'image/webp'
  '.svg'  = 'image/svg+xml'
  '.ico'  = 'image/x-icon'
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Prefixes.Add("http://127.0.0.1:$Port/")
$listener.Start()

Write-Host "Serving $resolvedRoot at http://localhost:$Port/"

try {
  while ($listener.IsListening) {
    $context = $listener.GetContext()
    $response = $context.Response

    try {
      $rawPath = $context.Request.Url.AbsolutePath
      $relPath = [System.Uri]::UnescapeDataString($rawPath).TrimStart('/')
      if ([string]::IsNullOrWhiteSpace($relPath)) {
        $relPath = 'index.html'
      }

      $candidate = [System.IO.Path]::GetFullPath((Join-Path $resolvedRoot $relPath))
      $rootPrefix = $resolvedRoot + [System.IO.Path]::DirectorySeparatorChar
      if ($candidate -ne $resolvedRoot -and -not $candidate.StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        $response.StatusCode = 403
        continue
      }

      if (Test-Path $candidate -PathType Container) {
        $candidate = Join-Path $candidate 'index.html'
      }

      if (-not (Test-Path $candidate -PathType Leaf)) {
        $response.StatusCode = 404
        continue
      }

      $ext = [System.IO.Path]::GetExtension($candidate).ToLowerInvariant()
      $response.ContentType = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { 'application/octet-stream' }

      if ($ext -eq '.png' -or $ext -eq '.jpg' -or $ext -eq '.webp') {
        $response.Headers['Cache-Control'] = 'public, max-age=3600'
      } else {
        $response.Headers['Cache-Control'] = 'no-cache'
      }

      $bytes = [System.IO.File]::ReadAllBytes($candidate)
      $response.StatusCode = 200
      $response.ContentLength64 = $bytes.Length
      $response.OutputStream.Write($bytes, 0, $bytes.Length)
    } catch {
      try { $response.StatusCode = 500 } catch {}
    } finally {
      try { $response.OutputStream.Close() } catch {}
      try { $response.Close() } catch {}
    }
  }
} finally {
  $listener.Stop()
  $listener.Close()
}
