@echo off
cd /d "%~dp0backend"
call npm install || goto :fail
if not exist "database\tripsyc.db" (call npm run db:setup || goto :fail)
start "" http://localhost:5000/login.html
call npm start
pause
exit /b
:fail
echo Setup failed - see the message above.
pause
