@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Starting LOL ARAM Archmage Helper on http://localhost:8765 ...
start "" "http://localhost:8765"
python -m http.server 8765
pause
