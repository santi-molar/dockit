// El ícono automático de un acceso (apps.js): de un .exe, un acceso directo o una imagen, un PNG de 128 × 128 y su color de fondo.
// Lo compila silueta.ps1 (C# 5). En orden: si es de un solo color sobre transparente, su silueta en blanco; si es un dibujo sobre un fondo
// liso, el dibujo en blanco sobre ese color; si no se separan bien, el original, a color. Cambió algo de acá: cambiar ESTILO en apps.js.
using System; using System.Collections.Generic; using System.IO; using System.Drawing; using System.Drawing.Drawing2D; using System.Drawing.Imaging; using System.Runtime.InteropServices;

public static class SdSilueta {
  [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellItemImageFactory { [PreserveSig] int GetImage(Tam size, int flags, out IntPtr phbm); }
  [StructLayout(LayoutKind.Sequential)] struct Tam { public int cx; public int cy; }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
  static extern void SHCreateItemFromParsingName(string path, IntPtr pbc, [MarshalAs(UnmanagedType.LPStruct)] Guid riid, [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory ppv);
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr h);

  static int[] Pixeles(Bitmap b) {
    int w = b.Width, h = b.Height; int[] px = new int[w * h];
    BitmapData d = b.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
    try { for (int y = 0; y < h; y++) Marshal.Copy(new IntPtr(d.Scan0.ToInt64() + (long)y * d.Stride), px, y * w, w); } finally { b.UnlockBits(d); }
    return px;
  }
  static Bitmap DePixeles(int[] px, int w, int h) {
    Bitmap r = new Bitmap(w, h, PixelFormat.Format32bppArgb);
    BitmapData d = r.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
    try { for (int y = 0; y < h; y++) Marshal.Copy(px, y * w, new IntPtr(d.Scan0.ToInt64() + (long)y * d.Stride), w); } finally { r.UnlockBits(d); }
    return r;
  }
  // El HBITMAP del shell trae alfa; FromHbitmap lo pierde, así que se copian los bytes crudos.
  public static Bitmap DeShell(string ruta, int lado) {
    IShellItemImageFactory f; SHCreateItemFromParsingName(ruta, IntPtr.Zero, typeof(IShellItemImageFactory).GUID, out f);
    Tam t; t.cx = lado; t.cy = lado; IntPtr hb;
    if (f.GetImage(t, 4 | 1, out hb) != 0 || hb == IntPtr.Zero) return null;
    try {
      using (Bitmap b = Image.FromHbitmap(hb)) {
        if (Image.GetPixelFormatSize(b.PixelFormat) < 32) return null;
        BitmapData d = b.LockBits(new Rectangle(0, 0, b.Width, b.Height), ImageLockMode.ReadOnly, b.PixelFormat);
        try { using (Bitmap a = new Bitmap(d.Width, d.Height, d.Stride, PixelFormat.Format32bppArgb, d.Scan0)) {
          int[] px = Pixeles(a);
          for (int i = 0; i < px.Length; i++) if (((px[i] >> 24) & 255) != 0) return DePixeles(px, a.Width, a.Height);
          return null;
        } } finally { b.UnlockBits(d); }
      }
    } finally { DeleteObject(hb); }
  }
  public static Bitmap DeArchivo(string ruta) {
    byte[] b = File.ReadAllBytes(ruta);
    if (b.Length > 4 && b[0] == 0 && b[1] == 0 && b[2] == 1 && b[3] == 0) {
      try { using (MemoryStream ms = new MemoryStream(b)) using (Icon i = new Icon(ms, 256, 256)) return i.ToBitmap(); } catch (Exception) { }
    }
    using (MemoryStream ms = new MemoryStream(b)) using (Image im = Image.FromStream(ms)) return new Bitmap(im);
  }

  const int N = 128, T = N * N;
  class Grupo { public double n; public double[] c; }
  delegate bool Cual(int k);

  static double Dist(double[] a, double[] b) { double x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2]; return Math.Sqrt(x * x + y * y + z * z); }
  static double[] Color3(int p) { return new double[] { (p >> 16) & 255, (p >> 8) & 255, p & 255 }; }
  static double Lineal(double v) { v /= 255; return v <= .03928 ? v / 12.92 : Math.Pow((v + .055) / 1.055, 2.4); }
  static double Luz(double[] c) { return Lineal(c[0]) * .2126 + Lineal(c[1]) * .7152 + Lineal(c[2]) * .0722; }
  // Hasta que el blanco se lea encima.
  static double[] Bajar(double[] c) { for (int i = 0; i < 14 && Luz(c) > .3; i++) c = new double[] { c[0] * .88, c[1] * .88, c[2] * .88 }; return c; }
  static string Hex(double[] c) { return String.Format("#{0:x2}{1:x2}{2:x2}", Byte(c[0]), Byte(c[1]), Byte(c[2])); }
  static int Byte(double v) { return Math.Max(0, Math.Min(255, (int)Math.Floor(v + .5))); }

