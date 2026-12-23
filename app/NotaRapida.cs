// La nota rápida: un papelito que se abre con un atajo desde cualquier programa (Alt + Shift + N, se cambia en /pc, Notas).
// Es de Windows y no la página: se abre al toque y no gasta nada mientras no se usa. Lo escrito lo guarda el servidor.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

// Escucha la combinación con cualquier programa adelante.
class Atajo : NativeWindow {
  [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr h, int id, int mods, int tecla);
  [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr h, int id);
  public event Action Tocado;
  public Atajo() { CreateHandle(new CreateParams()); }
  // Reemplaza a la anterior; con tecla 0, solo deja de escuchar. false si la tiene otro programa.
  public bool Poner(int mods, int tecla) {
    UnregisterHotKey(Handle, 1);
    return tecla == 0 || RegisterHotKey(Handle, 1, mods | 0x4000, tecla);   // MOD_NOREPEAT
  }
  public void Cerrar() { UnregisterHotKey(Handle, 1); DestroyHandle(); }
  protected override void WndProc(ref Message m) {
    if (m.Msg == 0x312 && Tocado != null) Tocado();   // WM_HOTKEY
    base.WndProc(ref m);
  }
}

// Un dibujo suelto en la pantalla, con los bordes suaves, por encima de todo y que no saca el foco de donde estaba.
class Capa : Form {
  [StructLayout(LayoutKind.Sequential)] struct Par { public int X, Y; public Par(int x, int y) { X = x; Y = y; } }
  [StructLayout(LayoutKind.Sequential, Pack = 1)] struct Mezcla { public byte Op, Flags, Alfa, Formato; }
  [DllImport("user32.dll")] static extern bool UpdateLayeredWindow(IntPtr h, IntPtr pantalla, ref Par lugar, ref Par medida, IntPtr dc, ref Par desde, int clave, ref Mezcla mezcla, int que);
  [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr h);
  [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
  [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
  [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
  [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc, IntPtr o);
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr o);

  public Capa() { FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; AutoScaleMode = AutoScaleMode.None; }
  protected override bool ShowWithoutActivation { get { return true; } }
  // WS_EX_LAYERED, NOACTIVATE, TOOLWINDOW (no aparece en Alt + Tab) y TOPMOST
  protected override CreateParams CreateParams { get { var c = base.CreateParams; c.ExStyle |= 0x80000 | 0x8000000 | 0x80 | 0x8; return c; } }
  protected override void OnDpiChanged(DpiChangedEventArgs e) { /* se vuelve a dibujar a su medida */ }

  public void Poner(int x, int y, int w, int h, Action<Graphics> dibujar) {
    using (var b = new Bitmap(w, h, PixelFormat.Format32bppPArgb)) {
      using (var g = Graphics.FromImage(b)) { g.SmoothingMode = SmoothingMode.AntiAlias; g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit; dibujar(g); }
      IntPtr pantalla = GetDC(IntPtr.Zero), dc = CreateCompatibleDC(pantalla), mapa = b.GetHbitmap(Color.FromArgb(0)), antes = SelectObject(dc, mapa);
      var lugar = new Par(x, y); var medida = new Par(w, h); var desde = new Par(0, 0);
      var mezcla = new Mezcla { Alfa = 255, Formato = 1 };
      UpdateLayeredWindow(Handle, pantalla, ref lugar, ref medida, dc, ref desde, 0, ref mezcla, 2);
      SelectObject(dc, antes); DeleteObject(mapa); DeleteDC(dc); ReleaseDC(IntPtr.Zero, pantalla);
    }
  }
  public static GraphicsPath Redondo(float x, float y, float w, float h, float r) {
    var p = new GraphicsPath(); float d = r * 2;
    p.AddArc(x, y, d, d, 180, 90); p.AddArc(x + w - d, y, d, d, 270, 90); p.AddArc(x + w - d, y + h - d, d, d, 0, 90); p.AddArc(x, y + h - d, d, d, 90, 90); p.CloseFigure();
    return p;
  }
  public static void Tilde(Graphics g, Color c, float x, float y, float lado) {
    float z = lado / 24;
    using (var p = new Pen(c, 2.7f * z) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round })
      g.DrawLines(p, new[] { new PointF(x + 5 * z, y + 12.5f * z), new PointF(x + 9.5f * z, y + 17 * z), new PointF(x + 19 * z, y + 7.5f * z) });
  }

  // «Pegada en la tablet», abajo a la derecha, por 4 segundos.
  static Capa cartel;
  public static void Cartel(string texto, Screen donde) {
    if (cartel != null) cartel.Close();
    var c = cartel = new Capa { Location = donde.WorkingArea.Location };
    var h = c.Handle;
    float e = c.DeviceDpi / 96f;
    using (var f = new Font("Segoe UI Semibold", 16 * e, GraphicsUnit.Pixel)) {
      int w = (int)(78 * e) + TextRenderer.MeasureText(texto, f, Size.Empty, TextFormatFlags.NoPadding).Width + (int)(10 * e), alto = (int)(64 * e);
      var a = donde.WorkingArea;
      c.Poner(a.Right - w - (int)(24 * e), a.Bottom - alto - (int)(22 * e), w, alto, g => {
        using (var p = Redondo(0, 0, w, alto, 20 * e)) using (var b = new SolidBrush(Color.FromArgb(34, 33, 39))) g.FillPath(b, p);
        using (var b = new SolidBrush(Estilo.PRIMARIO)) g.FillEllipse(b, 14 * e, 12 * e, 40 * e, 40 * e);
        Tilde(g, Estilo.SOBRE, 23 * e, 21 * e, 22 * e);
        using (var b = new SolidBrush(Estilo.TEXTO)) using (var s = new StringFormat(StringFormat.GenericTypographic) { LineAlignment = StringAlignment.Center, FormatFlags = StringFormatFlags.NoWrap }) g.DrawString(texto, f, b, new RectangleF(68 * e, 0, w, alto), s);
      });
    }
    c.Show();
    var t = new Timer { Interval = 4000 };
    t.Tick += delegate { t.Dispose(); c.Close(); };
    c.FormClosed += delegate { t.Dispose(); if (cartel == c) cartel = null; };
    t.Start();
  }
}

// Donde se escribe: con el texto de ayuda mientras está vacío, y con Ctrl + Retroceso y Ctrl + A, que Windows no trae.
class CajaNota : TextBox {
  public string Ayuda;
  public Color ColorAyuda;
  bool vacia = true;
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  void SinMargen() { if (IsHandleCreated) SendMessage(Handle, 0xD3, (IntPtr)3, IntPtr.Zero); }   // EM_SETMARGINS: Windows deja uno según la letra
  protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); SinMargen(); }
  protected override void OnFontChanged(EventArgs e) { base.OnFontChanged(e); SinMargen(); }
  protected override void OnTextChanged(EventArgs e) { base.OnTextChanged(e); if (vacia != (TextLength == 0)) { vacia = !vacia; Invalidate(); } }
  protected override bool ProcessCmdKey(ref Message m, Keys k) {
    if (k == (Keys.Control | Keys.A)) { SelectAll(); return true; }
    if (k != (Keys.Control | Keys.Back)) return base.ProcessCmdKey(ref m, k);
    if (SelectionLength == 0) {
      int fin = SelectionStart, i = fin; string t = Text;
      while (i > 0 && char.IsWhiteSpace(t[i - 1])) i--;
      while (i > 0 && !char.IsWhiteSpace(t[i - 1])) i--;
      Select(i, fin - i);
    }
    SelectedText = "";
    return true;
  }
  protected override void WndProc(ref Message m) {
    if (m.Msg == 0x302 && !ReadOnly) {   // WM_PASTE: los renglones que terminan solo en \n se verían todos seguidos
      string t = "";
      try { t = Clipboard.GetText(); } catch (ExternalException) { /* lo tiene otro programa */ }
      if (t.Replace("\r\n", "").IndexOf('\n') >= 0) {
        t = t.Replace("\r\n", "\n").Replace("\n", "\r\n");
        SelectedText = t.Substring(0, Math.Max(0, Math.Min(t.Length, MaxLength - TextLength + SelectionLength)));
        return;
      }
    }
    base.WndProc(ref m);
    if (m.Msg == 0xF && TextLength == 0 && Ayuda != null) using (var g = Graphics.FromHwnd(Handle)) TextRenderer.DrawText(g, Ayuda, Font, new Point(0, 0), ColorAyuda, BackColor, TextFormatFlags.NoPadding);   // WM_PAINT
  }
}

