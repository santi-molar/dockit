{ La ventana del instalador, dibujada como /pc: los pasos a la izquierda y una tarjeta con las opciones. Tapa la ventana
  de Inno Setup, que sigue trabajando abajo: sus páginas se pasan solas al tocar Instalar (Avanzar). Con alto contraste o
  en silencio no se arma, y queda la de Inno Setup. Los colores son los de web/styles/tokens.css. }
type
  TInicioGdi = record Version, Aviso, SinHilo, SinCodecs: Integer; end;
const
  FONDO = $0f0f11; TARJETA = $1b1b1f; FILA = $26252b; FILA_ENCIMA = $302f36; GRIS_ENCIMA = $34333c; ELEGIDA = $24382f; PISTA = $34333c; BORDE = $8f8d9a;
  TEXTO = $f4f3f7; TEXTO3 = $a9a7b4; PRIMARIO = $34d399; SOBRE = $06281c; PRINCIPAL = $0f4a37; PRINCIPAL_ENCIMA = $155c45; SOBRE_PRINCIPAL = $a9f2d3;
  ANCHO = 820; ALTO = 520; COLUMNA = 244; MARGEN = 276; ANCHO_FILA = 500;
  { Los botones: las cuatro filas, el principal y el otro. Los íconos de cada fila empiezan en 3 (scripts/marca.js). }
  B_INICIO = 0; B_ESCRITORIO = 1; B_TEMP = 2; B_CARPETA = 3; B_PRINCIPAL = 4; B_OTRO = 5;
  P_OPCIONES = 1; P_INSTALANDO = 2; P_LISTO = 3; P_ERROR = 4;
var
  Lienzo: TPanel;
  Dibujo, Barra: TBitmapButton;   { sin foco ni clics. Un TBitmapImage no tiene ventana propia y parpadea }
  Botones: array [0..5] of TBitmapButton;
  Prendida: array [0..2] of Boolean;
  Arriba, Abajo: array [0..3] of Boolean;
  Titulo, Detalle, Cuanto, Estado: TNewStaticText;
  Paso, Encima, Enfocado, Largo: Integer;
  Reloj, Gdi, Logo, Iconos: Cardinal;
  Avanzando, ConTeclado, Abierta: Boolean;
  Carpeta, Motivo: String;   { Motivo: por qué no se pudo (PrepareToInstall) }

