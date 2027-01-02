// Dockit - app de la PC: ícono en la bandeja y ventana con la página de la PC (/pc). Arranca el servidor (Node) sin
// consola, lo vuelve a levantar si se cae y lo cierra al salir. .NET Framework 4.8 (viene con Windows) y WebView2.
// Se compila con compilar.ps1. El compilador de .NET Framework entiende hasta C# 5: sin $"…", ?. ni nameof.
//
// Dockit.exe             abre la ventana (si ya está corriendo, trae la que hay)
// Dockit.exe --bandeja   arranca sin ventana, para el inicio con Windows
// Dockit.exe --salir     cierra la que está corriendo y el adb que haya dejado abierto (para el instalador)
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

static class Programa {
  public static string Nombre = "Dockit", Raiz, Datos, DatosWeb;

  [STAThread]
  static int Main(string[] args) {
    bool bandeja = Array.IndexOf(args, "--bandeja") >= 0, salir = Array.IndexOf(args, "--salir") >= 0;
    Application.EnableVisualStyles();
    Application.SetCompatibleTextRenderingDefault(false);
    Raiz = BuscarRaiz();
    if (Raiz == null && salir) Raiz = AppDomain.CurrentDomain.BaseDirectory;   // instalación rota: igual puede haber una app abierta
    if (Raiz == null) {
      MessageBox.Show(Textos.T("Faltan archivos de Dockit. Volvé a instalarlo.", "Some Dockit files are missing. Please reinstall it."), Nombre, MessageBoxButtons.OK, MessageBoxIcon.Error);
      return 1;
    }
    LeerProducto();

    // Una sola app por usuario y por carpeta de datos. La segunda le avisa a la primera y termina.
    string clave = "Local\\" + Nombre + "-app-" + Huella(Datos);
    bool primera;
    using (var unica = new Mutex(true, clave, out primera))
    using (var abrir = new EventWaitHandle(false, EventResetMode.AutoReset, clave + "-abrir"))
    using (var cerrar = new EventWaitHandle(false, EventResetMode.AutoReset, clave + "-salir"))
    using (var yendose = new EventWaitHandle(false, EventResetMode.ManualReset, clave + "-yendose")) {
      // Si la anterior justo está saliendo, se la espera y se arranca de nuevo.
      if (!primera && !salir && yendose.WaitOne(0)) { try { primera = unica.WaitOne(8000); } catch (AbandonedMutexException) { primera = true; } }
      if (!primera) {
        if (salir) {
          cerrar.Set();
          try { if (!unica.WaitOne(10000)) return 1; } catch (AbandonedMutexException) { /* se cortó: igual terminó */ }
          CerrarAdb();
          return 0;
        }
        if (!bandeja) { Nativo.AllowSetForegroundWindow(-1); abrir.Set(); }
        return 0;
      }
      if (salir) { CerrarAdb(); return 0; }   // no había ninguna
      yendose.Reset();
      var app = new App(bandeja, yendose);
      var a = ThreadPool.RegisterWaitForSingleObject(abrir, delegate { app.EnLaInterfaz(app.Mostrar); }, null, -1, false);
      var c = ThreadPool.RegisterWaitForSingleObject(cerrar, delegate { app.EnLaInterfaz(app.Salir); }, null, -1, false);
      Application.Run(app);
      a.Unregister(null); c.Unregister(null);
      unica.ReleaseMutex();
      return 0;
    }
  }

  // adb deja un proceso propio andando, que no dejaría reemplazar ni borrar su archivo. Solo se cierra el de Dockit.
  static void CerrarAdb() {
    string propio = Path.Combine(Raiz, "adb", "adb.exe");
    if (!File.Exists(propio)) return;
    foreach (var p in Process.GetProcessesByName("adb")) using (p) {
      try { if (string.Equals(p.MainModule.FileName, propio, StringComparison.OrdinalIgnoreCase)) { p.Kill(); p.WaitForExit(3000); } }
      catch (System.ComponentModel.Win32Exception) { /* de otro usuario */ } catch (InvalidOperationException) { /* ya terminó */ }
    }
  }

  // La carpeta del programa es la del .exe (instalado) o una de más arriba (desarrollo: app\build).
  static string BuscarRaiz() {
    var d = new DirectoryInfo(AppDomain.CurrentDomain.BaseDirectory);
    for (int i = 0; d != null && i < 4; i++, d = d.Parent)
      if (File.Exists(Path.Combine(d.FullName, "producto.json")) && File.Exists(Path.Combine(d.FullName, "server", "index.js"))) return d.FullName;
    return null;
  }
  static void LeerProducto() {
    string carpeta = "Dockit", aparte = Environment.GetEnvironmentVariable("DOCKIT_DATA_DIR");
    try {
      var p = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(File.ReadAllText(Path.Combine(Raiz, "producto.json"), Encoding.UTF8));
      Nombre = (string)p["nombre"]; carpeta = (string)p["carpetaDatos"];
    } catch (Exception) { /* quedan los de arriba */ }
    // Los datos, donde los guarda el servidor (server/entorno.js). Los de WebView2 son caché: van en la carpeta local.
    Datos = string.IsNullOrEmpty(aparte) ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), carpeta) : Path.GetFullPath(aparte);
    DatosWeb = string.IsNullOrEmpty(aparte) ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), carpeta, "WebView2") : Path.Combine(Datos, "WebView2");
  }
  static string Huella(string s) {
    using (var h = SHA1.Create()) return BitConverter.ToString(h.ComputeHash(Encoding.UTF8.GetBytes(s.ToLowerInvariant()))).Replace("-", "").Substring(0, 12);
  }
}

// Los dos idiomas van juntos en cada texto. El que se usa lo dice el servidor; hasta entonces, el de Windows.
static class Textos {
  public static bool Ingles = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName != "es";
  public static string T(string es, string en) { return Ingles ? en : es; }
}