// Un color para elegir: círculo; el elegido, con las puntas menos redondas y su tilde.
class BotonColor : Button {
  public Color Papel, Tinta, Linea;
  public bool Si;
  protected override AccessibleObject CreateAccessibilityInstance() { return new Accesible(this); }
  class Accesible : ButtonBaseAccessibleObject {
    readonly BotonColor b;
    public Accesible(BotonColor b) : base(b) { this.b = b; }
    public override AccessibleStates State { get { return base.State | (b.Si ? AccessibleStates.Checked : 0); } }
  }
  protected override void OnPaint(PaintEventArgs e) {
    float z = Width / 38f, l = (Focused && ShowFocusCues ? 4 : 2) * z, r = (Si ? 12 : 19) * z;
    var g = e.Graphics;
    g.Clear(Parent.BackColor); g.SmoothingMode = SmoothingMode.AntiAlias;
    g.PixelOffsetMode = PixelOffsetMode.Half;
    using (var p = Capa.Redondo(0, 0, Width, Height, r)) using (var b = new SolidBrush(Linea)) g.FillPath(b, p);
    using (var p = Capa.Redondo(l, l, Width - 2 * l, Height - 2 * l, r - l)) using (var b = new SolidBrush(Papel)) g.FillPath(b, p);
    if (Si) Capa.Tilde(g, Tinta, 9 * z, 9 * z, 20 * z);
  }
}

