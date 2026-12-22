# Локальный "computer use" мост: управление Windows через PowerShell + Win32 API.
# Использование:
#   .\computer-use.ps1 -Action list
#   .\computer-use.ps1 -Action activate -WindowTitle "Chrome"
#   .\computer-use.ps1 -Action screenshot -WindowTitle "Chrome" -Out C:\tmp\shot.png
#   .\computer-use.ps1 -Action click -X 500 -Y 300 [-Button right]
#   .\computer-use.ps1 -Action type -Text "privet"
#   .\computer-use.ps1 -Action key -Keys "^t"
#   .\computer-use.ps1 -Action uia -WindowTitle "Chrome"

param(
  [Parameter(Mandatory = $true)]
  [ValidateSet("list", "activate", "screenshot", "click", "type", "key", "uia", "open", "clickname")]
  [string]$Action,
  [string]$WindowTitle = "",
  [string]$Text = "",
  [string]$Keys = "",
  [string]$Out = "",
  [int]$X = -1,
  [int]$Y = -1,
  [ValidateSet("left", "right", "middle")]
  [string]$Button = "left"
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class CuWin32 {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint data, UIntPtr extra);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int max);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  public const uint LEFTDOWN = 0x0002, LEFTUP = 0x0004, RIGHTDOWN = 0x0008, RIGHTUP = 0x0010, MIDDLEDOWN = 0x0020, MIDDLEUP = 0x0040;
}
"@

function Get-Window([string]$titlePart) {
  $procs = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle }
  if ($titlePart) {
    $match = $procs | Where-Object { $_.MainWindowTitle -like "*$titlePart*" -or $_.ProcessName -like "*$titlePart*" } | Select-Object -First 1
  } else {
    $match = $procs | Select-Object -First 1
  }
  if (-not $match) { throw "Окно не найдено: $titlePart" }
  return $match
}

