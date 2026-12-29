@echo off
chcp 65001 >nul
title Recherche de maison
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js est introuvable. Installez-le depuis https://nodejs.org puis relancez. & pause & exit /b 1)
if not exist node_modules call npm install --no-fund --no-audit
node server.mjs --ouvrir
pause
