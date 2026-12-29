; Instalador de Dockit (Inno Setup 6). Lo arma armar.ps1, que pasa los nombres, la versión y las carpetas.
; Instala para el usuario, sin administrador. Con /ACTUALIZAR=1 (lo abre Dockit, ver app\Dockit.cs) reemplaza la
; versión sin preguntar y vuelve a abrir la app: con la ventana si /ABIERTA=1 y, si no, en la bandeja.

[Setup]
AppId={#Id}
AppName={#Titulo}
AppVersion={#Version}
AppVerName={#Titulo} {#Version}
AppPublisher={#Nombre}
AppPublisherURL=https://github.com/{#Repositorio}
AppSupportURL=https://github.com/{#Repositorio}
VersionInfoVersion={#Version}
DefaultDirName={localappdata}\Programs\{#Titulo}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.18362
CloseApplications=no
WizardStyle=modern dark hidebevels
WizardBackColor=#0f0f11
ShowLanguageDialog=auto
DirExistsWarning=no
SetupIconFile={#Icono}
UninstallDisplayIcon={app}\{#Nombre}.exe
Compression={#Compresion}
SolidCompression=yes
OutputDir={#Salida}
OutputBaseFilename={#Nombre}-Setup-{#Version}

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"

[CustomMessages]
es.Inicio=Iniciar {#Nombre} con Windows
en.Inicio=Start {#Nombre} with Windows
es.Temperaturas=Mostrar las temperaturas de la CPU y la GPU (instala un controlador y pide permiso de administrador)
en.Temperaturas=Show CPU and GPU temperatures (installs a driver and asks for administrator permission)
es.Escritorio=Crear un acceso directo en el escritorio
en.Escritorio=Create a desktop shortcut
es.Web=Instalando WebView2, de Microsoft…
en.Web=Installing WebView2, from Microsoft…
es.PonerTemperaturas=Instalando el servicio de temperaturas…
en.PonerTemperaturas=Installing the temperature service…
es.Abrir=Abrir {#Nombre}
en.Abrir=Open {#Nombre}
es.SinTemperaturas=El servicio de temperaturas no se instaló. El resto de {#Nombre} funciona igual, y lo podés instalar después desde Conexiones.
en.SinTemperaturas=The temperature service wasn’t installed. The rest of {#Nombre} works normally, and you can install it later from Connections.
es.Abierta=No se pudo cerrar {#Nombre}. Cerralo desde la bandeja, al lado del reloj, y probá de nuevo.
en.Abierta=Couldn’t close {#Nombre}. Quit it from the tray, next to the clock, and try again.
es.Carpeta=La carpeta %1 ya tiene otros archivos. Elegí una vacía.
en.Carpeta=The folder %1 already contains other files. Choose an empty one.
es.EnUso=Otro programa está usando archivos de {#Nombre} (puede ser el antivirus). No se cambió nada: probá de nuevo en un rato.
en.EnUso=Another program is using {#Nombre} files (it may be your antivirus). Nothing was changed: try again in a while.
es.QuitarSensores=¿Desinstalar también el servicio de temperaturas? Windows va a pedir permiso de administrador.
en.QuitarSensores=Uninstall the temperature service too? Windows will ask for administrator permission.
es.QuitarDatos=¿Borrar también tus ajustes, accesos y cuentas conectadas?%n%nSi pensás volver a instalar {#Nombre}, elegí No.
en.QuitarDatos=Delete your settings, shortcuts and connected accounts too?%n%nIf you plan to reinstall {#Nombre}, choose No.

#include "ventana-textos.iss"

[Tasks]
Name: "inicio"; Description: "{cm:Inicio}"; Check: not Estaba
Name: "temperaturas"; Description: "{cm:Temperaturas}"; Flags: unchecked; Check: FaltanSensores and not Actualizando
Name: "escritorio"; Description: "{cm:Escritorio}"; Flags: unchecked; Check: not Estaba

; Pueden quedar de una actualización cortada (ver Apartar).
[UninstallDelete]
Type: filesandordirs; Name: "{app}\anterior"
Type: files; Name: "{app}\is-*.tmp"

; Las imágenes de la ventana (ventana.iss), primero: se sacan antes de copiar.
[Files]
Source: "logo.png"; Flags: dontcopy noencryption
Source: "iconos.png"; Flags: dontcopy noencryption
Source: "{#Carpeta}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#WebView2}"; DestDir: "{tmp}"; DestName: "webview2.exe"; Flags: deleteafterinstall; Check: FaltaWebView2

[Icons]
Name: "{autoprograms}\{#Titulo}"; Filename: "{app}\{#Nombre}.exe"
Name: "{autodesktop}\{#Titulo}"; Filename: "{app}\{#Nombre}.exe"; Tasks: escritorio

; Después se prende y se apaga en /pc (server\modules\instalacion\inicio.js), así que una actualización no lo toca.
[Registry]
Root: HKCU; Subkey: "{#ClaveInicio}"; ValueType: string; ValueName: "{#Nombre}"; ValueData: """{app}\{#Nombre}.exe"" --bandeja"; Tasks: inicio

[Run]
Filename: "{tmp}\webview2.exe"; Parameters: "/silent /install"; StatusMsg: "{cm:Web}"; Check: FaltaWebView2; Flags: waituntilterminated
Filename: "{app}\{#Nombre}.exe"; Description: "{cm:Abrir}"; Flags: postinstall nowait skipifsilent
Filename: "{app}\{#Nombre}.exe"; Parameters: "{code:Apertura}"; Flags: nowait; Check: Actualizando

[Code]
const
  WEBVIEW = 'Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';
var
  YaEstaba, Termino, Apartado: Boolean;

function Estaba: Boolean; begin Result := YaEstaba; end;
function Actualizando: Boolean; begin Result := ExpandConstant('{param:ACTUALIZAR|0}') = '1'; end;
function Apertura(Nada: String): String; begin if ExpandConstant('{param:ABIERTA|0}') = '1' then Result := '' else Result := '--bandeja'; end;

function FaltaWebView2: Boolean;
var V: String;
begin
  V := '';
  if not RegQueryStringValue(HKLM32, 'Software\' + WEBVIEW, 'pv', V) then RegQueryStringValue(HKCU, 'Software\' + WEBVIEW, 'pv', V);
  Result := (V = '') or (V = '0.0.0.0');
end;

function DesinstaladorSensores(var Exe: String): Boolean;
begin
  Result := RegQueryStringValue(HKLM64, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{#StringChange(IdSensores, "{{", "{")}_is1', 'UninstallString', Exe);
  Exe := RemoveQuotes(Exe);
end;
function FaltanSensores: Boolean;
var E: String;
begin
  Result := not DesinstaladorSensores(E);
end;

function InitializeSetup: Boolean;
begin
  YaEstaba := RegKeyExists(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{#StringChange(Id, "{{", "{")}_is1');
  Result := True;
end;

{ ¿Hay un Dockit en la carpeta elegida? }
function EsDeDockit(Carpeta: String): Boolean;
begin
  Result := FileExists(Carpeta + '\unins000.exe') and (FileExists(Carpeta + '\{#Nombre}.exe') or DirExists(Carpeta + '\anterior'));
end;
function Vacia(Carpeta: String): Boolean;
var F: TFindRec;
begin
  Result := True;
  if not FindFirst(Carpeta + '\*', F) then exit;
  try
    repeat if (F.Name <> '.') and (F.Name <> '..') then Result := False; until not Result or not FindNext(F);
  finally FindClose(F); end;
end;

{ Una actualización cambia el programa entero o nada. Antes de copiar, lo que hay se aparta en "anterior" (Partes: cada
  archivo y carpeta del programa); si no termina, vuelve, y si termina, se borra. Así tampoco quedan archivos que la
  versión nueva ya no tiene. Devuelve False si algo está tomado por otro programa: ahí no se tocó nada. }
{ Renombrar una carpeta falla si alguien tiene abierto un archivo de adentro, aunque sea un instante (el antivirus, un
  proceso que está terminando): se insiste hasta 10 s en total. }
function Renombrar(De, A: String; var Quedan: Integer): Boolean;
begin
  Result := RenameFile(De, A);
  while not Result and (Quedan > 0) do begin
    Sleep(250);
    Quedan := Quedan - 1;
    Result := RenameFile(De, A);
  end;
  if not Result then Log('Tomado por otro programa: ' + De);
end;
function Mover(De, A: String): Boolean;
var L: TStringList; I, Quedan: Integer;
begin
  Result := True;
  Quedan := 40;
  L := TStringList.Create;
  try
    L.Delimiter := '|'; L.StrictDelimiter := True; L.DelimitedText := '{#Partes}';
    for I := 0 to L.Count - 1 do
      if FileExists(De + L[I]) or DirExists(De + L[I]) then begin
        if A <> '' then begin if not Renombrar(De + L[I], A + L[I], Quedan) then Result := False; end
        else DelTree(De + L[I], True, True, True);
      end;
  finally L.Free; end;
end;
procedure Devolver;
var C: String;
begin
  C := ExpandConstant('{app}\');
  Apartado := False;
  Mover(C + 'anterior\', C);
  RemoveDir(C + 'anterior');
end;
function Apartar: Boolean;
var C: String;
begin
  C := ExpandConstant('{app}\');
  DelTree(C + 'anterior', True, True, True);
  Result := ForceDirectories(C + 'anterior');
  Apartado := True;
  if Result then Result := Mover(C, C + 'anterior\');
  if not Result then Devolver;
end;

{ Dockit se cierra solo con --salir, y con él su servidor y su adb. 1: sigue abierto. Otra falla (falta .NET, un .exe
  roto) quiere decir que no hay ninguno andando: se sigue, para poder reparar o desinstalar. }
function Cerrar(Carpeta: String): Boolean;
var R: Integer;
begin
  Result := True;
  if not FileExists(Carpeta + '\{#Nombre}.exe') then exit;
  Result := not (Exec(Carpeta + '\{#Nombre}.exe', '--salir', '', SW_HIDE, ewWaitUntilTerminated, R) and (R = 1));
  Sleep(700);
end;
#include "ventana.iss"

function PrepareToInstall(var NeedsRestart: Boolean): String;
var C: String;
begin
  C := ExpandConstant('{app}');
  Result := '';
  if not EsDeDockit(C) and not Vacia(C) then Result := FmtMessage(ExpandConstant('{cm:Carpeta}'), [C])
  else if not Cerrar(C) then Result := ExpandConstant('{cm:Abierta}');
  Motivo := Result;
end;

procedure CurStepChanged(Paso: TSetupStep);
var R: Integer;
begin
  if Paso = ssDone then Termino := True;
  if (Paso = ssInstall) and EsDeDockit(ExpandConstant('{app}')) and not Apartar then begin
    Log('Hay archivos tomados por otro programa: no se cambió nada.');
    SuppressibleMsgBox(ExpandConstant('{cm:EnUso}'), mbError, MB_OK, IDOK);
    Abort;
  end;
  if (Paso = ssPostInstall) and Apartado then begin
    Apartado := False;
    DelTree(ExpandConstant('{app}\anterior'), True, True, True);
  end;
  if (Paso = ssPostInstall) and WizardIsTaskSelected('temperaturas') then begin
    WizardForm.StatusLabel.Caption := ExpandConstant('{cm:PonerTemperaturas}');
    if not ShellExec('runas', ExpandConstant('{app}\sensores\{#Nombre}-Sensores-Setup.exe'), '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART', '', SW_SHOW, ewWaitUntilTerminated, R) or (R <> 0) then
      SuppressibleMsgBox(ExpandConstant('{cm:SinTemperaturas}'), mbInformation, MB_OK, IDOK);
  end;
end;

{ Si no pudo terminar, vuelve la versión que estaba, y si era una actualización se la abre. }
procedure DeinitializeSetup;
var R: Integer;
begin
  SoltarVentana;
  if Apartado then begin
    Mover(ExpandConstant('{app}\'), '');   { lo que se haya llegado a copiar }
    Devolver;
  end;
  if Termino or not Actualizando then exit;
  try
    Exec(ExpandConstant('{app}\{#Nombre}.exe'), Apertura(''), '', SW_SHOW, ewNoWait, R);
  except
  end;
end;

function InitializeUninstall: Boolean;
begin
  Result := Cerrar(ExpandConstant('{app}'));
  if not Result then SuppressibleMsgBox(ExpandConstant('{cm:Abierta}'), mbError, MB_OK, IDOK);
end;

{ Solo lo que crea Dockit, por si otro programa usa una carpeta con el mismo nombre. }
procedure BorrarDatos(C: String);
begin
  DelTree(C + 'apps', True, True, True);
  DelTree(C + 'bin', True, True, True);
  DelTree(C + 'actualizacion', True, True, True);
  DelTree(C + 'actualizacion*', False, True, False);
  DelTree(C + 'config.json*', False, True, False);
  DelTree(C + 'settings.json*', False, True, False);
  DelTree(C + 'tokens.json*', False, True, False);
  DelTree(C + 'mfy*.json*', False, True, False);
  DelTree(C + 'wifi*.json*', False, True, False);
  DelTree(C + 'notas', True, True, True);
  DelTree(C + 'notas.json*', False, True, False);
  DelTree(C + 'claude-*.json*', False, True, False);
  DelTree(C + 'pantallas.json*', False, True, False);
  DelTree(C + 'dockit.log*', False, True, False);
  DelTree(C + 'aviso-*', False, True, False);
  RemoveDir(C);
end;

procedure CurUninstallStepChanged(Paso: TUninstallStep);
var E, V: String; R: Integer;
begin
  if Paso = usUninstall then begin
    { Saca de Claude Code lo que haya agregado Dockit (server/modules/claude/sacar.js). Si falla, Claude sigue como siempre. }
    Exec(ExpandConstant('{app}\node\node.exe'), '"' + ExpandConstant('{app}\server\modules\claude\sacar.js') + '"', ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, R);
    if RegQueryStringValue(HKCU, '{#ClaveInicio}', '{#Nombre}', V) and (Pos(Lowercase(ExpandConstant('{app}\')), Lowercase(V)) > 0) then RegDeleteValue(HKCU, '{#ClaveInicio}', '{#Nombre}');
    if DesinstaladorSensores(E) and (SuppressibleMsgBox(ExpandConstant('{cm:QuitarSensores}'), mbConfirmation, MB_YESNO, IDNO) = IDYES) then
      ShellExec('runas', E, '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART', '', SW_SHOW, ewWaitUntilTerminated, R);
  end;
  if Paso = usPostUninstall then begin
    { La caché de WebView2 se rehace sola: se borra siempre. Los datos, solo si lo piden. }
    DelTree(ExpandConstant('{localappdata}\{#Datos}\WebView2'), True, True, True);
    RemoveDir(ExpandConstant('{localappdata}\{#Datos}'));
    if DirExists(ExpandConstant('{userappdata}\{#Datos}')) and (SuppressibleMsgBox(ExpandConstant('{cm:QuitarDatos}'), mbConfirmation, MB_YESNO or MB_DEFBUTTON2, IDNO) = IDYES) then
      BorrarDatos(ExpandConstant('{userappdata}\{#Datos}\'));
  end;
end;
