// Ayudante de Windows para Dockit: sesión multimedia (SMTC) y notificaciones, por WinRT, sin claves ni internet.
// Lo compila el servidor con el csc de .NET Framework 4.8 que trae Windows (compilar.js), así no se distribuye un .exe.
// Protocolo: una línea JSON por pedido en stdin ({"id":1,"op":"estado"}) y una por respuesta en stdout, con el mismo id.
// Operaciones:
//   estado            sesión actual: app, título, artista, álbum, sonando, posición y duración (ms), qué controles
//                     admite y una clave de la tapa (cambia con la canción).
//   tapa              la tapa de la sesión actual en base64.
//   accion a=toggle|play|pause|next|prev|seek (pos en ms para seek).
//   notif             notificaciones de Windows que están en el centro de actividades (solo toasts).
//   logo app=AUMID    ícono de esa app (para el aviso), en base64, y su color dominante (para Docki).
// C# 5: el csc de .NET Framework no admite nada más nuevo. Los pedidos se atienden de a uno, en orden.
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Windows.Foundation;
using Windows.Media.Control;
using Windows.Storage.Streams;
using Windows.UI.Notifications;
using Windows.UI.Notifications.Management;

class Ayudante {
  // IAsyncOperation -> Task sin System.Runtime.WindowsRuntime (el csc de .NET Framework no une los tipos de WinRT con await).
  static Task<T> W<T>(IAsyncOperation<T> op) {
    var tcs = new TaskCompletionSource<T>();
    op.Completed = (o, e) => { if (e == AsyncStatus.Completed) tcs.SetResult(o.GetResults()); else tcs.SetException(o.ErrorCode ?? new Exception(e.ToString())); };
    return tcs.Task;
  }
  static Task<T> W<T, P>(IAsyncOperationWithProgress<T, P> op) {
    var tcs = new TaskCompletionSource<T>();
    op.Completed = (o, e) => { if (e == AsyncStatus.Completed) tcs.SetResult(o.GetResults()); else tcs.SetException(o.ErrorCode ?? new Exception(e.ToString())); };
    return tcs.Task;
  }
  static T R<T>(IAsyncOperation<T> op) { return W(op).GetAwaiter().GetResult(); }

