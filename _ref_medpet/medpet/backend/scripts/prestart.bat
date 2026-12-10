@echo off
setlocal enabledelayedexpansion

rem Let the DB start
python -m app.backend_pre_start
if not errorlevel 0 exit /b 1

rem Create initial data in DB
python -m app.initial_data
if not errorlevel 0 exit /b 1
