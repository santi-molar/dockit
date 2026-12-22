' Dockit - inicia la app sin ventanas (adb reverse + npm start). Lo usa la tarea programada "Dockit".
' Corre desde la raiz del repo (este archivo esta en scripts\), donde sea que este.
Dim sh, fso
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
sh.CurrentDirectory = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
' adb: el del PATH o, si no esta, el del SDK de Android (como tablet\*.ps1).
Dim adb, sdk
adb = "adb"
sdk = sh.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\Android\Sdk\platform-tools\adb.exe"
If sh.Run("cmd.exe /c where adb >nul 2>&1", 0, True) <> 0 And fso.FileExists(sdk) Then adb = """" & sdk & """"
sh.Run "cmd.exe /s /c """ & adb & " reverse tcp:3000 tcp:3000 & npm start""", 0, False
