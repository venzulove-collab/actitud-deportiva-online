@echo off
cd /d "%~dp0"
node -e "process.exit(Number(process.versions.node.split('.')[0])>=22?0:1)"
if errorlevel 1 (
 echo Instala Node.js 22 o posterior desde https://nodejs.org/
 pause
 exit /b 1
)
echo Deja esta ventana abierta para usar el estudio. Pulsa Ctrl+C para salir.
node server.cjs --open
pause