function GdiplusStartup(var Token: Cardinal; var E: TInicioGdi; Salida: Integer): Integer; external 'GdiplusStartup@gdiplus.dll stdcall setuponly';
procedure GdiplusShutdown(Token: Cardinal); external 'GdiplusShutdown@gdiplus.dll stdcall setuponly';
function GdipCreateFromHDC(DC: Integer; var G: Cardinal): Integer; external 'GdipCreateFromHDC@gdiplus.dll stdcall setuponly';
function GdipDeleteGraphics(G: Cardinal): Integer; external 'GdipDeleteGraphics@gdiplus.dll stdcall setuponly';
function GdipSetSmoothingMode(G: Cardinal; M: Integer): Integer; external 'GdipSetSmoothingMode@gdiplus.dll stdcall setuponly';
function GdipSetPixelOffsetMode(G: Cardinal; M: Integer): Integer; external 'GdipSetPixelOffsetMode@gdiplus.dll stdcall setuponly';
function GdipSetInterpolationMode(G: Cardinal; M: Integer): Integer; external 'GdipSetInterpolationMode@gdiplus.dll stdcall setuponly';
function GdipCreatePath(M: Integer; var P: Cardinal): Integer; external 'GdipCreatePath@gdiplus.dll stdcall setuponly';
function GdipDeletePath(P: Cardinal): Integer; external 'GdipDeletePath@gdiplus.dll stdcall setuponly';
function GdipAddPathArcI(P: Cardinal; X, Y, W, H: Integer; Desde, Cuanto: Single): Integer; external 'GdipAddPathArcI@gdiplus.dll stdcall setuponly';
function GdipClosePathFigure(P: Cardinal): Integer; external 'GdipClosePathFigure@gdiplus.dll stdcall setuponly';
function GdipCreateSolidFill(Color: Cardinal; var B: Cardinal): Integer; external 'GdipCreateSolidFill@gdiplus.dll stdcall setuponly';
function GdipDeleteBrush(B: Cardinal): Integer; external 'GdipDeleteBrush@gdiplus.dll stdcall setuponly';
function GdipFillPath(G, B, P: Cardinal): Integer; external 'GdipFillPath@gdiplus.dll stdcall setuponly';
function GdipCreateBitmapFromFile(F: String; var I: Cardinal): Integer; external 'GdipCreateBitmapFromFile@gdiplus.dll stdcall setuponly';
function GdipDisposeImage(I: Cardinal): Integer; external 'GdipDisposeImage@gdiplus.dll stdcall setuponly';
function GdipDrawImageRectRectI(G, I: Cardinal; X, Y, W, H, DX, DY, DW, DH, Unidad, Atributos, Aviso, Dato: Integer): Integer; external 'GdipDrawImageRectRectI@gdiplus.dll stdcall setuponly';
function DrawText(DC: Integer; T: String; N: Integer; var R: TRect; Como: Cardinal): Integer; external 'DrawTextW@user32.dll stdcall setuponly';
function SetBkMode(DC, M: Integer): Integer; external 'SetBkMode@gdi32.dll stdcall setuponly';
function SetTimer(H, Id, Ms, F: Longword): Longword; external 'SetTimer@user32.dll stdcall setuponly';
function KillTimer(H, Id: Longword): Boolean; external 'KillTimer@user32.dll stdcall setuponly';
function GetCursorPos(var P: TPoint): Boolean; external 'GetCursorPos@user32.dll stdcall setuponly';
function WindowFromPoint(X, Y: Integer): Integer; external 'WindowFromPoint@user32.dll stdcall setuponly';
function GetAsyncKeyState(T: Integer): SmallInt; external 'GetAsyncKeyState@user32.dll stdcall setuponly';
function GetWindowLong(H, Cual: Integer): Integer; external 'GetWindowLongW@user32.dll stdcall setuponly';
function SetWindowLong(H, Cual, V: Integer): Integer; external 'SetWindowLongW@user32.dll stdcall setuponly';
function DwmSetWindowAttribute(H, Cual: Integer; var V: Integer; N: Integer): Integer; external 'DwmSetWindowAttribute@dwmapi.dll stdcall delayload setuponly';

{ ---------- Dibujo ---------- }
function Px(N: Integer): Integer; begin Result := Round(N * WizardForm.Font.PixelsPerInch / 96); end;
{ De RRGGBB, como en la web, al orden de Windows. }
function Tinta(C: Integer): TColor; begin Result := ((C and $FF) shl 16) or (C and $FF00) or ((C shr 16) and $FF); end;

function Hoja(W, H, C: Integer): TBitmap;
begin
  Result := TBitmap.Create;
  Result.Width := W; Result.Height := H;
  Result.Canvas.Brush.Color := Tinta(C); Result.Canvas.Pen.Color := Tinta(C);
  Result.Canvas.Rectangle(0, 0, W, H);
end;
function Pincel(B: TBitmap): Cardinal;
begin
  GdipCreateFromHDC(B.Canvas.Handle, Result);
  GdipSetSmoothingMode(Result, 4);
  GdipSetPixelOffsetMode(Result, 4);
  GdipSetInterpolationMode(Result, 7);
end;
{ Medidas ya en píxeles de la pantalla. Las esquinas de arriba y las de abajo pueden ser distintas. }
procedure Forma(B: TBitmap; X, Y, W, H, RArriba, RAbajo, C: Integer);
var G, P, S: Cardinal; A, D: Integer;
begin
  A := RArriba * 2; D := RAbajo * 2;
  G := Pincel(B);
  GdipCreatePath(0, P);
  GdipAddPathArcI(P, X, Y, A, A, 180, 90);
  GdipAddPathArcI(P, X + W - A, Y, A, A, 270, 90);
  GdipAddPathArcI(P, X + W - D, Y + H - D, D, D, 0, 90);
  GdipAddPathArcI(P, X, Y + H - D, D, D, 90, 90);
  GdipClosePathFigure(P);
  GdipCreateSolidFill($FF000000 or Cardinal(C), S);
  GdipFillPath(G, S, P);
  GdipDeleteBrush(S); GdipDeletePath(P); GdipDeleteGraphics(G);
end;
procedure Pastilla(B: TBitmap; X, Y, W, H, C: Integer); begin Forma(B, X, Y, W, H, H div 2, H div 2, C); end;
procedure Icono(B: TBitmap; Cual, X, Y, Lado: Integer);
var G: Cardinal;
begin
  G := Pincel(B);
  GdipDrawImageRectRectI(G, Iconos, X, Y, Lado, Lado, Cual * 200, 0, 176, 176, 2, 0, 0, 0);
  GdipDeleteGraphics(G);
