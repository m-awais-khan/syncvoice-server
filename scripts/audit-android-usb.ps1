$ErrorActionPreference = 'Continue'
# Read-only: show relevant device/driver status without changing Windows drivers.
Get-PnpDevice -PresentOnly | Where-Object {
  $_.FriendlyName -match 'Android|ADB|MTP|Samsung|Pixel|Xiaomi|Redmi|OnePlus|POCO|Realme|OPPO|Vivo|Portable Device'
} | Select-Object Status,Class,FriendlyName,Problem
