# Uses the real mouse over a full-screen window that belongs to another app (this one), and prints as JSON how many
# clicks that window got from each step. For scripts/e2e.mjs, which checks that the floating recorder is not in the way.
#   mouse.ps1 -Steps 'tap:10,20 rest:10,20 drag:10,20,30,40' [-Shot picture.png]
# tap: go there and click at once. rest: go there and stay. drag: rest, press, move, let go. shot: picture of the screen.
param([string]$Steps, [string]$Shot)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -Namespace Od -Name Mouse -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern void mouse_event(uint flags, int dx, int dy, uint data, System.UIntPtr extra);
'@
function Pump([int]$ms) { $end = [DateTime]::Now.AddMilliseconds($ms); while ([DateTime]::Now -lt $end) { [Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 5 } }
function Button([uint32]$flag) { [Od.Mouse]::mouse_event($flag, 0, 0, 0, [UIntPtr]::Zero) }
$form = New-Object Windows.Forms.Form -Property @{ FormBorderStyle = 'None'; StartPosition = 'Manual'; Bounds = [Windows.Forms.Screen]::PrimaryScreen.WorkingArea; BackColor = 'Gainsboro'; Text = 'Another app' }
$script:clicks = 0
$form.Add_MouseDown({ $script:clicks++ })
$form.Show(); $form.TopMost = $true; $form.TopMost = $false
[void][Od.Mouse]::SetCursorPos(200, 200); Pump 700
$got = @()
foreach ($step in $Steps.Split(' ')) {
  $script:clicks = 0
  $kind, $at = $step.Split(':')
  $n = @($at -split ',' | ForEach-Object { [int]$_ })
  [void][Od.Mouse]::SetCursorPos($n[0], $n[1])
  if ($kind -eq 'tap') { Button 2; Button 4; Pump 150 }
  elseif ($kind -eq 'rest') { Pump 900 }
  elseif ($kind -eq 'drag') {
    Pump 900; Button 2; Pump 150
    foreach ($i in 1..10) { [void][Od.Mouse]::SetCursorPos($n[0] + ($n[2] - $n[0]) * $i / 10, $n[1] + ($n[3] - $n[1]) * $i / 10); Pump 30 }
    Pump 100; Button 4; Pump 300
  }
  $got += $script:clicks
  if ($Shot -and $kind -eq 'rest') {
    $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds
    $pic = New-Object Drawing.Bitmap $b.Width, $b.Height
    [Drawing.Graphics]::FromImage($pic).CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size)
    $pic.Save($Shot)
  }
}
Pump 300
$form.Close()
ConvertTo-Json -Compress $got
