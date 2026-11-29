# 在 Windows 上启动本地 Supabase
# 仓库自带的 supabase/config.toml 已配置为 API 50060 / DB 50061，无需额外覆盖。
# 用法：powershell -ExecutionPolicy Bypass -File scripts/start-supabase-local.ps1

$root = Split-Path -Parent $PSScriptRoot

Push-Location $root
try {
  npx supabase start
} finally {
  Pop-Location
}
