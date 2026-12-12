@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion
cd /d "%~dp0"

set "REPO_OWNER=dxgrey"
set "REPO_NAME=lol-aram-archmage-helper"
set "BRANCH=main"
set "ZIP_URL=https://github.com/%REPO_OWNER%/%REPO_NAME%/archive/refs/heads/%BRANCH%.zip"

echo ========================================================
echo   LOL ARAM 大法師技能互刷計算器 - 一鍵自動更新工具
echo   GitHub: https://github.com/%REPO_OWNER%/%REPO_NAME%
echo ========================================================
echo.

REM 若此資料夾為 Git 儲存庫且電腦有裝 git，優先用 git pull 更新
if exist ".git" (
    where git >nul 2>nul
    if !errorlevel! equ 0 (
        echo [偵測到 Git] 正在從 GitHub 拉取最新版本...
        git pull origin %BRANCH%
        if !errorlevel! equ 0 (
            echo.
            echo [成功] 已透過 Git 更新至最新版本！
            pause
            exit /b 0
        ) else (
            echo [提示] git pull 失敗，將改用 ZIP 下載方式更新...
            echo.
        )
    )
)

echo [下載更新] 正在從 GitHub 下載最新版本壓縮檔...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference = 'Stop';" ^
  "$tmpDir = Join-Path $PWD '_update_tmp';" ^
  "if (Test-Path $tmpDir) { Remove-Item -Recurse -Force $tmpDir };" ^
  "New-Item -ItemType Directory -Path $tmpDir | Out-Null;" ^
  "$zipPath = Join-Path $tmpDir 'latest.zip';" ^
  "Invoke-WebRequest -Uri '%ZIP_URL%' -OutFile $zipPath -UseBasicParsing;" ^
  "Write-Host '[解壓縮] 正在解壓並更新本機檔案...';" ^
  "Expand-Archive -Path $zipPath -DestinationPath $tmpDir -Force;" ^
  "$extracted = Join-Path $tmpDir '%REPO_NAME%-%BRANCH%';" ^
  "Get-ChildItem -Path $extracted -Force | ForEach-Object {" ^
  "  if ($_.Name -ne '.git') { Copy-Item -Path $_.FullName -Destination $PWD -Recurse -Force }" ^
  "};" ^
  "Remove-Item -Recurse -Force $tmpDir;" ^
  "Write-Host '[成功] 已更新至 GitHub 最新版本！請重新整理瀏覽器 (Ctrl+F5)。'"

if %errorlevel% neq 0 (
    echo.
    echo [失敗] 更新過程發生錯誤，請確認網路連線或至以下網址手動下載：
    echo https://github.com/%REPO_OWNER%/%REPO_NAME%
)

echo.
pause