static class Nativo {
  [DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int pid);
  [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int atributo, ref int valor, int largo);
  static void Dwm(IntPtr h, int atributo, int valor) { try { DwmSetWindowAttribute(h, atributo, ref valor, 4); } catch (Exception) { /* sin DWM */ } }
  // Marco oscuro (Windows 10 2004 en adelante) y, en Windows 11, con el borde gris de Dockit. Antes no hace nada.
  public static void MarcoOscuro(IntPtr h) { Dwm(h, 20, 1); Dwm(h, 34, 0x002B2526); }
  // Un menú, en Windows 11. En Windows 10 devuelve false: sin esquinas ni borde.
  public static bool Redondear(IntPtr h) { int v = 2; try { if (DwmSetWindowAttribute(h, 33, ref v, 4) != 0) return false; } catch (Exception) { return false; } Dwm(h, 34, 0x004F4647); return true; }

  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct TME { public int Largo, Que; public IntPtr H; public int Espera; }
  [StructLayout(LayoutKind.Sequential)] struct BARRA { public int Largo; public IntPtr H; public int Mensaje, Borde; public RECT Rc; public IntPtr L; }
  [DllImport("user32.dll")] static extern bool TrackMouseEvent(ref TME t);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr tras, int x, int y, int w, int alto, int que);
  [DllImport("user32.dll")] static extern int GetSystemMetricsForDpi(int que, int dpi);
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int que);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("shell32.dll")] static extern IntPtr SHAppBarMessage(int mensaje, ref BARRA b);
  public static void AvisarSalida(IntPtr h) { var t = new TME { Largo = Marshal.SizeOf(typeof(TME)), Que = 0x12, H = h }; TrackMouseEvent(ref t); }   // TME_LEAVE | TME_NONCLIENT
  public static void RehacerMarco(IntPtr h) { SetWindowPos(h, IntPtr.Zero, 0, 0, 0, 0, 0x37); }   // sin mover, cambiar de tamaño ni activar
  // El borde invisible para cambiar el tamaño: SM_CYSIZEFRAME + SM_CXPADDEDBORDER.
  public static int Borde(int dpi) {
    try { return GetSystemMetricsForDpi(33, dpi) + GetSystemMetricsForDpi(92, dpi); } catch (EntryPointNotFoundException) { return GetSystemMetrics(33) + GetSystemMetrics(92); }
  }
  // La barra de tareas que se esconde sola, si está en ese lado (0 izquierda, 1 arriba, 2 derecha, 3 abajo) de la pantalla.
  public static bool BarraEscondida(int lado, Rectangle p) {
    var b = new BARRA { Largo = Marshal.SizeOf(typeof(BARRA)), Borde = lado, Rc = new RECT { L = p.Left, T = p.Top, R = p.Right, B = p.Bottom } };
    return SHAppBarMessage(11, ref b) != IntPtr.Zero;
  }
}

// Los colores de web/styles/tokens.css, y lo que se dibuja con ellos.
static class Estilo {
  public static readonly Color FONDO = Color.FromArgb(15, 15, 17), TEXTO = Color.FromArgb(244, 243, 247), TEXTO3 = Color.FromArgb(169, 167, 180), PRIMARIO = Color.FromArgb(15, 74, 55), SOBRE = Color.FromArgb(169, 242, 211),
    GRIS = Color.FromArgb(38, 37, 43), GRIS3 = Color.FromArgb(43, 42, 49), LINEA = Color.FromArgb(71, 70, 79), PELIGRO = Color.FromArgb(74, 35, 33), SOBRE_PELIGRO = Color.FromArgb(255, 180, 171);
  public static void Pastilla(Graphics g, Color c, RectangleF r, float radio) {
    var antes = g.SmoothingMode; g.SmoothingMode = SmoothingMode.AntiAlias;
    float d = Math.Min(radio * 2, Math.Min(r.Width, r.Height));
    using (var p = new GraphicsPath()) using (var b = new SolidBrush(c)) {
      p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d, r.Y, d, d, 270, 90); p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d, d, d, 90, 90); p.CloseFigure();
      g.FillPath(b, p);
    }
    g.SmoothingMode = antes;
  }
}

// Botón redondeado, como los de la página.
class Pastilla : Button {
  public Color Aro = Estilo.SOBRE;   // el del foco
  bool encima;
  protected override void OnMouseEnter(EventArgs e) { encima = true; base.OnMouseEnter(e); }
  protected override void OnMouseLeave(EventArgs e) { encima = false; base.OnMouseLeave(e); }
  protected override void OnPaint(PaintEventArgs e) {
    e.Graphics.Clear(Parent.BackColor);
    var r = new RectangleF(.5f, .5f, Width - 1, Height - 1);
    if (Focused && ShowFocusCues) { Estilo.Pastilla(e.Graphics, Aro, r, Height); r.Inflate(-2, -2); Estilo.Pastilla(e.Graphics, Parent.BackColor, r, Height); r.Inflate(-2, -2); }
    Estilo.Pastilla(e.Graphics, encima ? ControlPaint.Light(BackColor, .15f) : BackColor, r, Height);
    TextRenderer.DrawText(e.Graphics, Text, Font, ClientRectangle, ForeColor, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine);
  }
}

// El menú de la bandeja: el fondo de Dockit, con el mismo aire en los cuatro lados.
class MenuBandeja : ContextMenuStrip {
  public MenuBandeja() { Renderer = new MenuOscuro(); ShowImageMargin = false; BackColor = Estilo.FONDO; }
  int Px(int n) { return (int)Math.Round(n * DeviceDpi / 96.0); }
  protected override void OnOpening(System.ComponentModel.CancelEventArgs e) {
    // El aire de arriba y de abajo va en el primero y el último: el Padding del menú, WinForms lo pisa al acomodarlo.
    ToolStripItem primero = null, ultimo = null;
    foreach (ToolStripItem i in Items) {
      if (i is ToolStripMenuItem) i.Padding = new Padding(Px(8), Px(5), Px(8), Px(5));
      i.Margin = i is ToolStripSeparator ? new Padding(0, Px(3), 0, Px(3)) : Padding.Empty;
      if (i.Available) { primero = primero ?? i; ultimo = i; }
    }
    if (primero != null) { primero.Margin = new Padding(0, Px(6), 0, 0); ultimo.Margin = new Padding(0, ultimo == primero ? Px(6) : 0, 0, Px(6)); }
    base.OnOpening(e);
  }
  protected override void OnOpened(EventArgs e) { ((MenuOscuro)Renderer).Borde = !Nativo.Redondear(Handle); base.OnOpened(e); }
}
class MenuOscuro : ToolStripRenderer {
  public bool Borde;   // lo dibuja Windows 11; en Windows 10, acá
  protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e) { e.Graphics.Clear(Estilo.FONDO); }
  protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e) {
    if (Borde) using (var p = new Pen(Estilo.LINEA)) e.Graphics.DrawRectangle(p, 0, 0, e.ToolStrip.Width - 1, e.ToolStrip.Height - 1);
  }
  protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e) {
    float u = e.ToolStrip.DeviceDpi / 96f;
    if (e.Item.Selected) Estilo.Pastilla(e.Graphics, Estilo.GRIS3, new RectangleF(6 * u - e.Item.Bounds.X, 0, e.ToolStrip.Width - 12 * u, e.Item.Height), 6 * u);
  }
  protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e) {   // centrado en su renglón: WinForms lo deja arriba
    e.TextColor = Estilo.TEXTO; e.TextFormat |= TextFormatFlags.VerticalCenter;
    e.TextRectangle = new Rectangle(e.TextRectangle.X, 0, e.TextRectangle.Width, e.Item.Height);
    base.OnRenderItemText(e);
  }
  protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e) {
    using (var p = new Pen(Estilo.LINEA)) e.Graphics.DrawLine(p, 12 - e.Item.Bounds.X, e.Item.Height / 2, e.ToolStrip.Width - 12 - e.Item.Bounds.X, e.Item.Height / 2);
  }
}

// El servidor: node server\index.js con DOCKIT_APP=1 (ver server/app.js). Los eventos llegan en cualquier hilo.
class Servidor {
  public event Action<Dictionary<string, object>> Mensaje;
  public event Action Termino;
  Process p;
  StreamWriter registro;
  readonly object llave = new object();
  const int TOPE = 1048576;

