@echo off
title Lancement PARTAGE - Phyrexian Duplicator Web App
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-partage.ps1"
echo.
pause