  // Los colores de lo que cumple cual, juntando los parecidos; del que más tiene al que menos. n: cuántos puntos son.
  static List<Grupo> Grupos(int[] px, bool[] s, Cual cual, out int n) {
    Dictionary<int, double[]> h = new Dictionary<int, double[]>(); n = 0;
    for (int k = 0; k < T; k++) if (s[k] && cual(k)) {
      double[] c = Color3(px[k]), z; int q = ((int)c[0] >> 5) << 10 | ((int)c[1] >> 5) << 5 | (int)c[2] >> 5; n++;
      if (!h.TryGetValue(q, out z)) h[q] = z = new double[4];
      z[0]++; z[1] += c[0]; z[2] += c[1]; z[3] += c[2];
    }
    List<double[]> l = new List<double[]>(h.Values); l.Sort(delegate(double[] a, double[] b) { return b[0].CompareTo(a[0]); });
    List<Grupo> r = new List<Grupo>();
    foreach (double[] z in l) {
      double[] c = new double[] { z[1] / z[0], z[2] / z[0], z[3] / z[0] };
      Grupo e = r.Find(delegate(Grupo q) { return Dist(q.c, c) < 48; });
      if (e == null) { r.Add(new Grupo { n = z[0], c = c }); continue; }
      for (int i = 0; i < 3; i++) e.c[i] = (e.c[i] * e.n + c[i] * z[0]) / (e.n + z[0]);
      e.n += z[0];
    }
    r.Sort(delegate(Grupo a, Grupo b) { return b.n.CompareTo(a.n); });
    return r;
  }
  // El rectángulo x0, y0, w, h de src, centrado y entero en un cuadrado de 128 con ese margen.
  static Bitmap Encuadrar(Bitmap src, int x0, int y0, int w, int h, int margen) {
    Bitmap r = new Bitmap(N, N, PixelFormat.Format32bppArgb); double e = (N - 2.0 * margen) / Math.Max(w, h);
    int dw = Math.Max(1, (int)Math.Round(w * e)), dh = Math.Max(1, (int)Math.Round(h * e));
    using (Graphics g = Graphics.FromImage(r)) using (ImageAttributes ia = new ImageAttributes()) {
      g.Clear(Color.Transparent); g.InterpolationMode = InterpolationMode.HighQualityBicubic;
      g.PixelOffsetMode = PixelOffsetMode.HighQuality; g.CompositingQuality = CompositingQuality.HighQuality;
      ia.SetWrapMode(WrapMode.TileFlipXY);
      g.DrawImage(src, new Rectangle((N - dw) / 2, (N - dh) / 2, dw, dh), x0, y0, w, h, GraphicsUnit.Pixel, ia);
    }
    return r;
  }
  // El dibujo, en blanco. false: no quedó nada.
  static bool Guardar(double[] alfa, string dst) {
    int x0 = N, y0 = N, x1 = -1, y1 = -1; int[] px = new int[T];
    for (int k = 0; k < T; k++) {
      px[k] = Byte(alfa[k] * 255) << 24 | 0xffffff;
      if (alfa[k] > .4) { int x = k % N, y = k / N; x0 = Math.Min(x0, x); x1 = Math.Max(x1, x); y0 = Math.Min(y0, y); y1 = Math.Max(y1, y); }
    }
    if (x1 < 0) return false;
    using (Bitmap b = DePixeles(px, N, N)) using (Bitmap r = Encuadrar(b, x0, y0, x1 - x0 + 1, y1 - y0 + 1, 5)) r.Save(dst, ImageFormat.Png);
    return true;
  }
  static void Fondo(string dst, string c) { File.WriteAllText(dst + ".color", c); }

