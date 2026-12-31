& {
  $ErrorActionPreference = 'Stop'
  $from = if ($env:ULTRA_FROM) { $env:ULTRA_FROM } else { 'https://github.com/devartin/ultra/releases/latest/download' }
  $name = 'Ultra-windows.exe'
  if (-not [Environment]::Is64BitOperatingSystem) { throw 'Ultra needs 64-bit Windows 10 or 11.' }
  if (Get-Process Ultra -ErrorAction SilentlyContinue) { throw 'Close Ultra first, then run this again.' }
  $work = Join-Path ([IO.Path]::GetTempPath()) ('ultra-' + [guid]::NewGuid())
  New-Item -ItemType Directory $work | Out-Null
  try {
    $setup = Join-Path $work $name
    $sums = Join-Path $work 'SHA256SUMS.txt'
    Write-Host "Downloading $name"
    & curl.exe -fL --progress-bar --retry 3 --connect-timeout 20 -o $setup "$from/$name"
    if ($LASTEXITCODE) { throw 'The download did not finish. Check your connection, then run this again.' }
    & curl.exe -fsSL --retry 3 --connect-timeout 20 -o $sums "$from/SHA256SUMS.txt"
    if ($LASTEXITCODE) { throw 'The checksums could not be downloaded. Run this again in a minute.' }
    $line = Get-Content $sums | Where-Object { $_ -match ('\s' + [regex]::Escape($name) + '$') } | Select-Object -First 1
    $found = (Get-FileHash $setup -Algorithm SHA256).Hash
    if (-not $line -or ($line -split '\s+')[0] -ne $found) {
      throw 'The download arrived damaged, so nothing was installed. Run this again.'
    }
    Write-Host 'Installing'
    $result = Start-Process $setup -ArgumentList '/S' -Wait -PassThru
    if ($result.ExitCode) { throw 'Ultra could not be installed.' }
    $entries = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue |
      Where-Object { $_.DisplayName -match '^Ultra( \d|$)' -and $_.DisplayIcon }
    $places = @($entries | ForEach-Object { ($_.DisplayIcon -split ',')[0].Trim('"') }) +
      @(Get-Item (Join-Path $env:LOCALAPPDATA 'Programs\*\Ultra.exe') -ErrorAction SilentlyContinue | ForEach-Object FullName)
    $program = $places | Where-Object { $_ -like '*\Ultra.exe' -and (Test-Path $_) } | Select-Object -First 1
    Write-Host ''
    if ($program) {
      if (-not (Get-Process Ultra -ErrorAction SilentlyContinue)) { Start-Process $program }
      Write-Host 'Ultra is ready in your Start menu, and opening now.'
    } else {
      Write-Host 'Ultra is ready in your Start menu.'
    }
    Write-Host 'Type a question to begin. Ultra gets everything else it needs.'
  } finally {
    Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
  }
}
