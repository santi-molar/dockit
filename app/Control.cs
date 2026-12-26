// «Control desde la tablet», arriba a la derecha mientras un dispositivo maneja la PC, con el botón Cortar. Se puede correr
// arrastrándolo. No toma el foco: la ventana que se está usando no se entera.
using System;
using System.Drawing;
using System.Drawing.Text;
using System.Windows.Forms;

class AvisoControl : Capa {
  public event Action Cortar;
  readonly string texto;
  Rectangle boton;
  Point agarre, donde;
  bool encima, apretado, arrastra;
  static Point? lugar;   // a donde se corrió, hasta cerrar Dockit

  public AvisoControl(string equipo) {
    texto = equipo == "celular" ? Textos.T("Control desde el celular", "Controlled from the phone") : Textos.T("Control desde la tablet", "Controlled from the tablet");
    Text = texto; AccessibleRole = AccessibleRole.Alert;
    Location = lugar ?? Screen.PrimaryScreen.WorkingArea.Location;   // el tamaño depende de la pantalla en la que está
    var h = Handle;
    Dibujar();
  }
  void Dibujar() {
    float e = DeviceDpi / 96f;
    string cortar = Textos.T("Cortar", "Stop");
    using (var f = new Font("Segoe UI", 14 * e, GraphicsUnit.Pixel)) using (var fb = new Font("Segoe UI Semibold", 14 * e, GraphicsUnit.Pixel)) {
      int w1 = TextRenderer.MeasureText(texto, f, Size.Empty, TextFormatFlags.NoPadding).Width + (int)(4 * e), w2 = TextRenderer.MeasureText(cortar, fb, Size.Empty, TextFormatFlags.NoPadding).Width + (int)(30 * e);
      int x = (int)(32 * e), alto = (int)(42 * e), w = x + w1 + (int)(12 * e) + w2 + (int)(5 * e);
      boton = new Rectangle(w - w2 - (int)(5 * e), (int)(5 * e), w2, alto - 2 * (int)(5 * e));
      var a = Screen.PrimaryScreen.WorkingArea;
      donde = lugar.HasValue ? Entero(lugar.Value, w, alto) : new Point(a.Right - w - (int)(12 * e), a.Top + (int)(12 * e));
      Poner(donde.X, donde.Y, w, alto, g => {
        g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
        Estilo.Pastilla(g, Estilo.LINEA, new RectangleF(0, 0, w, alto), alto);
        Estilo.Pastilla(g, Estilo.GRIS3, new RectangleF(e, e, w - 2 * e, alto - 2 * e), alto);
        using (var b = new SolidBrush(Color.FromArgb(52, 211, 153))) g.FillEllipse(b, 15 * e, (alto - 8 * e) / 2, 8 * e, 8 * e);
        Estilo.Pastilla(g, encima ? ControlPaint.Light(Estilo.PELIGRO, .15f) : Estilo.PELIGRO, boton, boton.Height);
        using (var s = new StringFormat(StringFormat.GenericTypographic) { LineAlignment = StringAlignment.Center, FormatFlags = StringFormatFlags.NoWrap }) {
          using (var b = new SolidBrush(Estilo.TEXTO)) g.DrawString(texto, f, b, new RectangleF(x, 0, w1 + 10 * e, alto), s);
          s.Alignment = StringAlignment.Center;
          using (var b = new SolidBrush(Estilo.SOBRE_PELIGRO)) g.DrawString(cortar, fb, b, boton, s);
        }
      });
    }
  }
  // Siempre a la vista: si queda afuera, no hay cómo cortar.
  static Point Entero(Point p, int w, int alto) {
    var a = Screen.FromRectangle(new Rectangle(p.X, p.Y, w, alto)).WorkingArea;
    return new Point(Math.Max(a.Left, Math.Min(p.X, a.Right - w)), Math.Max(a.Top, Math.Min(p.Y, a.Bottom - alto)));
  }
  protected override void WndProc(ref Message m) {
    if (m.Msg == 0x21) { m.Result = (IntPtr)3; return; }   // WM_MOUSEACTIVATE: MA_NOACTIVATE
    base.WndProc(ref m);
  }
  void Marcar(bool si) { if (si != encima) { encima = si; Cursor = si ? Cursors.Hand : Cursors.Default; Dibujar(); } }
  protected override void OnMouseDown(MouseEventArgs e) {
    if (e.Button != MouseButtons.Left) return;
    apretado = boton.Contains(e.Location); arrastra = !apretado; agarre = e.Location;
  }
  protected override void OnMouseMove(MouseEventArgs e) {
    if (arrastra) {
      donde = Entero(new Point(Cursor.Position.X - agarre.X, Cursor.Position.Y - agarre.Y), Width, Height);
      lugar = donde; Location = donde;
    } else Marcar(boton.Contains(e.Location));
  }
  protected override void OnMouseLeave(EventArgs e) { Marcar(false); }
  protected override void OnMouseUp(MouseEventArgs e) {
    bool si = apretado && boton.Contains(e.Location);
    if (arrastra) Dibujar();   // pudo pasar a una pantalla con otra escala
    apretado = arrastra = false;
    if (si && Cortar != null) Cortar();
  }
}
