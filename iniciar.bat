@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Instala Node.js desde https://nodejs.org & pause & exit /b)
where ffmpeg >nul 2>nul || (echo Instala ffmpeg: winget install Gyan.FFmpeg & pause & exit /b)
if not exist node_modules call npm install
node index.js
pause
