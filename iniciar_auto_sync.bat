@echo off
chcp 65001 > nul
title Neoxy.ai - Obsidian Auto-Sync (Segundo Plano)
echo ===================================================
echo 🔄 Neoxy.ai — Sincronizador Automatico em Segundo Plano
echo ===================================================
echo Este processo mantem seu cofre isolado .\obsidian atualizado via Git.
echo Abra no Obsidian a pasta: %CD%\obsidian
echo.
echo 💡 Pode minimizar esta janela. Para parar, basta fecha-la.
echo ===================================================
echo.

:loop
git pull origin main --quiet > nul 2>&1
timeout /t 20 /nobreak > nul
goto loop