  static GlobalSystemMediaTransportControlsSessionManager gestor;
  static UserNotificationListener oyente;
  static string acceso;
  static readonly long EPOCA = new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc).Ticks;

  static int Main() {
    Console.OutputEncoding = new UTF8Encoding(false);
    var entrada = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
    Console.WriteLine("{\"ready\":true}");
    string linea;
    while ((linea = entrada.ReadLine()) != null) {
      long id = Num(linea, "id");
      string op = Txt(linea, "op"), r;
      try {
        if (op == "estado") r = Estado();
        else if (op == "tapa") r = Tapa();
        else if (op == "accion") r = Accion(Txt(linea, "a"), Num(linea, "pos"));
        else if (op == "notif") r = Notif();
        else if (op == "logo") r = Logo(Txt(linea, "app"));
        else r = "\"ok\":false,\"error\":\"op desconocida\"";
      } catch (Exception e) {
        r = "\"ok\":false,\"error\":" + J(e.GetType().Name + ": " + e.Message);
      }
      Console.WriteLine("{\"id\":" + id + "," + r + "}");
    }
    return 0;
  }

  // ---------- Sesión multimedia ----------
  // La sesión actual de Windows; si está en pausa y hay otra sonando, esa (por ejemplo, un video en pausa y música).
  static GlobalSystemMediaTransportControlsSession Sesion() {
    if (gestor == null) gestor = R(GlobalSystemMediaTransportControlsSessionManager.RequestAsync());
    var actual = gestor.GetCurrentSession();
    if (actual != null && Sonando(actual)) return actual;
    foreach (var s in gestor.GetSessions()) if (Sonando(s)) return s;
    return actual;
  }
  static bool Sonando(GlobalSystemMediaTransportControlsSession s) {
    var i = s.GetPlaybackInfo();
    return i != null && i.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
  }
  static string Estado() {
    var s = Sesion();
    if (s == null) return "\"ok\":true,\"hay\":false";
    var p = R(s.TryGetMediaPropertiesAsync());
    var i = s.GetPlaybackInfo();
    var l = s.GetTimelineProperties();
    bool sonando = i.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
    double pos = l.Position.TotalMilliseconds, dur = (l.EndTime - l.StartTime).TotalMilliseconds;
    // La posición es la de la última actualización de la app: sonando, se suma lo que pasó desde entonces.
    if (sonando && l.LastUpdatedTime.Year > 2000) pos += (DateTimeOffset.Now - l.LastUpdatedTime).TotalMilliseconds;
    if (dur > 0 && pos > dur) pos = dur;
    if (pos < 0) pos = 0;
    var c = i.Controls;
    string titulo = p.Title ?? "", artista = p.Artist ?? "", album = p.AlbumTitle ?? "";
    if (artista == "" && p.AlbumArtist != null) artista = p.AlbumArtist;
    var sb = new StringBuilder("\"ok\":true,\"hay\":true");
    sb.Append(",\"app\":").Append(J(s.SourceAppUserModelId ?? ""));
    sb.Append(",\"titulo\":").Append(J(titulo)).Append(",\"artista\":").Append(J(artista)).Append(",\"album\":").Append(J(album));
    sb.Append(",\"sonando\":").Append(sonando ? "true" : "false");
    sb.Append(",\"pos\":").Append(((long)pos).ToString()).Append(",\"dur\":").Append(((long)Math.Max(0, dur)).ToString());
    sb.Append(",\"puede\":{\"pp\":").Append(B(c.IsPlayPauseToggleEnabled || c.IsPlayEnabled || c.IsPauseEnabled))
      .Append(",\"sig\":").Append(B(c.IsNextEnabled)).Append(",\"ant\":").Append(B(c.IsPreviousEnabled))
      .Append(",\"pos\":").Append(B(c.IsPlaybackPositionEnabled)).Append("}");
    sb.Append(",\"tapa\":").Append(p.Thumbnail != null ? "true" : "false");
    return sb.ToString();
  }
  static string Tapa() {
    var s = Sesion();
    if (s == null) return "\"ok\":false,\"error\":\"sin sesión\"";
    var p = R(s.TryGetMediaPropertiesAsync());
    if (p.Thumbnail == null) return "\"ok\":false,\"error\":\"sin tapa\"";
    using (var f = R(p.Thumbnail.OpenReadAsync())) {
      if (f.Size > 4 * 1024 * 1024) return "\"ok\":false,\"error\":\"tapa muy grande\"";
      var tam = (uint)f.Size;
      var buf = new Windows.Storage.Streams.Buffer(tam);
      W(f.ReadAsync(buf, tam, InputStreamOptions.None)).GetAwaiter().GetResult();
      var bytes = new byte[buf.Length];
      DataReader.FromBuffer(buf).ReadBytes(bytes);
      return "\"ok\":true,\"tipo\":" + J(f.ContentType ?? "") + ",\"b64\":\"" + Convert.ToBase64String(bytes) + "\"";
    }
  }
  static string Accion(string a, long pos) {
    var s = Sesion();
    if (s == null) return "\"ok\":false,\"error\":\"sin sesión\"";
    bool hecho;
    if (a == "toggle") hecho = R(s.TryTogglePlayPauseAsync());
    else if (a == "play") hecho = R(s.TryPlayAsync());
    else if (a == "pause") hecho = R(s.TryPauseAsync());
    else if (a == "next") hecho = R(s.TrySkipNextAsync());
    else if (a == "prev") hecho = R(s.TrySkipPreviousAsync());
    else if (a == "seek") hecho = R(s.TryChangePlaybackPositionAsync(Math.Max(0, pos) * 10000));
    else return "\"ok\":false,\"error\":\"acción desconocida\"";
    return "\"ok\":true,\"hecho\":" + B(hecho);
  }

  // ---------- Notificaciones ----------
  // Pide acceso una sola vez (Windows lo recuerda; se cambia en Configuración › Privacidad › Notificaciones).
  static string Notif() {
    if (oyente == null) oyente = UserNotificationListener.Current;
    if (acceso != "Allowed") acceso = R(oyente.RequestAccessAsync()).ToString();
    if (acceso != "Allowed") return "\"ok\":true,\"acceso\":" + J(acceso) + ",\"lista\":[]";
    var lista = R(oyente.GetNotificationsAsync(NotificationKinds.Toast));
    var sb = new StringBuilder("\"ok\":true,\"acceso\":\"Allowed\",\"lista\":[");
    bool primero = true;
    foreach (var n in lista) {
      string app = "", aumid = "", titulo = "", texto = "";
      try { aumid = n.AppInfo.AppUserModelId ?? ""; app = n.AppInfo.DisplayInfo.DisplayName; } catch (Exception) { /* app sin datos */ }
      var b = n.Notification.Visual.GetBinding(KnownNotificationBindings.ToastGeneric);
      if (b != null) {
        var t = b.GetTextElements();
        if (t.Count > 0) titulo = t[0].Text ?? "";
        var resto = new List<string>();
        for (int k = 1; k < t.Count; k++) if (!string.IsNullOrEmpty(t[k].Text)) resto.Add(t[k].Text);
        texto = string.Join("\n", resto.ToArray());
      }
      if (!primero) sb.Append(",");
      primero = false;
      sb.Append("{\"nid\":").Append(n.Id.ToString()).Append(",\"app\":").Append(J(Corto(app, 80))).Append(",\"aumid\":").Append(J(Corto(aumid, 200)))
        .Append(",\"titulo\":").Append(J(Corto(titulo, 200))).Append(",\"texto\":").Append(J(Corto(texto, 600)))
        .Append(",\"t\":").Append(((n.CreationTime.UtcTicks - EPOCA) / 10000).ToString()).Append("}");
    }
    return sb.Append("]").ToString();
  }
  static string Logo(string aumid) {
    if (oyente == null || acceso != "Allowed") return "\"ok\":false,\"error\":\"sin acceso\"";
    var lista = R(oyente.GetNotificationsAsync(NotificationKinds.Toast));
    foreach (var n in lista) {
      if (n.AppInfo == null || n.AppInfo.AppUserModelId.Replace('\\', '/').Replace("\"", "") != aumid) continue;   // como lo manda el servidor
      var info = n.AppInfo.DisplayInfo;
      var r = info == null ? null : info.GetLogo(new Size(64, 64));
      if (r == null) return DelMenuInicio(n.AppInfo.AppUserModelId);   // los programas comunes (Chrome, Discord) no lo traen
      using (var f = R(r.OpenReadAsync())) {
        if (f.Size > 1024 * 1024) break;
        var tam = (uint)f.Size;
        var buf = new Windows.Storage.Streams.Buffer(tam);
        W(f.ReadAsync(buf, tam, InputStreamOptions.None)).GetAwaiter().GetResult();
        var bytes = new byte[buf.Length];
        DataReader.FromBuffer(buf).ReadBytes(bytes);
        return "\"ok\":true,\"tipo\":" + J(f.ContentType ?? "") + ",\"b64\":\"" + Convert.ToBase64String(bytes) + "\",\"color\":" + J(Dominante(bytes));
      }
    }
    return "\"ok\":false,\"error\":\"sin logo\"";
  }

  // ---------- Ícono del menú Inicio (shell:AppsFolder), para los programas comunes ----------
  [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellItemImageFactory { [PreserveSig] int GetImage(TamSz tam, int flags, out IntPtr bmp); }
  [StructLayout(LayoutKind.Sequential)] struct TamSz { public int cx, cy; }
  [StructLayout(LayoutKind.Sequential)] struct Dib { public int tipo, ancho, alto, paso; public short planos, bits; public IntPtr datos; }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHCreateItemFromParsingName(string ruta, IntPtr ctx, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory item);
  [DllImport("gdi32.dll")] static extern int GetObject(IntPtr h, int n, out Dib d);
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr h);
  static string DelMenuInicio(string aumid) {
    IShellItemImageFactory item;
    IntPtr h;
    Dib d;
    var iid = typeof(IShellItemImageFactory).GUID;
    if (SHCreateItemFromParsingName("shell:AppsFolder\\" + aumid, IntPtr.Zero, ref iid, out item) != 0) return "\"ok\":false,\"error\":\"sin logo\"";
    try {
      if (item.GetImage(new TamSz { cx = 64, cy = 64 }, 4, out h) != 0) return "\"ok\":false,\"error\":\"sin logo\"";   // 4: solo el ícono
      try {
        if (GetObject(h, Marshal.SizeOf(typeof(Dib)), out d) == 0 || d.bits != 32 || d.datos == IntPtr.Zero) return "\"ok\":false,\"error\":\"sin logo\"";
        // Los renglones vienen de abajo hacia arriba y con la transparencia ya aplicada al color.
        using (var bmp = new System.Drawing.Bitmap(d.ancho, d.alto, d.paso, System.Drawing.Imaging.PixelFormat.Format32bppPArgb, d.datos))
        using (var copia = new System.Drawing.Bitmap(bmp)) using (var ms = new MemoryStream()) {
          copia.RotateFlip(System.Drawing.RotateFlipType.RotateNoneFlipY);
          copia.Save(ms, System.Drawing.Imaging.ImageFormat.Png);
          var bytes = ms.ToArray();
          return "\"ok\":true,\"tipo\":\"image/png\",\"b64\":\"" + Convert.ToBase64String(bytes) + "\",\"color\":" + J(Dominante(bytes));
        }
      } finally { DeleteObject(h); }
    } finally { Marshal.ReleaseComObject(item); }
  }

  // El tono con más peso entre los píxeles con color (12 sectores), como "#rrggbb"; vacío si el ícono es blanco, negro o gris,
  // o si no se pudo leer. La misma cuenta que los accesos (modules/sistema/apps.js).
  static string Dominante(byte[] img) {
    try {
      using (var ms = new MemoryStream(img)) using (var bmp = new System.Drawing.Bitmap(ms)) {
        double[] peso = new double[12], r = new double[12], g = new double[12], b = new double[12];
        double opacos = 0;
        int paso = Math.Max(1, Math.Max(bmp.Width, bmp.Height) / 64);
        for (int y = 0; y < bmp.Height; y += paso) for (int x = 0; x < bmp.Width; x += paso) {
          var p = bmp.GetPixel(x, y);
          if (p.A < 128) continue;
          opacos++;
          int mx = Math.Max(p.R, Math.Max(p.G, p.B)), mn = Math.Min(p.R, Math.Min(p.G, p.B));
          if (mx - mn < 40 || mx < 50) continue;
          double d = mx - mn, s = d / 255.0, t = mx == p.R ? ((p.G - p.B) / d + 6) % 6 : mx == p.G ? (p.B - p.R) / d + 2 : (p.R - p.G) / d + 4;
          int k = ((int)(t * 2)) % 12;
          peso[k] += s; r[k] += p.R * s; g[k] += p.G * s; b[k] += p.B * s;
        }
        int m = 0;
        for (int i = 1; i < 12; i++) if (peso[i] > peso[m]) m = i;
        if (opacos == 0 || peso[m] < opacos * 0.05) return "";
        return String.Format("#{0:x2}{1:x2}{2:x2}", (int)(r[m] / peso[m]), (int)(g[m] / peso[m]), (int)(b[m] / peso[m]));
      }
    } catch (Exception) { return ""; }
  }

  // ---------- JSON mínimo ----------
  static string Corto(string s, int n) { return s == null ? "" : s.Length > n ? s.Substring(0, n) : s; }
  static string B(bool b) { return b ? "true" : "false"; }
  static string J(string s) {
    var sb = new StringBuilder("\"");
    foreach (char ch in s ?? "") {
      if (ch == '"') sb.Append("\\\"");
      else if (ch == '\\') sb.Append("\\\\");
      else if (ch == '\n') sb.Append("\\n");
      else if (ch < 0x20 || ch == 0x2028 || ch == 0x2029) sb.Append("\\u").Append(((int)ch).ToString("x4"));
      else sb.Append(ch);
    }
    return sb.Append("\"").ToString();
  }
  // Los pedidos los arma el servidor (medios/index.js): campos planos, texto sin comillas escapadas.
  static string Txt(string l, string k) { var m = Regex.Match(l, "\"" + k + "\":\"([^\"]*)\""); return m.Success ? m.Groups[1].Value : ""; }
  static long Num(string l, string k) { var m = Regex.Match(l, "\"" + k + "\":(-?\\d+)"); return m.Success ? long.Parse(m.Groups[1].Value) : 0; }
}