end;
procedure Letra(F: TFont; Alto, C: Integer; Fuerte: Boolean);
begin
  if Fuerte then F.Name := 'Segoe UI Semibold' else F.Name := 'Segoe UI';
  F.Style := []; F.Height := -Px(Alto); F.Color := Tinta(C);
end;
{ Una línea, centrada en vertical; Como: 0 a la izquierda, 1 al medio, 2 a la derecha. }
procedure Escribir(B: TBitmap; T: String; X, Y, W, H, Alto, C: Integer; Fuerte: Boolean; Como: Integer);
var R: TRect; DC: Integer;
begin
  Letra(B.Canvas.Font, Alto, C, Fuerte);
  R.Left := X; R.Top := Y; R.Right := X + W; R.Bottom := Y + H;
  DC := B.Canvas.Handle;
  SetBkMode(DC, 1);
  DrawText(DC, T, -1, R, Como or $8824);   { DT_VCENTER, DT_SINGLELINE, DT_NOPREFIX y DT_END_ELLIPSIS }
end;

{ ---------- Partes ---------- }
function Rotulo(I: Integer): String;
begin
  case I of
    B_INICIO: Result := ExpandConstant('{cm:OInicio}');
    B_ESCRITORIO: Result := ExpandConstant('{cm:OEscritorio}');
    B_TEMP: Result := ExpandConstant('{cm:OTemp}');
    B_CARPETA: Result := ExpandConstant('{cm:OCarpeta}');
    B_PRINCIPAL: if Paso = P_LISTO then Result := ExpandConstant('{cm:Abrir}') else if Paso = P_ERROR then Result := ExpandConstant('{cm:BVolver}')
      else if Estaba then Result := ExpandConstant('{cm:BActualizar}') else Result := ExpandConstant('{cm:BInstalar}');
    B_OTRO: if Paso < P_LISTO then Result := ExpandConstant('{cm:BCancelar}') else Result := ExpandConstant('{cm:BCerrar}');
  end;
end;
function NotaFila(I: Integer): String;
begin
  case I of
    B_INICIO: Result := ExpandConstant('{cm:OInicioNota}');
    B_ESCRITORIO: Result := ExpandConstant('{cm:OEscritorioNota}');
    B_TEMP: Result := ExpandConstant('{cm:OTempNota}');
  else Result := Carpeta; end;
end;
procedure Pintar(I: Integer);
var B: TBitmap; W, H, C, L, RA, RB, A: Integer;
begin
  W := Botones[I].Width; H := Botones[I].Height;
  B := Hoja(W, H, TARJETA);
  try
    A := 0; if ConTeclado and (Enfocado = I) then A := Px(2);   { el aro del foco, solo si se usa el teclado }
    if I >= B_PRINCIPAL then begin
      C := FILA; L := TEXTO;
      if Encima = I then C := GRIS_ENCIMA;
      if I = B_PRINCIPAL then begin C := PRINCIPAL; L := SOBRE_PRINCIPAL; if Encima = I then C := PRINCIPAL_ENCIMA; end;
      if A > 0 then begin Pastilla(B, 0, 0, W, H, SOBRE_PRINCIPAL); Pastilla(B, A, A, W - 2 * A, H - 2 * A, TARJETA); A := 2 * A; end;
      Pastilla(B, A, A, W - 2 * A, H - 2 * A, C);
      Escribir(B, Rotulo(I), 0, 0, W, H, 14, L, True, 1);
      Botones[I].Caption := Rotulo(I);
    end else begin
      RA := Px(6); if Arriba[I] then RA := Px(24);
      RB := Px(6); if Abajo[I] then RB := Px(24);
      C := FILA; if Encima = I then C := FILA_ENCIMA;
      if A > 0 then Forma(B, 0, 0, W, H, RA, RB, SOBRE_PRINCIPAL);
      Forma(B, A, A, W - 2 * A, H - 2 * A, RA - A, RB - A, C);
      Icono(B, 3 + I, Px(14), (H - Px(38)) div 2, Px(38));
      Escribir(B, Rotulo(I), Px(66), Px(11), W - Px(150), Px(22), 15, TEXTO, True, 0);
      Escribir(B, NotaFila(I), Px(66), Px(32), W - Px(166), Px(20), 13, TEXTO3, False, 0);
      if I = B_CARPETA then begin
        Pastilla(B, W - Px(106), (H - Px(36)) div 2, Px(90), Px(36), $4a4955);
        Escribir(B, ExpandConstant('{cm:BCambiar}'), W - Px(106), 0, Px(90), H, 13, TEXTO, True, 1);
        Botones[I].Caption := Rotulo(I) + ': ' + Carpeta + '. ' + ExpandConstant('{cm:BCambiar}');
      end else begin
        { El interruptor de la guía: 52 × 32. }
        L := W - Px(68); A := (H - Px(32)) div 2;
        if Prendida[I] then begin
          Pastilla(B, L, A, Px(52), Px(32), PRIMARIO);
          Pastilla(B, L + Px(24), A + Px(4), Px(24), Px(24), SOBRE);
          Botones[I].Caption := Rotulo(I) + ': ' + ExpandConstant('{cm:Activado}');
        end else begin
          Pastilla(B, L, A, Px(52), Px(32), BORDE);
          Pastilla(B, L + Px(2), A + Px(2), Px(48), Px(28), C);
          Pastilla(B, L + Px(8), A + Px(8), Px(16), Px(16), BORDE);
          Botones[I].Caption := Rotulo(I) + ': ' + ExpandConstant('{cm:Apagado}');
        end;
      end;
    end;
    Botones[I].Bitmap := B;
  finally B.Free; end;