  static string Node() {
    string propio = Path.Combine(Programa.Raiz, "node", "node.exe");
    if (File.Exists(propio)) return propio;
    foreach (var d in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';')) {
      try { var f = Path.Combine(d.Trim().Trim('"'), "node.exe"); if (d.Trim() != "" && File.Exists(f)) return f; } catch (ArgumentException) { /* carpeta inválida */ }
    }
    return null;
  }
  public static string Registro { get { return Path.Combine(Programa.Datos, "dockit.log"); } }

  // false si no hay Node.
  public bool Iniciar() {
    string node = Node();
    if (node == null) return false;
    AbrirRegistro();
    var i = new ProcessStartInfo(node, "\"" + Path.Combine(Programa.Raiz, "server", "index.js") + "\"") {
      WorkingDirectory = Programa.Raiz, UseShellExecute = false, CreateNoWindow = true,
      RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
      StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8
    };
    i.EnvironmentVariables["DOCKIT_APP"] = "1";
    i.EnvironmentVariables["DOCKIT_APP_EXE"] = Application.ExecutablePath;
    var n = new Process { StartInfo = i, EnableRaisingEvents = true };
    n.OutputDataReceived += (s, e) => Linea(e.Data, true);
    n.ErrorDataReceived += (s, e) => Linea(e.Data, false);
    n.Exited += (s, e) => { if (ReferenceEquals(p, n) && Termino != null) Termino(); };
    p = n;
    try { n.Start(); } catch (System.ComponentModel.Win32Exception) { p = null; return false; }
    n.BeginOutputReadLine(); n.BeginErrorReadLine();
    return true;
  }
  // El canal es solo la salida estándar, y el servidor no deja que un texto del registro empiece una línea (index.js).
  const string Canal = "@dockit ";
  void Linea(string l, bool canal) {
    if (l == null) return;
    if (canal && l.StartsWith(Canal, StringComparison.Ordinal)) {
      try { var m = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(l.Substring(Canal.Length)); if (m != null && Mensaje != null) Mensaje(m); }
      catch (ArgumentException) { /* no era para la app */ }
      return;
    }
    lock (llave) { if (registro != null) try { registro.WriteLine(l); if (registro.BaseStream.Length > TOPE) { registro.Dispose(); registro = null; AbrirRegistro(); } } catch (IOException) { /* disco lleno */ } }
  }
  // Lo que antes salía por la consola. Al pasar 1 MB se guarda como .anterior y empieza otro.
  void AbrirRegistro() {
    lock (llave) {
      if (registro != null) return;
      try {
        Directory.CreateDirectory(Programa.Datos);
        var f = new FileInfo(Registro);
        if (f.Exists && f.Length > TOPE) { File.Delete(Registro + ".anterior"); File.Move(Registro, Registro + ".anterior"); }
        registro = new StreamWriter(new FileStream(Registro, FileMode.Append, FileAccess.Write, FileShare.ReadWrite | FileShare.Delete), new UTF8Encoding(false)) { AutoFlush = true };
        registro.WriteLine("--- " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"));
      } catch (Exception e) { if (!(e is IOException || e is UnauthorizedAccessException)) throw; }   // sin registro igual anda
    }
  }
  // Una línea para el servidor (server/app.js, alRecibir).
  public void Decir(string l) {
    var n = p;
    if (n == null) return;
    try { n.StandardInput.WriteLine(l); n.StandardInput.Flush(); } catch (IOException) { /* se cayó */ } catch (InvalidOperationException) { /* ya terminó */ }
  }
  // Cierra la entrada del servidor, que con eso termina solo; si en 4 s no terminó, se lo corta.
  public void Cerrar() {
    var n = p; p = null;
    if (n == null) return;
    try {
      n.StandardInput.Close();
      if (!n.WaitForExit(4000)) n.Kill();
    } catch (InvalidOperationException) { /* ya terminó */ } catch (IOException) { /* ya terminó */ } catch (System.ComponentModel.Win32Exception) { /* terminando */ }
    lock (llave) { if (registro != null) { registro.Dispose(); registro = null; } }
  }
}

// Bandeja, servidor y ventana. La ventana (y con ella WebView2) se crea recién la primera vez que se abre.
class App : ApplicationContext {
  enum Estado { Arrancando, Listo, Puerto, Reservado, SinEscuchar, SinNode, Caido }
  readonly Servidor servidor = new Servidor();
  readonly NotifyIcon icono = new NotifyIcon();
  readonly MenuBandeja menu = new MenuBandeja();
  readonly System.Windows.Forms.Timer reintento = new System.Windows.Forms.Timer();
  readonly Control hilo = new Control();   // para volver al hilo de la interfaz
  readonly List<DateTime> caidas = new List<DateTime>();
  readonly Atajo atajo = new Atajo();   // el de la nota rápida
  NotaRapida nota;
  AvisoControl control;   // mientras un dispositivo maneja la PC
  Ventana ventana;
  Estado estado = Estado.Arrancando;
  string url, nueva;   // nueva: la versión que hay para instalar
  object puerto;
  bool saliendo, globoNueva;

  readonly EventWaitHandle yendose;
  readonly ManualResetEvent pantallaLista = new ManualResetEvent(false);
  bool bloqueada;

