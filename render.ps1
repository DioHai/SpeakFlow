$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Speech
$v=New-Object System.Speech.Synthesis.SpeechSynthesizer
$v.SelectVoice('Microsoft Zira Desktop')
$dir=New-Item -ItemType Directory -Path "$PSScriptRoot\audio" -Force
$i=0
foreach($line in (Get-Content "$PSScriptRoot\course.js" -Encoding UTF8)){
 if($line.Contains('|') -and $line -notmatch '^const scenes'){
 $s=($line.Split('|')[0] -replace '^const lines = .','')
 $v.Rate= -1
 $v.SetOutputToWaveFile("$dir\$i.wav")
 $v.Speak($s)
 $v.SetOutputToNull()
 $i++
 }}
$v.Dispose()
if($i -ne 40){throw $i}