end;
procedure PintarSeccion(B: TBitmap; N: Integer; T, Nota: String);
var Y, P: Integer;
begin
  Y := Px(92 + (N - 1) * 72);
  P := Paso; if P = P_ERROR then P := P_OPCIONES;
  if P = N then Pastilla(B, Px(14), Y, Px(COLUMNA - 26), Px(66), ELEGIDA);
  Icono(B, N - 1, Px(26), Y + Px(12), Px(42));
  Escribir(B, T, Px(80), Y + Px(11), Px(COLUMNA - 104), Px(22), 15, TEXTO, True, 0);
  Escribir(B, Nota, Px(80), Y + Px(33), Px(COLUMNA - 104), Px(20), 13, TEXTO3, False, 0);
end;
procedure PintarFondo;
var B: TBitmap; G: Cardinal; HayFilas: Boolean; I: Integer;
begin
  B := Hoja(Dibujo.Width, Dibujo.Height, FONDO);
  try
    G := Pincel(B);
    GdipDrawImageRectRectI(G, Logo, Px(26), Px(26), Px(147), Px(38), 0, 0, 680, 176, 2, 0, 0, 0);
    GdipDeleteGraphics(G);
    PintarSeccion(B, 1, ExpandConstant('{cm:P1}'), ExpandConstant('{cm:P1Nota}'));
    PintarSeccion(B, 2, ExpandConstant('{cm:P2}'), ExpandConstant('{cm:P2Nota}'));
    PintarSeccion(B, 3, ExpandConstant('{cm:P3}'), ExpandConstant('{cm:P3Nota}'));
    Escribir(B, ExpandConstant('{cm:Version}'), Px(28), Px(ALTO - 46), Px(COLUMNA - 40), Px(20), 13, TEXTO3, False, 0);
    Forma(B, Px(COLUMNA), Px(4), Px(ANCHO - COLUMNA - 16), Px(ALTO - 20), Px(32), Px(32), TARJETA);
    HayFilas := False;
    for I := B_INICIO to B_CARPETA do if Botones[I].Visible then HayFilas := True;
    if (Paso = P_LISTO) then Icono(B, 2, Px(MARGEN), Px(150), Px(88))
    else if Paso = P_ERROR then Icono(B, 7, Px(MARGEN), Px(200), Px(88))
    else if (Paso = P_OPCIONES) and not HayFilas then Icono(B, 1, Px(MARGEN), Px(150), Px(88));
    Dibujo.Bitmap := B;
  finally B.Free; end;
end;
procedure PintarBarra(Cual: Integer);
var B: TBitmap; W, H: Integer;
begin
  W := Barra.Width; H := Barra.Height;
  if Cual > W then Cual := W;
  if (Cual > 0) and (Cual < H) then Cual := H;
  if Cual = Largo then exit;
  Largo := Cual;
  B := Hoja(W, H, TARJETA);
  try
    Pastilla(B, 0, 0, W, H, PISTA);
    if Cual > 0 then Pastilla(B, 0, 0, Cual, H, PRIMARIO);
    Barra.Bitmap := B;
  finally B.Free; end;