  public App(bool enBandeja, EventWaitHandle yendose) {
    this.yendose = yendose;
    hilo.CreateControl();
    var h = hilo.Handle;
    menu.Items.Add("", null, delegate { Mostrar(); }).Font = new Font(menu.Font, FontStyle.Bold);
    menu.Items.Add("", null, delegate { Mostrar("general"); }).Visible = false;
    menu.Items.Add("", null, delegate { CortarControl(); }).Visible = false;
    menu.Items.Add(new ToolStripSeparator());
    menu.Items.Add("", null, delegate { Salir(); });
    PonerIcono();
    icono.ContextMenuStrip = menu;
    icono.MouseClick += (s, e) => { if (e.Button == MouseButtons.Left) Mostrar(); };
    icono.BalloonTipClicked += delegate { Mostrar(globoNueva ? "general" : null); };
    Rotular();
    icono.Visible = true;
    servidor.Mensaje += m => { if (m.ContainsKey("pantalla")) pantallaLista.Set(); else EnLaInterfaz(() => Recibir(m)); };   // sin pasar por la interfaz, que la está esperando
    servidor.Termino += () => EnLaInterfaz(Termino);
    atajo.Tocado += AbrirNota;
    reintento.Tick += delegate { reintento.Stop(); Arrancar(); };
    Microsoft.Win32.SystemEvents.SessionEnding += AlEmpezarACerrar;
    Microsoft.Win32.SystemEvents.SessionEnded += AlCerrarSesion;
    Microsoft.Win32.SystemEvents.SessionSwitch += AlCambiarSesion;
    Microsoft.Win32.SystemEvents.PowerModeChanged += AlCambiarEnergia;
    Microsoft.Win32.SystemEvents.UserPreferenceChanged += AlCambiarWindows;
    Arrancar();
    if (!enBandeja) Mostrar();
  }
  // ---------- Pantallas de los dispositivos ----------
  // Se apagan cuando la PC se bloquea, se suspende o se apaga, y se prenden al volver. Lo hace el servidor
  // (modules/sistema/adb.js); si está en /pc que no, no hace nada. Windows espera a que se atienda el aviso (2 s al suspender).
  void Pantallas(bool prender, bool esperar) {
    if (saliendo) return;
    pantallaLista.Reset();
    servidor.Decir("{\"pantalla\":\"" + (prender ? "despertar" : "dormir") + "\"}");
    if (esperar && estado == Estado.Listo) pantallaLista.WaitOne(1800);
  }
  void AlCambiarSesion(object s, Microsoft.Win32.SessionSwitchEventArgs e) {
    if (e.Reason == Microsoft.Win32.SessionSwitchReason.SessionLock) { bloqueada = true; Pantallas(false, false); }
    else if (e.Reason == Microsoft.Win32.SessionSwitchReason.SessionUnlock) { bloqueada = false; Pantallas(true, false); }
  }
  // Si al volver pide la contraseña, se prenden recién al desbloquear.
  void AlCambiarEnergia(object s, Microsoft.Win32.PowerModeChangedEventArgs e) {
    if (e.Mode == Microsoft.Win32.PowerModes.Suspend) Pantallas(false, true);
    else if (e.Mode == Microsoft.Win32.PowerModes.Resume && !bloqueada) Pantallas(true, false);
  }
  // Antes de que Windows empiece a cerrar programas: después ya no se puede usar adb.
  // Si el cierre se cancela, Windows no lo dice: a los 30 s se vuelven a prender.
  void AlEmpezarACerrar(object s, Microsoft.Win32.SessionEndingEventArgs e) {
    Pantallas(false, true);
    var t = new System.Windows.Forms.Timer { Interval = 30000 };
    t.Tick += delegate { t.Dispose(); if (!bloqueada) Pantallas(true, false); };
    t.Start();
  }
  void AlCerrarSesion(object s, Microsoft.Win32.SessionEndedEventArgs e) { EnLaInterfaz(Salir); }
  void AlCambiarWindows(object s, Microsoft.Win32.UserPreferenceChangedEventArgs e) { if (e.Category == Microsoft.Win32.UserPreferenceCategory.General) EnLaInterfaz(PonerIcono); }
  // En la bandeja va el símbolo blanco, sin fondo. Con la barra de tareas clara no se vería: ahí va el de la app, con el mismo margen (compilar.ps1).
  bool? barraClara;
  void PonerIcono() {
    object v = Microsoft.Win32.Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "SystemUsesLightTheme", 0);
    bool clara = v is int && (int)v == 1;
    if (saliendo || clara == barraClara) return;
    barraClara = clara;
    var antes = icono.Icon;
    using (var i = Recurso(clara ? "bandeja-clara.ico" : "bandeja.ico")) icono.Icon = new Icon(i, SystemInformation.SmallIconSize);
    if (antes != null) antes.Dispose();
  }
  static Icon Recurso(string nombre) { return new Icon(typeof(App).Assembly.GetManifestResourceStream(nombre)); }
  public static Icon Icono() { return Recurso("dockit.ico"); }
  public void EnLaInterfaz(Action f) { try { hilo.BeginInvoke(f); } catch (InvalidOperationException) { /* cerrando */ } }

  void Rotular() {
    menu.Items[0].Text = Textos.T("Abrir ", "Open ") + Programa.Nombre;
    menu.Items[1].Text = Textos.T("Actualizar a ", "Update to ") + nueva;
    menu.Items[1].Visible = nueva != null;
    menu.Items[2].Text = Textos.T("Cortar el control remoto", "Stop remote control");
    menu.Items[2].Visible = control != null;
    menu.Items[4].Text = Textos.T("Salir", "Quit");
    icono.Text = Programa.Nombre + (estado == Estado.Listo ? "" : " · " + (estado == Estado.Arrancando ? Textos.T("arrancando", "starting") : Textos.T("no está funcionando", "not running")));
  }

  // ---------- Servidor ----------
  void Arrancar() {
    if (saliendo) return;
    estado = Estado.Arrancando; url = null;
    if (!servidor.Iniciar()) { estado = Estado.SinNode; Avisar(); }
    Reflejar();
  }
  void Recibir(Dictionary<string, object> m) {
    object v;
    if (saliendo) return;
    if (m.TryGetValue("idioma", out v)) Textos.Ingles = (v as string) != "es";
    if (m.TryGetValue("error", out v)) { estado = (v as string) == "puerto" ? Estado.Puerto : (v as string) == "reservado" ? Estado.Reservado : Estado.SinEscuchar; m.TryGetValue("puerto", out puerto); }
    if (m.TryGetValue("url", out v)) { url = v as string; estado = Estado.Listo; if (!bloqueada) Pantallas(true, false); }
    if (m.TryGetValue("atajo", out v)) PonerAtajo(v as Dictionary<string, object>);
    if (m.TryGetValue("control", out v)) MostrarControl(v as string);
    if (m.TryGetValue("nueva", out v)) { nueva = v as string; AvisarNueva(); }
    if (m.TryGetValue("instalar", out v)) Actualizar(v as string);
    if (m.ContainsKey("sensores")) Instalar(Path.Combine(Programa.Raiz, "sensores", Programa.Nombre + "-Sensores-Setup.exe"), "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART", true);
    Reflejar();
  }
  // { n, mods, tecla }, o { n } para dejar de escuchar. Contesta si Windows lo dio.
  void PonerAtajo(Dictionary<string, object> a) {
    object n, mods, tecla;
    if (a == null || !a.TryGetValue("n", out n) || !(n is int)) return;
    a.TryGetValue("mods", out mods); a.TryGetValue("tecla", out tecla);
    bool bien = atajo.Poner(mods is int ? (int)mods : 0, tecla is int ? (int)tecla : 0);
    servidor.Decir("{\"atajo\":" + n + ",\"bien\":" + (bien ? "true" : "false") + "}");
  }
  // Qué dispositivo está manejando la PC, o null (modules/control).
  void MostrarControl(string equipo) {
    if (control != null) { control.Close(); control = null; }
    if (equipo == null) return;
    control = new AvisoControl(equipo);
    control.Cortar += CortarControl;
    control.Show();
  }
  void CortarControl() { servidor.Decir("{\"control\":\"cortar\"}"); }
  void AbrirNota() {
    if (saliendo) return;
    if (nota != null) { nota.Alternar(); return; }
    var n = nota = new NotaRapida(() => estado == Estado.Listo ? url : null);
    n.FormClosed += delegate { nota = null; };
    n.Abrir();
  }
  // Un globo por versión: la que ya se avisó queda anotada.
  void AvisarNueva() {
    string marca = Path.Combine(Programa.Datos, "aviso-version");
    try { if (File.Exists(marca) && File.ReadAllText(marca) == nueva) return; File.WriteAllText(marca, nueva); } catch (Exception e) { if (!(e is IOException || e is UnauthorizedAccessException)) throw; }
    if (ventana == null || !ventana.Visible) Globo(8000, Textos.T("Hay una versión nueva de ", "There’s a new version of ") + Programa.Nombre, Textos.T("Tocá acá para actualizar a la " + nueva + ".", "Click here to update to " + nueva + "."), ToolTipIcon.None, true);
  }
  void Globo(int ms, string t, string d, ToolTipIcon i, bool deNueva) { globoNueva = deNueva; icono.ShowBalloonTip(ms, t, d, i); }
  // Del servidor llega solo la versión: la ruta se arma acá. El instalador le pide a esta app que se cierre (--salir) y
  // la vuelve a abrir al terminar. Lo que hizo queda en actualizacion.log.
  void Actualizar(string version) {
    if (version == null || !System.Text.RegularExpressions.Regex.IsMatch(version, @"\A\d{1,5}\.\d{1,5}\.\d{1,5}\z")) return;
    Instalar(Path.Combine(Programa.Datos, "actualizacion", Programa.Nombre + "-Setup-" + version + ".exe"),
      "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /ACTUALIZAR=1 /ABIERTA=" + (ventana != null && ventana.Visible ? "1" : "0") + " \"/LOG=" + Path.Combine(Programa.Datos, "actualizacion.log") + "\"", false);
  }
  static void Instalar(string archivo, string opciones, bool administrador) {
    var i = new ProcessStartInfo(archivo, opciones) { UseShellExecute = administrador };
    if (administrador) i.Verb = "runas";
    try { Process.Start(i); } catch (System.ComponentModel.Win32Exception) { /* no se dio permiso, o no se pudo abrir: /pc lo sigue ofreciendo */ }
  }
  // Se cayó: se levanta de nuevo, cada vez más espaciado. A la quinta en 2 minutos se deja y se avisa.
  void Termino() {
    if (saliendo) return;
    MostrarControl(null);
    // El último mensaje puede venir detrás del aviso de que terminó.
    if (estado == Estado.Listo || estado == Estado.Arrancando) {
      var t = new System.Windows.Forms.Timer { Interval = 300 };
      t.Tick += delegate { t.Dispose(); Caida(); };
      t.Start();
    } else Avisar();
  }
  void Caida() {
    if (saliendo) return;
    if (estado != Estado.Listo && estado != Estado.Arrancando) { Avisar(); return; }
    caidas.Add(DateTime.UtcNow);
    caidas.RemoveAll(x => (DateTime.UtcNow - x).TotalMinutes > 2);
    if (caidas.Count >= 5) { estado = Estado.Caido; Reflejar(); Avisar(); return; }
    estado = Estado.Arrancando; url = null;
    reintento.Interval = 1000 * caidas.Count * caidas.Count;
    reintento.Start();
    Reflejar();
  }
  void Reintentar() { caidas.Clear(); reintento.Stop(); Arrancar(); }
  // Con la ventana cerrada, un problema se ve en un globo de la bandeja.
  void Avisar() { if (ventana == null || !ventana.Visible) { var m = Problema(); Globo(8000, m[0], m[1], ToolTipIcon.Warning, false); } }

  string[] Problema() {
    if (estado == Estado.Puerto) return new[] { Textos.T("El puerto " + puerto + " está ocupado", "Port " + puerto + " is in use"),
      Textos.T("Lo está usando otro programa, o hay otro Dockit abierto. Cerralo y reintentá.", "Another program is using it, or another Dockit is open. Close it and try again.") };
    if (estado == Estado.Reservado) return new[] { Textos.T("Windows no deja usar el puerto " + puerto, "Windows won’t allow port " + puerto),
      Textos.T("Lo reservó Windows u otro programa, como Hyper-V o WSL. Suele arreglarse reiniciando la PC.", "It’s reserved by Windows or another program, such as Hyper-V or WSL. Restarting the PC usually fixes it.") };
    if (estado == Estado.SinEscuchar) return new[] { Textos.T("Dockit no pudo arrancar", "Dockit couldn’t start"),
      Textos.T("No pudo abrir la conexión en el puerto " + puerto + ". El registro dice por qué.", "It couldn’t open the connection on port " + puerto + ". The log says why.") };
    if (estado == Estado.SinNode) return new[] { Textos.T("Falta Node.js", "Node.js is missing"),
      Textos.T("Dockit no encontró node.exe. Volvé a instalar Dockit o instalá Node 18 o más nuevo.", "Dockit couldn’t find node.exe. Reinstall Dockit or install Node 18 or newer.") };
    return new[] { Textos.T("Dockit no pudo arrancar", "Dockit couldn’t start"),
      Textos.T("Se cerró varias veces seguidas. El registro dice por qué.", "It closed several times in a row. The log says why.") };
  }
  void Reflejar() {
    Rotular();
    if (ventana == null) return;
    if (estado == Estado.Listo) ventana.Cargar(url);
    else if (estado == Estado.Arrancando) ventana.Esperar();
    else { var m = Problema(); ventana.Decir(m[0], m[1], true, estado == Estado.Caido || estado == Estado.SinEscuchar); }
  }

  // ---------- Ventana ----------
  public void Mostrar() { Mostrar(null); }
  // seccion: la de /pc que tiene que quedar a la vista, o null para dejar la que estaba.
  void Mostrar(string seccion) {
    if (saliendo) return;
    if (ventana == null) {
      ventana = new Ventana();
      ventana.Reintentar += Reintentar;
      ventana.Escondida += PrimeraVez;
      ventana.FormClosed += delegate { ventana = null; };   // solo al apagar Windows o al salir
      ventana.Show();
      ventana.Calentar();
      Reflejar();
    }
    ventana.Traer();
    if (seccion != null) ventana.Ir(seccion);
  }
  // La primera vez que se cierra la ventana, avisa que Dockit sigue en la bandeja.
  void PrimeraVez() {
    string marca = Path.Combine(Programa.Datos, "aviso-bandeja");
    try { if (File.Exists(marca)) return; Directory.CreateDirectory(Programa.Datos); File.WriteAllText(marca, ""); } catch (Exception e) { if (!(e is IOException || e is UnauthorizedAccessException)) throw; }
    Globo(6000, Textos.T(Programa.Nombre + " sigue funcionando", Programa.Nombre + " is still running"),
      Textos.T("Queda en la bandeja, al lado del reloj, para que tus dispositivos sigan conectados.", "It stays in the tray, next to the clock, so your devices stay connected."), ToolTipIcon.None, false);
  }
  public void Salir() {
    if (saliendo) return;
    saliendo = true;
    yendose.Set();
    reintento.Stop();
    Microsoft.Win32.SystemEvents.SessionEnding -= AlEmpezarACerrar;
    Microsoft.Win32.SystemEvents.SessionEnded -= AlCerrarSesion;
    Microsoft.Win32.SystemEvents.SessionSwitch -= AlCambiarSesion;
    Microsoft.Win32.SystemEvents.PowerModeChanged -= AlCambiarEnergia;
    Microsoft.Win32.SystemEvents.UserPreferenceChanged -= AlCambiarWindows;
    atajo.Cerrar();
    if (nota != null) nota.Terminar();
    MostrarControl(null);
    if (ventana != null) { var v = ventana; ventana = null; v.Terminar(); }
    icono.Visible = false;
    servidor.Cerrar();
    icono.Dispose();
    ExitThread();
  }
}

