@echo off
rem Encrypt a password with the production jar (replaces the old genPassword.bat + loose classes in java\).
rem Usage:  ops\tools\gen-password.cmd gov-user    <password>   -> password hash for a DataGov login
rem         ops\tools\gen-password.cmd param-jdbc  <text>       -> encrypted user/password for java\ParamJdbc.properties
if "%~2"=="" (
  echo Usage: %~nx0 ^<gov-user^|param-jdbc^> ^<text^>
  exit /b 1
)
"C:\tools\jdk-25.0.5+8\bin\java.exe" -cp "%~dp0..\..\java\datagov-2.0.0-jar-with-dependencies.jar" vnpt.coe.bigdata.job.GenAppPassword %1 %2
