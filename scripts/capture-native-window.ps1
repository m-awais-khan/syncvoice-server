param([Parameter(Mandatory=$true)][int]$ProcessId, [Parameter(Mandatory=$true)][string]$OutputPath)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
public class SyncVoiceCapture {
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left,Top,Right,Bottom; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hwnd, IntPtr hdc, uint flags);
  public delegate bool EnumCallback(IntPtr hwnd, IntPtr param);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumCallback callback, IntPtr param);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hwnd);
  public static IntPtr OwnedWindow(uint pid) {
    IntPtr best=IntPtr.Zero; long area=0;
    EnumWindows((hwnd, p) => {uint owner; Rect r;GetWindowThreadProcessId(hwnd,out owner);
      if(owner==pid && IsWindowVisible(hwnd) && GetWindowRect(hwnd,out r)) {
        long candidate=(long)(r.Right-r.Left)*(r.Bottom-r.Top);
        if(candidate>area){area=candidate;best=hwnd;}
      }return true;},IntPtr.Zero);
    return best;
  }
}
'@
$process = Get-Process -Id $ProcessId
$handle = [SyncVoiceCapture]::OwnedWindow([uint32]$ProcessId)
if ($handle -eq [IntPtr]::Zero) { throw 'Owned native test window was not found' }
$rect = New-Object SyncVoiceCapture+Rect
if (-not [SyncVoiceCapture]::GetWindowRect($handle,[ref]$rect)) { throw 'Cannot read owned window bounds' }
if (($rect.Right-$rect.Left) -lt 640 -or ($rect.Bottom-$rect.Top) -lt 400) { throw 'Owned test window is minimized or too small for visual verification' }
$bitmap = New-Object System.Drawing.Bitmap ($rect.Right-$rect.Left),($rect.Bottom-$rect.Top)
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$dc = $graphics.GetHdc()
try { if (-not [SyncVoiceCapture]::PrintWindow($handle,$dc,2)) { throw 'Native window capture failed' } }
finally { $graphics.ReleaseHdc($dc); $graphics.Dispose() }
try { $bitmap.Save($OutputPath,[System.Drawing.Imaging.ImageFormat]::Png) } finally { $bitmap.Dispose() }