end;

{ ---------- Pasos ---------- }
procedure Ubicar(I, X, Y, W, H: Integer); begin Botones[I].SetBounds(Px(X), Px(Y), Px(W), Px(H)); end;
procedure Mostrar(Cual: Integer; T, D: String);
var I, Y, Ultima: Integer; Va: Boolean;
begin
  Paso := Cual;
  Titulo.Caption := T; Detalle.Caption := D;
  Y := 128; Ultima := -1;
  for I := B_INICIO to B_CARPETA do begin
    Va := (Paso = P_OPCIONES) and ((I = B_TEMP) and FaltanSensores or (I <> B_TEMP) and not Estaba);
    Botones[I].Visible := Va;
    if Va then begin
      Arriba[I] := Ultima < 0; Abajo[I] := False;
      Ubicar(I, MARGEN, Y, ANCHO_FILA, 66);
      Y := Y + 70; Ultima := I;
    end;
  end;
  if Ultima >= 0 then Abajo[Ultima] := True;
  if (Ultima = B_TEMP) and Estaba then Ubicar(B_TEMP, MARGEN, 160, ANCHO_FILA, 66);
  Botones[B_PRINCIPAL].Visible := Paso <> P_INSTALANDO;
  if Paso = P_INSTALANDO then Ubicar(B_OTRO, MARGEN + ANCHO_FILA - 120, 430, 120, 40) else Ubicar(B_OTRO, MARGEN + ANCHO_FILA - 280, 430, 120, 40);
  Barra.Visible := Paso = P_INSTALANDO; Cuanto.Visible := Barra.Visible; Estado.Visible := Barra.Visible;
  PintarFondo;
  for I := 0 to 5 do if Botones[I].Visible then Pintar(I);
  if Paso = P_INSTALANDO then WizardForm.ActiveControl := Botones[B_OTRO] else WizardForm.ActiveControl := Botones[B_PRINCIPAL];
end;
procedure Opciones;
begin
  if Estaba then Mostrar(P_OPCIONES, ExpandConstant('{cm:TActualizar}'), ExpandConstant('{cm:DActualizar}'))
  else Mostrar(P_OPCIONES, ExpandConstant('{cm:TInstalar}'), ExpandConstant('{cm:DInstalar}'));
end;

{ Pasa las páginas de Inno Setup, que revisan la carpeta y el espacio, hasta que empieza a instalar. Si una no deja
  seguir, avisa ella y se queda en Opciones. }
procedure Avanzar;
var Antes, I: Integer; T: String;
begin
  if Avanzando then exit;
  Avanzando := True;
  try
    { Si una vuelta anterior no pudo seguir, se empieza otra vez desde la primera. }
    Motivo := '';
    for I := 1 to 4 do if WizardForm.BackButton.Visible and WizardForm.BackButton.Enabled then WizardForm.BackButton.OnClick(WizardForm.BackButton);
    if not Estaba then begin
      WizardForm.DirEdit.Text := Carpeta;
      if Prendida[B_INICIO] then T := 'inicio' else T := '!inicio';
      if Prendida[B_ESCRITORIO] then T := T + ',escritorio' else T := T + ',!escritorio';
    end;
    if FaltanSensores then begin
      if T <> '' then T := T + ',';
      if not Prendida[B_TEMP] then T := T + '!';
      T := T + 'temperaturas';
    end;
    repeat
      if WizardForm.CurPageID <> wpSelectDir then WizardSelectTasks(T);
      Antes := WizardForm.CurPageID;
      WizardForm.NextButton.OnClick(WizardForm.NextButton);
    until (WizardForm.CurPageID = Antes) or (WizardForm.CurPageID >= wpPreparing);
  finally Avanzando := False; end;
  if WizardForm.CurPageID <> wpPreparing then exit;
  if Motivo = '' then Motivo := WizardForm.PreparingLabel.Caption;
  Mostrar(P_ERROR, ExpandConstant('{cm:TError}'), Motivo);
