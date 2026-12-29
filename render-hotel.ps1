# Run from Windows PowerShell 5.1. Local synthesis only, never play to a speaker.
$ErrorActionPreference = 'Stop'
$source = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'hotel-course.js') -Encoding UTF8 -Raw
if ($source -notmatch '(?s)^\s*window\.SpeakFlowHotelPack\s*=\s*(\{.*\});\s*$') { throw 'Invalid hotel data wrapper' }
$pack = ConvertFrom-Json -InputObject $Matches[1]
$lines = @($pack.scenes | ForEach-Object { $_.lines })
if ($pack.id -cne 'hotel' -or $lines.Count -ne 15) { throw 'Expected the hotel lesson with 15 lines' }
for ($i=0; $i -lt $lines.Count; $i++) {
    if ($lines[$i].audio -cne "audio/hotel/$i.wav" -or [string]::IsNullOrWhiteSpace($lines[$i].en)) {
        throw "Invalid hotel line $i"
    }
}
$folder = $PSScriptRoot
foreach ($part in @('audio','hotel')) {
    $folder = Join-Path $folder $part
    if (-not (Test-Path -LiteralPath $folder)) {
        New-Item -ItemType Directory -Path $folder | Out-Null
    }
    $entry = Get-Item -LiteralPath $folder -Force
    if (-not $entry.PSIsContainer -or ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Expected a local audio directory'
    }
}
Add-Type -AssemblyName System.Speech
$voice = New-Object System.Speech.Synthesis.SpeechSynthesizer
$created = 0
try {
    $voice.SetOutputToNull()
    $voice.SelectVoice('Microsoft Zira Desktop')
    $voice.Rate = -1
    for ($i=0; $i -lt $lines.Count; $i++) {
        $target = Join-Path $folder "$i.wav"
        if (Test-Path -LiteralPath $target) {
            $existing = Get-Item -LiteralPath $target -Force
            if ($existing.PSIsContainer -or $existing.Length -le 44 -or ($existing.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
                throw "Invalid pre-existing file at hotel line $i. Inspect it before retrying."
            }
            continue
        }
        $buffer = New-Object IO.MemoryStream
        try {
            $voice.SetOutputToWaveStream($buffer)
            $voice.Speak([string]$lines[$i].en)
            $voice.SetOutputToNull()
            $bytes = $buffer.ToArray()
            if ($bytes.Length -le 44) { throw "No audio for hotel line $i" }
            $file = [IO.File]::Open($target, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
            try { $file.Write($bytes, 0, $bytes.Length) }
            finally { $file.Dispose() }
            $created++
        }
        finally { $buffer.Dispose() }
    }
}
finally { $voice.Dispose() }
Write-Output "Hotel WAV files created: $created. Existing files retained: $($lines.Count - $created)."