  // 0: quedó el PNG en dst y, en dst + ".color", el fondo (con « color» atrás si es el original, y el color que manda en él); 4: la imagen está vacía.
  public static int Procesar(Bitmap src, string dst) {
    int w = src.Width, h = src.Height, x0 = w, y0 = h, x1 = -1, y1 = -1, x, y, k, n; if (w < 1 || h < 1) return 4;
    int[] px = Pixeles(src); int marco = Marco(px, w, h) ? 8 : 0;
    for (y = marco; y < h - marco; y++) for (x = marco; x < w - marco; x++) if (((px[y * w + x] >> 24) & 255) > 60) { x0 = Math.Min(x0, x); x1 = Math.Max(x1, x); y0 = Math.Min(y0, y); y1 = Math.Max(y1, y); }
    if (x1 < 0) return 4;
    using (Bitmap color = Encuadrar(src, x0, y0, x1 - x0 + 1, y1 - y0 + 1, 0)) {
      px = Pixeles(color);
      bool[] s = new bool[T]; double area = 0, maciza = 0;
      for (k = 0; k < T; k++) if (((px[k] >> 24) & 255) > 160) { s[k] = true; area++; }
      int[] p = Profundidad(s);
      for (k = 0; k < T; k++) if (p[k] > N * .14) maciza++;
      if (area > 0 && maciza / area > .3 && area / T > .45) { if (Simbolo(px, s, p, area, dst)) return 0; }
      else if (area > 0) {
        List<Grupo> g = Grupos(px, s, delegate(int i) { return true; }, out n);
        if (g[0].n / n > .72) {
          double[] alfa = new double[T]; for (k = 0; k < T; k++) alfa[k] = ((px[k] >> 24) & 255) / 255.0;
          if (Guardar(alfa, dst)) { Fondo(dst, Hex(Bajar(g[0].c))); return 0; }
        }
      }
      color.Save(dst, ImageFormat.Png);
      Fondo(dst, "#26252b color" + (area > 0 ? " " + Hex(Bajar(Manda(Grupos(px, s, delegate(int i) { return true; }, out n), n))) : ""));   // no el #2a2a2e de los que todavía no tienen color
      return 0;
    }
  }
  // El color que manda en un ícono que va entero, para la inicial de los avisos: el vivo que más tiene; si casi no hay, el que más tiene.
  static double[] Manda(List<Grupo> g, int n) {
    Grupo v = g.Find(delegate(Grupo q) { return q.n / n > .08 && Math.Max(q.c[0], Math.Max(q.c[1], q.c[2])) - Math.Min(q.c[0], Math.Min(q.c[1], q.c[2])) > 60; });
    return (v ?? g[0]).c;
  }
  // Windows les pone un marco gris fino a los íconos chicos, con el dibujo suelto en el medio.
  static bool Marco(int[] px, int w, int h) {
    if (w < 200 || h < 200) return false;
    double n = 0, t = 0, b = 0;
    for (int y = 8; y < 20; y++) for (int x = 20; x < w - 20; x++) { t++; if (((px[y * w + x] >> 24) & 255) > 60) n++; }
    for (int x = 0; x < w; x++) for (int y = 0; y < 5; y++) if (((px[y * w + x] >> 24) & 255) > 8) { b++; break; }
    return n / t < .02 && b / w > .8;
  }
  // A cuántos puntos está cada uno del borde de la forma.
  static int[] Profundidad(bool[] s) {
    int[] p = new int[T]; int x, y, k;
    for (y = 0; y < N; y++) for (x = 0; x < N; x++) { k = y * N + x; p[k] = s[k] ? 1 + Math.Min(x > 0 ? p[k - 1] : 0, y > 0 ? p[k - N] : 0) : 0; }
    for (y = N - 1; y >= 0; y--) for (x = N - 1; x >= 0; x--) { k = y * N + x; if (s[k]) p[k] = Math.Min(p[k], 1 + Math.Min(x < N - 1 ? p[k + 1] : 0, y < N - 1 ? p[k + N] : 0)); }
    return p;
  }
  // Una forma maciza: el color que manda cerca del borde es el fondo, y lo que se diferencia, el dibujo. false: no se separan bien.
  static bool Simbolo(int[] px, bool[] s, int[] p, double area, string dst) {
    int n, m, k; List<Grupo> anillo = Grupos(px, s, delegate(int i) { return p[i] > N * .045 && p[i] < N * .13; }, out n), g;
    if (anillo.Count == 0 || anillo[0].n / n <= .5) return false;
    double[] f = anillo[0].c;
    g = Grupos(px, s, delegate(int i) { return p[i] > N * .045; }, out m).FindAll(delegate(Grupo q) { return Dist(q.c, f) > 90; });
    if (g.Count == 0 || g[0].n / area <= .035) return false;
    double[] t = g[0].c, v = new double[] { t[0] - f[0], t[1] - f[1], t[2] - f[2] }, alfa = new double[T];
    double v2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2], raro = 0, cubre = 0, medio = 0;
    for (k = 0; k < T; k++) if (s[k] && p[k] > N * .045) {
      double[] c = Color3(px[k]); double q = ((c[0] - f[0]) * v[0] + (c[1] - f[1]) * v[1] + (c[2] - f[2]) * v[2]) / v2, e = Math.Max(0, Math.Min(1, q));
      if (Dist(c, new double[] { f[0] + v[0] * e, f[1] + v[1] * e, f[2] + v[2] * e }) > 62) raro++;   // ni fondo ni dibujo: otro color
      double a = alfa[k] = Math.Max(0, Math.Min(1, (e - .25) / .5));
      if (a > .5) cubre++;
      if (a > .2 && a < .8) medio++;
    }
    if (raro / m >= .1 || cubre / m <= .04 || cubre / m >= .62 || medio / m >= .13) return false;
    if (!Guardar(alfa, dst)) return false;
    bool vivo = Math.Max(t[0], Math.Max(t[1], t[2])) - Math.Min(t[0], Math.Min(t[1], t[2])) > 60;
    // Fondo casi negro con un dibujo de color, o fondo claro con un dibujo más oscuro: va el color del dibujo.
    Fondo(dst, Hex(Bajar((Luz(f) < .02 && vivo) || (Luz(f) > .3 && Luz(t) < Luz(f)) ? t : f)));
    return true;
  }
}