// La ventanita. Son dos: el papel, que es una Capa, y encima esta, con lo que se escribe y se toca, del color del papel.
class NotaRapida : Form {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool ReleaseCapture();
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, IntPtr l);

  // Los de web/nucleo/notas.js: nombre, papel, doblez y tinta.
  static readonly string[] COLORES = { "amarillo", "rosa", "celeste", "verde", "violeta" };
  static readonly Color[,] C = {
    { H(0xffe07a), H(0xe0b93f), H(0x3d2f00) }, { H(0xffb8c9), H(0xe58ba2), H(0x4a1527) }, { H(0xa9d5ff), H(0x78aee0), H(0x0f3050) }, { H(0xb2e6b8), H(0x81c08a), H(0x143d1d) }, { H(0xc8bfff), H(0x9d92e0), H(0x2a2459) } };
  static Color H(int c) { return Color.FromArgb(255, Color.FromArgb(c)); }
  static string Nombre(int i) { return new[] { Textos.T("Amarillo", "Yellow"), Textos.T("Rosa", "Pink"), Textos.T("Celeste", "Light blue"), Textos.T("Verde", "Green"), Textos.T("Violeta", "Purple") }[i]; }

  // Lo que quedó sin pegar, para la próxima vez. El id acompaña al borrador: si se reintenta, no se pega dos veces.
  static string borrador = "", id = NuevoId();
  static int color;
  static string NuevoId() { return Guid.NewGuid().ToString("N").Substring(0, 16); }

  // Medidas del boceto: el papel, de 440 × 392 con la punta de abajo a la derecha doblada; esta ventana, adentro.
  const int W = 440, ALTO = 392, DOBLEZ = 56, MARGEN = 20, X = 20, Y = 34, ANCHO_D = 400, ALTO_D = 342;
  readonly Capa papel = new Capa();
  readonly CajaNota caja = new CajaNota { Multiline = true, AcceptsReturn = true, BorderStyle = BorderStyle.None, MaxLength = 500 };
  readonly BotonColor[] colores = new BotonColor[COLORES.Length];
  readonly Pastilla pegar = new Pastilla();
  readonly Label pie = new Label { TextAlign = ContentAlignment.MiddleLeft, UseMnemonic = false, LiveSetting = System.Windows.Forms.Automation.AutomationLiveSetting.Polite };
  readonly Func<string> url;
  readonly IntPtr previa;   // la ventana en la que se estaba, para volver
  readonly Screen pantalla;
  float e = 1;
  bool enviando, fallo;
  Font grande, chica, media;

  // url: la del servidor en este momento, o null si no está listo.
  public NotaRapida(Func<string> url) {
    this.url = url;
    previa = GetForegroundWindow();
    pantalla = previa == IntPtr.Zero ? Screen.PrimaryScreen : Screen.FromHandle(previa);
    FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; AutoScaleMode = AutoScaleMode.None;
    Text = caja.AccessibleName = Textos.T("Nota rápida", "Quick note");
    caja.Ayuda = Textos.T("Anotá algo…", "Write something…");
    caja.Text = borrador;
    caja.TextChanged += delegate { if (fallo) Decir(null); if (caja.TextLength == 0) id = NuevoId(); };   // vacía: lo que siga es otra nota
    Controls.Add(caja);
    for (int i = 0; i < colores.Length; i++) {
      int n = i;
      colores[i] = new BotonColor { Papel = C[i, 0], Tinta = C[i, 2], AccessibleName = Nombre(i), AccessibleRole = AccessibleRole.RadioButton };
      colores[i].Click += delegate { color = n; Pintar(); caja.Focus(); };
      Controls.Add(colores[i]);
    }
    pegar.Text = Textos.T("Pegar", "Stick it");
    pegar.Click += delegate { Mandar(); };
    Controls.Add(pegar); Controls.Add(pie);
    Decir(null);
    MouseDown += Arrastrar; pie.MouseDown += Arrastrar; papel.MouseDown += Arrastrar;
    Move += delegate { if (papel.Visible) Papel(); };
    Location = pantalla.WorkingArea.Location;   // nace en su pantalla, y con su escala
  }
  // WS_EX_TOOLWINDOW (no aparece en Alt + Tab) y TOPMOST
  protected override CreateParams CreateParams { get { var c = base.CreateParams; c.ExStyle |= 0x80 | 0x8; return c; } }

  public void Abrir() {
    var h = Handle;
    e = DeviceDpi / 96f;
    var a = pantalla.WorkingArea;
    Location = new Point(a.X + (a.Width - Px(W)) / 2 + Px(X), a.Y + (a.Height - Px(ALTO)) / 2 + Px(Y));
    Acomodar();
    Papel(); papel.Show();
    Owner = papel;   // así queda siempre encima
    Show(); Activate();
    caja.Focus(); caja.Select(caja.TextLength, 0);
  }
  // Dockit se está cerrando: no se espera a nada.
  public void Terminar() { enviando = false; Close(); }
  // El atajo con la nota abierta: la trae, o si ya se está escribiendo en ella, la cierra.
  public void Alternar() { if (ContainsFocus) Close(); else { Activate(); caja.Focus(); } }

  int Px(float n) { return (int)Math.Round(n * e); }
  protected override void OnDpiChanged(DpiChangedEventArgs d) { e = d.DeviceDpiNew / 96f; Acomodar(); if (papel.Visible) Papel(); }   // se la llevó a otra pantalla
  void Acomodar() {
    var antes = new[] { grande, chica, media };
    grande = new Font("Segoe UI Semibold", 28 * e, GraphicsUnit.Pixel); chica = new Font("Segoe UI Semibold", 14 * e, GraphicsUnit.Pixel); media = new Font("Segoe UI Semibold", 16 * e, GraphicsUnit.Pixel);
    Size = new Size(Px(ANCHO_D), Px(ALTO_D));
    var r = new Region(new Rectangle(0, 0, Px(ANCHO_D), Px(ALTO_D)));
    r.Exclude(new Rectangle(Px(W - DOBLEZ - X - 4), Px(ALTO - DOBLEZ - Y - 4), Px(DOBLEZ + 8), Px(DOBLEZ + 8)));   // la punta doblada
    Region = r;
    caja.Font = grande; caja.SetBounds(Px(30 - X), Px(40 - Y), Px(380), Px(226));
    for (int i = 0; i < colores.Length; i++) colores[i].SetBounds(Px(26 - X + i * 44), Px(ALTO - 62 - 38 - Y), Px(38), Px(38));
    pegar.Font = media;
    int w = TextRenderer.MeasureText(pegar.Text, media, Size.Empty, TextFormatFlags.NoPadding).Width + Px(48);
    pegar.SetBounds(Px(W - 26 - X) - w, Px(ALTO - 62 - 44 - Y), w, Px(44));
    pie.Font = chica; pie.SetBounds(Px(27 - X), Px(334 - Y), Px(350), Px(40));
    foreach (var f in antes) if (f != null) f.Dispose();
    Pintar();
  }
  void Pintar() {
    Color p = C[color, 0], t = C[color, 2];
    BackColor = caja.BackColor = pie.BackColor = p;
    caja.ForeColor = pie.ForeColor = pegar.BackColor = pegar.Aro = t; pegar.ForeColor = p;
    caja.ColorAyuda = Color.FromArgb((t.R * 11 + p.R * 9) / 20, (t.G * 11 + p.G * 9) / 20, (t.B * 11 + p.B * 9) / 20);
    for (int i = 0; i < colores.Length; i++) { colores[i].Si = i == color; colores[i].Linea = t; }
    Invalidate(true);
    if (papel.Visible) Papel();
  }
  void Papel() {
    papel.Poner(Left - Px(X + MARGEN), Top - Px(Y + MARGEN), Px(W + 2 * MARGEN), Px(ALTO + 2 * MARGEN), g => {
      g.ScaleTransform(e, e); g.TranslateTransform(MARGEN, MARGEN);
      using (var p = new GraphicsPath()) using (var d = new GraphicsPath()) using (var borde = new Pen(H(0x1b1b1f), 6) { LineJoin = LineJoin.Round }) using (var hoja = new SolidBrush(C[color, 0])) using (var doblez = new SolidBrush(C[color, 1])) using (var cinta = new SolidBrush(H(0xefe6cf))) using (var c = Capa.Redondo(165, -14, 110, 32, 3)) {
        p.AddArc(0, 0, 36, 36, 180, 90); p.AddArc(W - 36, 0, 36, 36, 270, 90); p.AddLine(W, ALTO - DOBLEZ, W - DOBLEZ, ALTO); p.AddArc(0, ALTO - 36, 36, 36, 90, 90); p.CloseFigure();
        d.AddLine(W, ALTO - DOBLEZ, W - DOBLEZ + 16, ALTO - DOBLEZ); d.AddArc(W - DOBLEZ, ALTO - DOBLEZ, 32, 32, 270, -90); d.AddLine(W - DOBLEZ, ALTO - DOBLEZ + 16, W - DOBLEZ, ALTO); d.CloseFigure();
        g.DrawPath(borde, p); g.FillPath(hoja, p); g.FillPath(doblez, d); g.FillPath(cinta, c);
      }
    });
  }
  void Arrastrar(object s, MouseEventArgs m) { if (m.Button != MouseButtons.Left) return; Activate(); ReleaseCapture(); SendMessage(Handle, 0xA1, (IntPtr)2, IntPtr.Zero); }   // como si fuera la barra de título
  protected override void WndProc(ref Message m) {
    if (m.Msg == 0x112 && (m.WParam.ToInt64() & 0xFFF0) == 0xF100) return;   // soltar el Alt del atajo no abre ningún menú
    base.WndProc(ref m);
  }

  // Lo de abajo: cómo se usa, o qué pasó.
  void Decir(string problema) {
    fallo = problema != null;
    pie.Text = problema ?? Textos.T("Enter la pega · Esc la cierra · con «-» es una lista", "Enter sticks it · Esc closes · “-” makes a list");
    if (fallo) pie.AccessibilityObject.RaiseLiveRegionChanged();   // para el lector de pantalla
  }
  bool EsLista() { return caja.Text.TrimStart().StartsWith("-", StringComparison.Ordinal); }
  protected override bool ProcessCmdKey(ref Message m, Keys k) {
    if (k == Keys.Escape) { Close(); return true; }
    if (k == Keys.Enter && caja.Focused) {
      // En una lista, Enter pasa a la tarea que sigue; con la última vacía, la pega.
      if (EsLista() && !System.Text.RegularExpressions.Regex.IsMatch(caja.Text, @"(\A|\n)[ \t]*-\s*\z")) { if (caja.TextLength + 4 <= caja.MaxLength) caja.SelectedText = "\r\n- "; } else Mandar();
      return true;
    }
    return base.ProcessCmdKey(ref m, k);
  }

  async void Mandar() {
    string t = caja.Text, u = url(), suId = id;
    if (enviando) return;
    if (t.Trim(' ', '\t', '\r', '\n', '-').Length == 0) { caja.Focus(); return; }
    if (u == null) { Decir(Textos.T("Dockit todavía no está listo. Probá en un momento.", "Dockit isn’t ready yet. Try again in a moment.")); return; }
    var datos = new Dictionary<string, object> { { "id", suId }, { "t", t }, { "c", COLORES[color] } };
    enviando = true; caja.ReadOnly = true;   // hasta que conteste no se escribe ni se cierra (OnFormClosing)
    var r = await Task.Run(() => Pedir(new Uri(new Uri(u), "/api/notas/rapida"), datos));
    enviando = false;
    if (!IsDisposed) caja.ReadOnly = false;
    object v;
    if (r != null && r.ContainsKey("ok")) {
      if (id == suId) { id = NuevoId(); if (borrador == t) borrador = ""; }
      bool tablet = r.TryGetValue("tablet", out v) && v is bool && (bool)v;
      if (!IsDisposed) { if (caja.Text == t) caja.Text = ""; Close(); }
      Capa.Cartel(tablet ? Textos.T("Pegada en la tablet", "Stuck on the tablet") : Textos.T("Nota pegada", "Note added"), pantalla);
    } else if (!IsDisposed) {
      Decir(r != null && r.TryGetValue("reason", out v) && v is string ? (string)v : Textos.T("No se pudo pegar. Probá de nuevo.", "Couldn’t add it. Try again."));
      caja.Focus();
    }
  }
  // Lo que contestó el servidor, también si fue un error; null si no contestó.
  static Dictionary<string, object> Pedir(Uri u, object datos) {
    try {
      var q = (HttpWebRequest)WebRequest.Create(u);
      q.Method = "POST"; q.ContentType = "application/json"; q.Proxy = null; q.Timeout = q.ReadWriteTimeout = 5000; q.KeepAlive = false; q.ServicePoint.Expect100Continue = false;
      q.Headers["X-Dockit"] = "1";
      var b = Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(datos));
      using (var s = q.GetRequestStream()) s.Write(b, 0, b.Length);
      WebResponse r;
      try { r = q.GetResponse(); } catch (WebException e) { if (e.Response == null) return null; r = e.Response; }
      using (r) using (var l = new StreamReader(r.GetResponseStream(), Encoding.UTF8)) return new JavaScriptSerializer { MaxJsonLength = 16777216 }.Deserialize<Dictionary<string, object>>(l.ReadToEnd());
    } catch (WebException) { return null; } catch (IOException) { return null; } catch (ArgumentException) { return null; } catch (InvalidOperationException) { return null; }
  }
  // Al cerrarla se vuelve a la ventana de antes, y lo que no se pegó queda para la próxima.
  protected override void OnFormClosing(FormClosingEventArgs a) {
    base.OnFormClosing(a);
    if (enviando && a.CloseReason == CloseReason.UserClosing) { a.Cancel = true; return; }
    borrador = caja.Text;
    if (ContainsFocus && previa != IntPtr.Zero) SetForegroundWindow(previa);
  }
  protected override void OnFormClosed(FormClosedEventArgs a) {
    base.OnFormClosed(a);
    Owner = null;
    papel.Close();
    foreach (var f in new[] { grande, chica, media }) if (f != null) f.Dispose();
  }
}
