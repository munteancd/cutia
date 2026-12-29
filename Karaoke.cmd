@echo off
rem Pregateste o piesa pentru Karaoke: Karaoke.cmd "link sau fisier"
"%~dp0karaoke\.venv\Scripts\python.exe" "%~dp0karaoke\karaoke.py" %*