// El marco es el de Windows (sombra, bordes para el tamaño, acoplar a un lado, animaciones), pero sin su barra de título:
// ese lugar pasa a ser de la ventana, que dibuja la suya. Windows se entera de qué es cada parte por WM_NCHITTEST.
class Ventana : Form {
  public event Action Reintentar, Escondida;
  readonly Panel aviso = new Panel();
  readonly Label titulo = new Label(), detalle = new Label();
  readonly Button reintentar, registro, navegador;
  WebView2 web;
  Action alReintentar;
  bool creando, terminando;
  string ir;   // sección pedida antes de que la página cargue
  readonly System.Windows.Forms.Timer tarda = new System.Windows.Forms.Timer { Interval = 4000 };
  bool esperando;   // todavía no hay página ni problema que mostrar
  string url, cargada;   // url: la del servidor, o null si no está listo; cargada: la que se le pidió a WebView2

  public Ventana() {
    AutoScaleDimensions = new SizeF(96, 96);
    AutoScaleMode = AutoScaleMode.Dpi;
    Text = Programa.Nombre;
    Icon = App.Icono();
    BackColor = Estilo.FONDO; ForeColor = Estilo.TEXTO;
    Font = new Font("Segoe UI", 10);
    StartPosition = FormStartPosition.CenterScreen;
    ClientSize = new Size(1240, 800);
    MinimumSize = new Size(480, 520);
    DoubleBuffered = true; ResizeRedraw = true;
    Padding = new Padding(0, BARRA, 0, 0);

    aviso.Dock = DockStyle.Fill;
    titulo.Font = new Font("Segoe UI", 18); titulo.TextAlign = ContentAlignment.BottomCenter;
    detalle.ForeColor = Estilo.TEXTO3; detalle.TextAlign = ContentAlignment.TopCenter;
    reintentar = Boton(Estilo.PRIMARIO, Estilo.SOBRE, delegate { if (alReintentar != null) alReintentar(); });
    registro = Boton(Estilo.GRIS, Estilo.TEXTO, delegate { Abrir(Servidor.Registro); });
    navegador = Boton(Estilo.GRIS, Estilo.TEXTO, delegate { Abrir(url); });
    aviso.Controls.AddRange(new Control[] { titulo, detalle, reintentar, registro, navegador });
    aviso.Layout += delegate { Acomodar(); };
    Controls.Add(aviso);
    tarda.Tick += delegate { tarda.Stop(); if (esperando) titulo.Text = Textos.T("Arrancando…", "Starting…"); };
    Esperar();
  }
  static Button Boton(Color fondo, Color texto, EventHandler alTocar) {
    var b = new Pastilla { BackColor = fondo, ForeColor = texto, Visible = false };
    b.Click += alTocar;
    return b;
  }
  int Px(int n) { return n * DeviceDpi / 96; }
  void Acomodar() {
    int w = aviso.ClientSize.Width, ancho = Math.Min(w - Px(48), Px(560)), x = (w - ancho) / 2, y = aviso.ClientSize.Height / 2 - Px(120), total = 0, n = 0;
    titulo.SetBounds(x, y, ancho, Px(80));
    detalle.SetBounds(x, y + Px(90), ancho, Px(70));
    foreach (var b in new[] { reintentar, registro, navegador }) if (b.Tag != null) { b.Size = new Size(TextRenderer.MeasureText(b.Text, Font).Width + Px(40), Px(40)); total += b.Width + (n++ > 0 ? Px(8) : 0); }
    x = (w - total) / 2;
    foreach (var b in new[] { reintentar, registro, navegador }) if (b.Tag != null) { b.Location = new Point(x, y + Px(170)); x += b.Width + Px(8); }
  }
  static void Ver(Button b, bool si) { b.Tag = si ? (object)true : null; b.Visible = si; }