end;
procedure ElegirCarpeta;
var C: String;
begin
  C := Carpeta;
  while not DirExists(C) and (ExtractFileDir(C) <> C) do C := ExtractFileDir(C);
  if not BrowseForFolder(ExpandConstant('{cm:OCarpetaElegir}'), C, True) then exit;
  { Dentro de la que se elige va una propia, salvo que ya sea la de Dockit. }
  if not EsDeDockit(C) and (CompareText(ExtractFileName(C), '{#Titulo}') <> 0) then C := AddBackslash(C) + '{#Titulo}';
  Carpeta := C;
  Pintar(B_CARPETA);
end;
procedure Terminar(Abrir: Boolean);
begin
  if WizardForm.RunList.Items.Count > 0 then WizardForm.RunList.Checked[0] := Abrir;
  Avanzando := True;
  WizardForm.NextButton.OnClick(WizardForm.NextButton);
end;
procedure AlTocar(Quien: TObject);
var I: Integer;
begin
  I := TBitmapButton(Quien).Tag;
  if I <= B_TEMP then begin Prendida[I] := not Prendida[I]; Pintar(I); end
  else if I = B_CARPETA then ElegirCarpeta
  else if I = B_PRINCIPAL then begin
    if Paso = P_LISTO then Terminar(True) else if Paso = P_ERROR then Opciones else Avanzar;
  end else if Paso = P_LISTO then Terminar(False)
  else WizardForm.CancelButton.OnClick(WizardForm.CancelButton);
end;

{ La barra espaciadora la entienden solos; Enter, no. }
procedure AlTeclear(Quien: TObject; var Tecla: Word; Mayus: TShiftState);
var I: Integer;
begin
  if Tecla <> 13 then exit;
  Tecla := 0;
  for I := 0 to 5 do if Botones[I].Visible and Botones[I].Focused then begin AlTocar(Botones[I]); exit; end;
end;

{ Veinte veces por segundo: qué botón está bajo el mouse o con el foco, y lo que Inno Setup dice que está haciendo. }
procedure Mirar(H, M, Id, Cuando: Longword);
var P: TPoint; V, I, E, F: Integer; Tecla, Antes: Boolean;
begin
  E := -1; F := -1;
  { Al abrirse, Inno Setup pone el foco en lo primero que encuentra. }
  if not Abierta and WizardForm.Showing then begin Abierta := True; WizardForm.ActiveControl := Botones[B_PRINCIPAL]; end;
  if GetCursorPos(P) then V := WindowFromPoint(P.X, P.Y);
  for I := 0 to 5 do if Botones[I].Visible then begin
    if Botones[I].Handle = V then E := I;
    if Botones[I].Focused then F := I;
  end;
  Antes := ConTeclado;
  Tecla := GetAsyncKeyState(9) <> 0;
  if Tecla and WizardForm.Active then ConTeclado := True;
  if (E <> Encima) or (F <> Enfocado) or (Antes <> ConTeclado) then begin
    Encima := E; Enfocado := F;
    for I := 0 to 5 do if Botones[I].Visible then Pintar(I);
  end;
  if (Paso = P_INSTALANDO) and (Estado.Caption <> WizardForm.StatusLabel.Caption) then Estado.Caption := WizardForm.StatusLabel.Caption;
end;

function Leyenda(X, Y, W, H, Alto, C: Integer): TNewStaticText;
begin
  Result := TNewStaticText.Create(WizardForm);
  Result.Parent := Lienzo;
  Result.StyleElements := [];
  Result.AutoSize := False; Result.WordWrap := True; Result.ShowAccelChar := False;
  Result.Color := Tinta(TARJETA);
  Letra(Result.Font, Alto, C, False);
  Result.SetBounds(Px(X), Px(Y), Px(W), Px(H));