switch ($Action) {
  "list" {
    Get-Process |
      Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle } |
      Select-Object Id, ProcessName, MainWindowTitle |
      ConvertTo-Json -Compress -Depth 3
  }

  "activate" {
    $p = Get-Window $WindowTitle
    [void][CuWin32]::ShowWindow($p.MainWindowHandle, 9)
    $ok = [CuWin32]::SetForegroundWindow($p.MainWindowHandle)
    [pscustomobject]@{ ok = $ok; pid = $p.Id; title = $p.MainWindowTitle } | ConvertTo-Json -Compress
  }

  "screenshot" {
    Add-Type -AssemblyName System.Windows.Forms
    if (-not $Out) { $Out = Join-Path $env:TEMP "cu-screenshot.png" }
    $rect = New-Object CuWin32+RECT
    if ($WindowTitle) {
      $p = Get-Window $WindowTitle
      [void][CuWin32]::GetWindowRect($p.MainWindowHandle, [ref]$rect)
      $x = $rect.Left; $y = $rect.Top
      $w = $rect.Right - $rect.Left; $h = $rect.Bottom - $rect.Top
    } else {
      $vs = [System.Windows.Forms.SystemInformation]::VirtualScreen
      $x = $vs.X; $y = $vs.Y; $w = $vs.Width; $h = $vs.Height
    }
    if ($w -le 0 -or $h -le 0) { throw "Не удалось получить размеры экрана/окна" }
    $bmp = New-Object System.Drawing.Bitmap($w, $h)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen($x, $y, 0, 0, (New-Object System.Drawing.Size($w, $h)))
    $g.Dispose()
    $bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    [pscustomobject]@{ ok = $true; out = $Out; x = $x; y = $y; width = $w; height = $h } | ConvertTo-Json -Compress
  }

  "click" {
    if ($X -lt 0 -or $Y -lt 0) { throw "Нужны -X и -Y" }
    [void][CuWin32]::SetCursorPos($X, $Y)
    Start-Sleep -Milliseconds 80
    switch ($Button) {
      "left"   { [CuWin32]::mouse_event([CuWin32]::LEFTDOWN, 0, 0, 0, [UIntPtr]::Zero); [CuWin32]::mouse_event([CuWin32]::LEFTUP, 0, 0, 0, [UIntPtr]::Zero) }
      "right"  { [CuWin32]::mouse_event([CuWin32]::RIGHTDOWN, 0, 0, 0, [UIntPtr]::Zero); [CuWin32]::mouse_event([CuWin32]::RIGHTUP, 0, 0, 0, [UIntPtr]::Zero) }
      "middle" { [CuWin32]::mouse_event([CuWin32]::MIDDLEDOWN, 0, 0, 0, [UIntPtr]::Zero); [CuWin32]::mouse_event([CuWin32]::MIDDLEUP, 0, 0, 0, [UIntPtr]::Zero) }
    }
    [pscustomobject]@{ ok = $true; action = "click"; x = $X; y = $Y; button = $Button } | ConvertTo-Json -Compress
  }

  "type" {
    [System.Windows.Forms.SendKeys]::SendWait($Text)
    [pscustomobject]@{ ok = $true; action = "type"; length = $Text.Length } | ConvertTo-Json -Compress
  }

  "key" {
    [System.Windows.Forms.SendKeys]::SendWait($Keys)
    [pscustomobject]@{ ok = $true; action = "key"; keys = $Keys } | ConvertTo-Json -Compress
  }

  "clickname" {
    Add-Type -AssemblyName UIAutomationClient
    Add-Type -AssemblyName UIAutomationTypes
    if (-not $WindowTitle) { throw "Укажите -WindowTitle" }
    if (-not $Text) { throw "Укажите -Text с именем элемента" }
    $p = Get-Window $WindowTitle
    $root = [System.Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
    $cond = [System.Windows.Automation.Condition]::TrueCondition
    $all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)
    $el = $null
    for ($i = 0; $i -lt $all.Count; $i++) {
      if ($all.Item($i).Current.Name -eq $Text) { $el = $all.Item($i); break }
    }
    if (-not $el) { throw "Element not found: $Text" }
    $r = $el.Current.BoundingRectangle
    $cx = [int]($r.X + $r.Width / 2); $cy = [int]($r.Y + $r.Height / 2)
    [void][CuWin32]::SetCursorPos($cx, $cy)
    Start-Sleep -Milliseconds 80
    [CuWin32]::mouse_event([CuWin32]::LEFTDOWN, 0, 0, 0, [UIntPtr]::Zero)
    [CuWin32]::mouse_event([CuWin32]::LEFTUP, 0, 0, 0, [UIntPtr]::Zero)
    [pscustomobject]@{ ok = $true; name = $Text; x = $cx; y = $cy } | ConvertTo-Json -Compress
  }

  "open" {
    if (-not $Text) { throw "Укажите -Text с URL" }
    if (-not $WindowTitle) { $WindowTitle = "Chrome" }
    $p = Get-Window $WindowTitle
    [void][CuWin32]::ShowWindow($p.MainWindowHandle, 9)
    [void][CuWin32]::SetForegroundWindow($p.MainWindowHandle)
    Start-Sleep -Milliseconds 400
    [System.Windows.Forms.SendKeys]::SendWait("^t")
    Start-Sleep -Milliseconds 200
    [System.Windows.Forms.SendKeys]::SendWait($Text)
    [System.Windows.Forms.SendKeys]::SendWait("{ENTER}")
    [pscustomobject]@{ ok = $true; action = "open"; url = $Text } | ConvertTo-Json -Compress
  }

  "uia" {
    Add-Type -AssemblyName UIAutomationClient
    Add-Type -AssemblyName UIAutomationTypes
    if (-not $WindowTitle) { throw "Укажите -WindowTitle" }
    $p = Get-Window $WindowTitle
    $root = [System.Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
    if (-not $root) { throw "UIA не смог привязаться к окну" }
    $cond = [System.Windows.Automation.Condition]::TrueCondition
    $all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)
    $items = for ($i = 0; $i -lt [Math]::Min($all.Count, 150); $i++) {
      $e = $all.Item($i)
      $r = $e.Current.BoundingRectangle
      function Safe-Int($v) {
        try {
          if ([double]::IsInfinity($v) -or [double]::IsNaN($v)) { return -1 }
          return [int]$v
        } catch { return -1 }
      }
      [pscustomobject]@{
        name = $e.Current.Name
        type = $e.Current.ControlType.ProgrammaticName
        x = (Safe-Int $r.X); y = (Safe-Int $r.Y)
        w = (Safe-Int $r.Width); h = (Safe-Int $r.Height)
      }
    }
    $items | ConvertTo-Json -Compress -Depth 3
  }
}
