' Dockit - lanza un script de PowerShell sin abrir ninguna consola.
' Uso: wscript.exe ejecutar-oculto.vbs "C:\ruta\al\script.ps1"
Dim sh, ps, arg
If WScript.Arguments.Count = 0 Then WScript.Quit 0
arg = WScript.Arguments(0)
ps = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & arg & """"
Set sh = CreateObject("WScript.Shell")
sh.Run ps, 0, False
