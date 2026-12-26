; Servicio de temperaturas de Dockit: LibreHardwareMonitorLib, el driver PawnIO y la tarea programada que los lee.
; Va dentro del instalador principal y se abre aparte, porque es lo único que pide administrador. Lo arma armar.ps1.
#define Titulo Nombre + " Sensores"

[Setup]
AppId={#IdSensores}
AppName={#Titulo}
AppVersion={#Version}
AppVerName={#Titulo}
AppPublisher={#Nombre}
DefaultDirName={commonpf}\{#Titulo}
UsePreviousAppDir=no
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.18362
CloseApplications=no
WizardStyle=modern dark hidebevels
WizardBackColor=#0f0f11
ShowLanguageDialog=auto
SetupIconFile={#Icono}
Compression=lzma2/max
SolidCompression=yes
OutputDir={#Salida}
OutputBaseFilename={#Nombre}-Sensores-Setup

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"

[CustomMessages]
es.Driver=Instalando el controlador de sensores (PawnIO)…
en.Driver=Installing the sensor driver (PawnIO)…
es.Servicio=Iniciando el servicio de temperaturas…
en.Servicio=Starting the temperature service…

[Files]
Source: "{#Carpeta}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs; BeforeInstall: Detener
Source: "{#PawnIO}"; DestDir: "{tmp}"; DestName: "PawnIO_setup.exe"; Flags: deleteafterinstall; Check: FaltaPawnIO

[UninstallRun]
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\registrar.ps1"" -Nombre ""{#Titulo}"" -Quitar"; Flags: runhidden waituntilterminated; RunOnceId: "tarea"

[Code]
var Detenido, Fallo: Boolean;

{ PawnIO lo pueden usar otros programas: si ya está, no se toca, y al desinstalar Dockit se queda. }
function FaltaPawnIO: Boolean;
begin
  Result := not RegKeyExists(HKLM, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\PawnIO');
end;

function Registrar(Opcion: String): Boolean;
var R: Integer;
begin
  Result := Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'), '-NoProfile -ExecutionPolicy Bypass -File "' + ExpandConstant('{app}\registrar.ps1') + '" -Nombre "{#Titulo}"' + Opcion, '', SW_HIDE, ewWaitUntilTerminated, R) and (R = 0);
end;

{ Al reinstalar, el servicio tiene las bibliotecas abiertas. }
procedure Detener;
begin
  if Detenido then exit;
  Detenido := True;
  if FileExists(ExpandConstant('{app}\registrar.ps1')) then Registrar(' -Quitar');
end;

{ Si el controlador o el servicio fallan, se borra version.txt: sin él, Dockit sigue ofreciendo instalarlo. }
procedure CurStepChanged(Paso: TSetupStep);
var R: Integer;
begin
  if Paso <> ssPostInstall then exit;
  if FaltaPawnIO then begin
    WizardForm.StatusLabel.Caption := ExpandConstant('{cm:Driver}');
    Exec(ExpandConstant('{tmp}\PawnIO_setup.exe'), '-install -silent', '', SW_SHOW, ewWaitUntilTerminated, R);
    Fallo := FaltaPawnIO;
  end;
  WizardForm.StatusLabel.Caption := ExpandConstant('{cm:Servicio}');
  if not Registrar('') then Fallo := True;
  if Fallo then DeleteFile(ExpandConstant('{app}\version.txt'));
end;
function GetCustomSetupExitCode: Integer;
begin
  if Fallo then Result := 20 else Result := 0;
end;