end;
procedure InitializeWizard;
var E: TInicioGdi; I, C: Integer;
begin
  if WizardSilent or HighContrastActive then exit;
  E.Version := 1;
  if GdiplusStartup(Gdi, E, 0) <> 0 then exit;
  ExtractTemporaryFile('logo.png'); ExtractTemporaryFile('iconos.png');
  GdipCreateBitmapFromFile(ExpandConstant('{tmp}\logo.png'), Logo);
  GdipCreateBitmapFromFile(ExpandConstant('{tmp}\iconos.png'), Iconos);

  WizardForm.ClientWidth := Px(ANCHO); WizardForm.ClientHeight := Px(ALTO);
  { La barra de título, del color del fondo (Windows 11). }
  C := Tinta(FONDO);
  try DwmSetWindowAttribute(WizardForm.Handle, 35, C, 4); except end;
  { Lo de Inno Setup queda abajo: que no reciba el foco. }
  WizardForm.OuterNotebook.Visible := False;
  WizardForm.NextButton.TabStop := False; WizardForm.BackButton.TabStop := False; WizardForm.CancelButton.TabStop := False;

  Lienzo := TPanel.Create(WizardForm);
  Lienzo.Parent := WizardForm;
  Lienzo.StyleElements := []; Lienzo.ParentBackground := False;
  Lienzo.BevelOuter := bvNone; Lienzo.Color := Tinta(FONDO);
  Lienzo.SetBounds(0, 0, Px(ANCHO), Px(ALTO));
  { WS_CLIPCHILDREN: al pintarse, que no borre lo que tiene arriba. }
  SetWindowLong(Lienzo.Handle, -16, GetWindowLong(Lienzo.Handle, -16) or $02000000);
  Dibujo := TBitmapButton.Create(WizardForm);
  Dibujo.Parent := Lienzo; Dibujo.TabStop := False; Dibujo.Enabled := False;
  Dibujo.SetBounds(0, 0, Px(ANCHO), Px(ALTO));
  Barra := TBitmapButton.Create(WizardForm);
  Barra.Parent := Lienzo; Barra.TabStop := False; Barra.Enabled := False;
  Barra.SetBounds(Px(MARGEN), Px(236), Px(ANCHO_FILA), Px(14));
  Titulo := Leyenda(MARGEN, 32, ANCHO_FILA, 40, 28, TEXTO);
  Detalle := Leyenda(MARGEN, 78, ANCHO_FILA, 42, 14, TEXTO3);
  Cuanto := Leyenda(MARGEN, 160, ANCHO_FILA, 66, 48, TEXTO);
  Estado := Leyenda(MARGEN, 262, ANCHO_FILA, 40, 13, TEXTO3);
  for I := 0 to 5 do begin
    Botones[I] := TBitmapButton.Create(WizardForm);
    Botones[I].Parent := Lienzo;
    Botones[I].Tag := I; Botones[I].Cursor := crHand;
    Botones[I].OnClick := @AlTocar;
  end;
  Ubicar(B_PRINCIPAL, MARGEN + ANCHO_FILA - 150, 430, 150, 40);
  WizardForm.KeyPreview := True; WizardForm.OnKeyDown := @AlTeclear;
  Prendida[B_INICIO] := True;
  Carpeta := WizardDirValue;
  Encima := -1; Enfocado := -1; Largo := -1;
  PintarBarra(0);
  Opciones;
  Lienzo.BringToFront;
  Reloj := SetTimer(0, 0, 50, CreateCallback(@Mirar));
end;
procedure SoltarVentana;
begin
  if Reloj <> 0 then KillTimer(0, Reloj);
  if Logo <> 0 then GdipDisposeImage(Logo);
  if Iconos <> 0 then GdipDisposeImage(Iconos);
  if Gdi <> 0 then GdiplusShutdown(Gdi);
  Reloj := 0; Logo := 0; Iconos := 0; Gdi := 0;
end;

{ Enter en la ventana de Inno Setup, que está tapada, no pasa ninguna página. La de bienvenida la pasa él, al abrir. }
function NextButtonClick(Pagina: Integer): Boolean; begin Result := (Lienzo = nil) or Avanzando or (Pagina = wpWelcome); end;
procedure CurPageChanged(Pagina: Integer);
begin
  if Lienzo = nil then exit;
  WizardForm.NextButton.Default := False;
  if (Pagina = wpPreparing) or (Pagina = wpInstalling) then Mostrar(P_INSTALANDO, ExpandConstant('{cm:TInstalando}'), ExpandConstant('{cm:DInstalando}'))
  else if Pagina = wpFinished then Mostrar(P_LISTO, ExpandConstant('{cm:TListo}'), ExpandConstant('{cm:DListo}'));
end;
procedure CurInstallProgressChanged(Va, Total: Integer);
var F: Extended;
begin
  if (Lienzo = nil) or (Total <= 0) then exit;
  F := Va; F := F / Total;
  Cuanto.Caption := IntToStr(Round(F * 100)) + ' %';
  PintarBarra(Round(F * Barra.Width));
end;
procedure CancelButtonClick(Pagina: Integer; var Cancelar, Preguntar: Boolean); begin Preguntar := Paso <> P_ERROR; end;
