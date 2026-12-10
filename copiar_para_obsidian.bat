@echo off
chcp 65001 > nul
echo ===================================================
echo 🚀 Sincronizando Cofre do Obsidian (Neoxy.ai)...
echo ===================================================

:: 1. Baixa atualizacoes do GitHub
echo [1/2] Baixando novidades do GitHub...
git pull origin main

:: 2. O cofre dedicado agora vive isolado em .\obsidian
echo [2/2] Cofre oficial pronto em: "%CD%\obsidian"
echo 💡 Abra a pasta "%CD%\obsidian" diretamente no Obsidian (nao misturada ao codigo).
echo.
echo ===================================================
echo ✅ Sincronizacao concluida com sucesso!
echo ===================================================
pause