  // En una pantalla chica o con mucha escala, la ventana se achica hasta entrar.
  protected override void OnLoad(EventArgs e) {
    base.OnLoad(e);
    var a = Screen.FromControl(this).WorkingArea;
    MinimumSize = new Size(Math.Min(MinimumSize.Width, a.Width), Math.Min(MinimumSize.Height, a.Height));
    if (Width > a.Width || Height > a.Height) {
      Size = new Size(Math.Min(Width, a.Width), Math.Min(Height, a.Height));
      Location = new Point(a.X + (a.Width - Width) / 2, a.Y + (a.Height - Height) / 2);
    }
  }
  protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); Nativo.MarcoOscuro(Handle); Nativo.RehacerMarco(Handle); }

  // ---------- Barra de título ----------
  // Al restaurarla, WinForms le vuelve a dar su tamaño contando la barra de Windows, que no está: crecería cada vez.
  // El que le dio Windows ya es el correcto, así que mientras atiende ese cambio no se lo deja.
  bool acomodando;
  protected override void SetBoundsCore(int x, int y, int w, int h, BoundsSpecified que) { if (!acomodando) base.SetBoundsCore(x, y, w, h, que); }
  const int BARRA = 40, BOTON = 46;
  const int MINIMIZAR = 8, MAXIMIZAR = 9, CERRAR = 20;   // HTMINBUTTON, HTMAXBUTTON y HTCLOSE
  int encima, apretado;   // el botón bajo el mouse y el que se está apretando, o 0
  Rectangle Lugar(int boton) { int n = boton == CERRAR ? 1 : boton == MAXIMIZAR ? 2 : 3; return new Rectangle(ClientSize.Width - Px(4) - n * Px(BOTON), 0, Px(BOTON), Px(BARRA)); }
  int Parte(Point p) {
    if (p.Y < 0 || p.Y >= Px(BARRA)) return 1;   // HTCLIENT
    // El borde de arriba se perdió con la barra de Windows: se toma de esta. Maximizada no hace falta, y los botones llegan hasta la esquina.
    int borde = Nativo.Borde(DeviceDpi) / 2;
    if (WindowState == FormWindowState.Normal && p.Y < borde) return p.X < borde * 2 ? 13 : p.X >= ClientSize.Width - borde * 2 ? 14 : 12;   // HTTOPLEFT, HTTOPRIGHT, HTTOP
    foreach (int b in new[] { MINIMIZAR, MAXIMIZAR, CERRAR }) if (Lugar(b).Contains(p)) return b;
    return p.X >= ClientSize.Width - Px(4) ? CERRAR : 2;   // HTCAPTION
  }
  static bool EsBoton(int parte) { return parte == MINIMIZAR || parte == MAXIMIZAR || parte == CERRAR; }
  void Marcar(int e, int a) {
    if (e == encima && a == apretado) return;
    encima = e; apretado = a;
    Invalidate(new Rectangle(0, 0, ClientSize.Width, Px(BARRA)));
  }
  static Point Punto(IntPtr l) { long v = l.ToInt64(); return new Point((short)(v & 0xFFFF), (short)((v >> 16) & 0xFFFF)); }
  protected override void WndProc(ref Message m) {
    int parte = m.WParam.ToInt64() > 0 && m.WParam.ToInt64() < 100 ? (int)m.WParam.ToInt64() : 0;
    switch (m.Msg) {
      case 0x83:   // WM_NCCALCSIZE: los costados y abajo, como los deja Windows; arriba, hasta el borde
        if (m.WParam == IntPtr.Zero) break;
        var pedido = (Nativo.RECT)Marshal.PtrToStructure(m.LParam, typeof(Nativo.RECT));   // puede ser en otra pantalla
        base.WndProc(ref m);
        var r = (Nativo.RECT)Marshal.PtrToStructure(m.LParam, typeof(Nativo.RECT));
        r.T = pedido.T;
        if (Nativo.IsZoomed(Handle)) {   // maximizada sobresale de la pantalla lo que mide el borde
          r.T += Nativo.Borde(DeviceDpi);
          var p = Screen.FromRectangle(Rectangle.FromLTRB(pedido.L, pedido.T, pedido.R, pedido.B)).Bounds;
          if (Nativo.BarraEscondida(1, p)) r.T += 2;   // si se la tapa del todo, no vuelve a aparecer
          if (Nativo.BarraEscondida(3, p)) r.B -= 2;
          if (Nativo.BarraEscondida(0, p)) r.L += 2;
          if (Nativo.BarraEscondida(2, p)) r.R -= 2;
        }
        Marshal.StructureToPtr(r, m.LParam, false);
        m.Result = IntPtr.Zero;
        return;
      case 0x05: case 0x47:   // WM_SIZE y WM_WINDOWPOSCHANGED
        bool antes = acomodando;
        acomodando = true;
        try { base.WndProc(ref m); } finally { acomodando = antes; }
        return;
      case 0x84:   // WM_NCHITTEST
        base.WndProc(ref m);
        if (m.Result.ToInt64() == 1 || EsBoton((int)m.Result.ToInt64()) || m.Result.ToInt64() == 2) m.Result = (IntPtr)Parte(PointToClient(Punto(m.LParam)));
        return;
      case 0xA0:   // WM_NCMOUSEMOVE
        Nativo.AvisarSalida(Handle);
        Marcar(EsBoton(parte) ? parte : 0, MouseButtons == MouseButtons.Left ? apretado : 0);
        break;
      case 0x2A2: Marcar(0, 0); break;   // WM_NCMOUSELEAVE
      case 0xA1: case 0xA3:   // WM_NCLBUTTONDOWN y el doble clic: sin esto, Windows dibuja encima sus botones
        if (!EsBoton(parte)) break;
        Marcar(parte, parte);
        return;
      case 0xA2:   // WM_NCLBUTTONUP
        if (!EsBoton(parte)) { Marcar(0, 0); break; }
        bool toco = apretado == parte;
        Marcar(toco ? 0 : parte, 0);
        if (!toco) return;
        if (parte == CERRAR) Close();
        else WindowState = parte == MINIMIZAR ? FormWindowState.Minimized : WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized;
        return;
    }
    base.WndProc(ref m);
  }
  protected override void OnActivated(EventArgs e) { base.OnActivated(e); activa = true; Invalidate(); }
  protected override void OnDeactivate(EventArgs e) { base.OnDeactivate(e); activa = false; Invalidate(); }
  bool activa;
  protected override void OnLayout(LayoutEventArgs e) {
    if (Padding.Top != Px(BARRA)) Padding = new Padding(0, Px(BARRA), 0, 0);   // otra escala
    base.OnLayout(e);
  }
  protected override void OnPaint(PaintEventArgs e) {
    base.OnPaint(e);
    var g = e.Graphics;
    int alto = Px(BARRA), lado = Px(18);
    // Con la ventana ancha, el logo grande de la página ya está al lado (pc.css: desde 1250).
    if (aviso.Visible || ClientSize.Width < Px(1250)) {
      g.InterpolationMode = InterpolationMode.HighQualityBicubic;
      using (var i = new Icon(Icon, lado, lado)) g.DrawIcon(i, new Rectangle(Px(16), (alto - lado) / 2, lado, lado));
      using (var f = new Font("Segoe UI Semibold", 12.7f * DeviceDpi / 96, GraphicsUnit.Pixel)) TextRenderer.DrawText(g, Text, f, new Rectangle(Px(42), 0, Px(200), alto), activa ? Estilo.TEXTO : Estilo.TEXTO3, TextFormatFlags.VerticalCenter | TextFormatFlags.Left | TextFormatFlags.SingleLine);
    }
    foreach (int b in new[] { MINIMIZAR, MAXIMIZAR, CERRAR }) {
      var r = Lugar(b); bool sobre = encima == b;
      if (sobre) Estilo.Pastilla(g, b == CERRAR ? Estilo.PELIGRO : apretado == b ? Estilo.LINEA : Estilo.GRIS, new RectangleF(r.X + Px(3), r.Y + Px(6), r.Width - Px(6), r.Height - Px(12)), Px(14));
      Dibujo(g, b, r.X + r.Width / 2f, r.Y + r.Height / 2f, sobre && b == CERRAR ? Estilo.SOBRE_PELIGRO : sobre || activa ? Estilo.TEXTO : Estilo.TEXTO3);
    }
  }
  void Dibujo(Graphics g, int boton, float x, float y, Color c) {
    float e = DeviceDpi / 96f, m = 4.5f * e;
    g.SmoothingMode = SmoothingMode.AntiAlias;
    using (var p = new Pen(c, 1.6f * e) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round }) {
      if (boton == MINIMIZAR) g.DrawLine(p, x - m, y, x + m, y);
      else if (boton == CERRAR) { g.DrawLine(p, x - m, y - m, x + m, y + m); g.DrawLine(p, x - m, y + m, x + m, y - m); }
      else if (WindowState != FormWindowState.Maximized) g.DrawRectangle(p, x - m, y - m, m * 2, m * 2);
      else {   // dos hojas: volver al tamaño de antes
        float d = 2.5f * e;
        g.DrawRectangle(p, x - m, y - m + d, m * 2 - d, m * 2 - d);
        g.DrawLines(p, new[] { new PointF(x - m + d, y - m), new PointF(x + m, y - m), new PointF(x + m, y + m - d) });
      }
    }
    g.SmoothingMode = SmoothingMode.Default;
  }

  // El servidor está arrancando. Casi siempre es un momento: la ventana queda lisa, y solo si tarda dice por qué.
  public void Esperar() {
    url = null;
    if (esperando) return;
    Poner("", "", null, false);
    esperando = true; tarda.Start();
  }
  // Qué le falló al servidor, en lugar de la página.
  public void Decir(string t, string d, bool conReintentar, bool conRegistro) {
    url = null;
    Poner(t, d, conReintentar ? Reintentar : null, conRegistro);
  }
  void Poner(string t, string d, Action reintento, bool conRegistro) {
    esperando = false; tarda.Stop();
    cargada = null; alReintentar = reintento;
    reintentar.Text = Textos.T("Reintentar", "Try again"); registro.Text = Textos.T("Ver el registro", "View the log"); navegador.Text = Textos.T("Abrir en el navegador", "Open in the browser");
    titulo.Text = t; detalle.Text = d;
    Ver(reintentar, reintento != null); Ver(registro, conRegistro); Ver(navegador, url != null);
    Acomodar();
    aviso.Visible = true; Invalidate();
    if (web != null) web.Visible = false;
  }
  public void Cargar(string u) {
    if (u == null || u == cargada) return;
    url = u;
    if (!Visible) return;   // escondida no se carga nada (despertaría la página): lo hace Traer
    if (web != null && web.CoreWebView2 != null) { cargada = u; web.CoreWebView2.Navigate(u); return; }
    Crear();
  }

  // Va a una sección de /pc. Si la página todavía no está, apenas cargue.
  public void Ir(string seccion) {
    ir = seccion;
    if (web == null || !web.Visible || cargada == null) return;
    ir = null;
    web.CoreWebView2.ExecuteScriptAsync("location.replace('#" + seccion + "')");
  }

  // ---------- WebView2 ----------
  // Se prepara mientras arranca el servidor. Si falla, se vuelve a probar al tener la dirección, y ahí se dice.
  public void Calentar() { Crear(); }
  async void Crear() {
    if (creando || terminando) return;
    creando = true;
    WebView2 w = null;
    bool falta = false;
    try {
      w = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = Estilo.FONDO, Visible = false };
      Controls.Add(w);
      await w.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null, Programa.DatosWeb));
      if (terminando) return;
      Preparar(w);
      web = w;
    } catch (Exception e) {
      if (terminando) return;
      falta = e is WebView2RuntimeNotFoundException;
      if (w != null) { Controls.Remove(w); w.Dispose(); }
      if (url != null) Poner(falta ? Textos.T("Falta WebView2", "WebView2 is missing") : Textos.T("No se pudo abrir la ventana", "Couldn’t open the window"),
        falta ? Textos.T("Es el componente de Windows que muestra esta ventana (Microsoft Edge WebView2 Runtime). Mientras tanto, podés usar el navegador.", "It’s the Windows component that shows this window (Microsoft Edge WebView2 Runtime). In the meantime, you can use the browser.") : e.Message, Crear, false);
      return;
    } finally { creando = false; }
    Cargar(url);
  }
  static readonly string[] MENU = { "undo", "redo", "cut", "copy", "paste", "selectAll", "copyLinkLocation" };
  void Preparar(WebView2 w) {
    var c = w.CoreWebView2; var s = c.Settings;
    s.AreDevToolsEnabled = Environment.GetEnvironmentVariable("DOCKIT_DEV") == "1";
    s.AreBrowserAcceleratorKeysEnabled = s.AreDevToolsEnabled;   // Ctrl+P, F5…: se necesitan libres para grabar atajos
    s.AreHostObjectsAllowed = false; s.IsWebMessageEnabled = false; s.IsStatusBarEnabled = false;
    s.IsGeneralAutofillEnabled = false; s.IsPasswordAutosaveEnabled = false;
    c.Profile.PreferredColorScheme = CoreWebView2PreferredColorScheme.Dark;
    // El menú del clic derecho, solo para copiar y pegar.
    c.ContextMenuRequested += (o, e) => {
      if (!s.AreDevToolsEnabled) for (int i = e.MenuItems.Count - 1; i >= 0; i--) if (Array.IndexOf(MENU, e.MenuItems[i].Name) < 0) e.MenuItems.RemoveAt(i);
      if (e.MenuItems.Count == 0) e.Handled = true;
    };
    // Acá solo se ve la página de la PC. Lo demás (el inicio de sesión de Spotify, un enlace) va al navegador.
    c.NavigationStarting += (o, e) => { if (!Propia(e.Uri)) { e.Cancel = true; Abrir(e.Uri); } };
    c.NewWindowRequested += (o, e) => { e.Handled = true; Abrir(e.Uri); };
    c.NavigationCompleted += (o, e) => {
      if (!e.IsSuccess) {   // cancelada: era un enlace que se abrió en el navegador
        if (e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled && url != null) Poner(Textos.T("No se pudo abrir la página", "Couldn’t open the page"), e.WebErrorStatus.ToString(), () => Cargar(url), true);
        return;
      }
      if (cargada != null) { esperando = false; tarda.Stop(); w.Visible = true; w.BringToFront(); aviso.Visible = false; Invalidate(); w.Focus(); if (ir != null) Ir(ir); }
    };
    c.ProcessFailed += (o, e) => {
      if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited) BeginInvoke(new Action(Rehacer));
      else if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) BeginInvoke(new Action(() => { if (web != null) web.CoreWebView2.Reload(); }));
    };
  }
  void Rehacer() {
    if (terminando || web == null) return;
    Controls.Remove(web); web.Dispose(); web = null; cargada = null;
    if (url != null) Crear();
  }
  bool Propia(string u) {
    Uri a, b;
    return url != null && Uri.TryCreate(u, UriKind.Absolute, out a) && Uri.TryCreate(url, UriKind.Absolute, out b) && a.Scheme == b.Scheme && a.Authority == b.Authority && a.AbsolutePath == b.AbsolutePath;
  }
  // Solo páginas web y el registro propio: nunca otro protocolo ni otro archivo.
  static void Abrir(string que) {
    Uri u;
    if (que != Servidor.Registro && !(Uri.TryCreate(que, UriKind.Absolute, out u) && (u.Scheme == "http" || u.Scheme == "https"))) return;
    try { Process.Start(new ProcessStartInfo(que) { UseShellExecute = true }); } catch (System.ComponentModel.Win32Exception) { /* sin navegador, o sin registro todavía */ }
  }

  // ---------- Mostrar y esconder ----------
  public void Traer() {
    if (web != null && web.CoreWebView2 != null) { try { web.CoreWebView2.Resume(); } catch (COMException) { /* se rehace sola */ } }
    Show();
    if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
    if (web != null && cargada != null) web.Visible = true;
    Cargar(url);
    Activate();
  }
  // Cerrar la ventana la esconde en la bandeja, con la página dormida; se sale desde el menú del ícono.
  protected override void OnFormClosing(FormClosingEventArgs e) {
    base.OnFormClosing(e);
    if (terminando || e.CloseReason == CloseReason.WindowsShutDown) return;
    e.Cancel = true;
    if (web != null) web.Visible = false;   // antes que la ventana: con ella ya oculta, WebView2 no se entera y la página sigue despierta
    Hide();
    Dormir();
    if (Escondida != null) Escondida();
  }
  async void Dormir() {
    if (web == null || web.CoreWebView2 == null) return;
    try {
      await web.CoreWebView2.TrySuspendAsync();
      if (Visible) Traer();   // se volvió a abrir mientras se dormía
    } catch (COMException) { /* no se pudo: sigue despierta */ } catch (InvalidOperationException) { /* se volvió a abrir */ }
  }
  public void Terminar() {
    terminando = true;
    tarda.Dispose();
    if (web != null) { web.Dispose(); web = null; }
    Close(); Dispose();
  }
}
