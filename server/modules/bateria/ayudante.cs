// Los dispositivos Bluetooth de esta PC y lo que Windows guarda de cada uno, para el widget de batería. Solo lee, imprime y termina.
// C# 5: lo compila server/compilar-cs.js. Un renglón por nodo, separado por tabs:
//   grupo («EQUIPO» si es el dispositivo y no uno de sus servicios), contenedor, clase, conectado (1, 0 o nada), batería (0 a 100, o nada), tipo Bluetooth (número, o nada), nombre
// Un mismo dispositivo aparece varias veces (uno por servicio): el contenedor dice cuáles son el mismo. HID: solo para saber si es un
// mouse o un teclado. Los junta leer.js.
// Y los mouse con receptor de ATK, VXE y otros con chip CompX (Receptores): RECEPTOR, vid:pid, nada, contestó (1 o 0), batería, cargando (1 o 0), nombre
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;

static class Bateria {
  [StructLayout(LayoutKind.Sequential)]
  struct Clave { public Guid g; public uint n; public Clave(string g, uint n) { this.g = new Guid(g); this.n = n; } }

  [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] static extern int CM_Get_Device_ID_List_SizeW(out int n, string filtro, uint que);
  [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] static extern int CM_Get_Device_ID_ListW(string filtro, char[] b, int n, uint que);
  [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] static extern int CM_Locate_DevNodeW(out uint nodo, string id, uint que);
  [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] static extern int CM_Get_DevNode_PropertyW(uint nodo, ref Clave k, out uint tipo, byte[] b, ref int n, uint que);

  const uint POR_GRUPO = 1, PRESENTES = 0x100;
  static Clave BATERIA = new Clave("104EA319-6EE2-4701-BD47-8DDBF425BBE5", 2), CONECTADO = new Clave("83DA6326-97A6-4088-9453-A1923F573B29", 15),
    TIPO = new Clave("2BD67D8B-8BEB-48D5-87E0-6CDA3428040A", 4), CONTENEDOR = new Clave("8C7ED206-3F8A-4827-B3AB-AE9E1FAEFC6C", 2),
    CLASE = new Clave("A45C254E-DF1C-4EFD-8020-67D146A850E0", 9), NOMBRE = new Clave("B725F130-47EF-101A-A5F1-02608C9EEBAC", 10);

  static byte[] Leer(uint nodo, Clave k) {
    byte[] b = new byte[1024], r;
    int n = b.Length;
    uint tipo;
    if (CM_Get_DevNode_PropertyW(nodo, ref k, out tipo, b, ref n, 0) != 0 || n < 1) return null;
    r = new byte[n];
    Array.Copy(b, r, n);
    return r;
  }
  static string Texto(byte[] b) { return b == null ? "" : Encoding.Unicode.GetString(b).TrimEnd('\0').Replace('\t', ' ').Replace('\r', ' ').Replace('\n', ' '); }

  static void Grupo(string grupo) {
    int n;
    if (CM_Get_Device_ID_List_SizeW(out n, grupo, POR_GRUPO | PRESENTES) != 0 || n < 2) return;
    char[] l = new char[n];
    if (CM_Get_Device_ID_ListW(grupo, l, n, POR_GRUPO | PRESENTES) != 0) return;
    foreach (string id in new string(l).Split(new[] { '\0' }, StringSplitOptions.RemoveEmptyEntries)) {
      uint nodo;
      if (CM_Locate_DevNodeW(out nodo, id, 0) != 0) continue;
      byte[] c = Leer(nodo, CONTENEDOR), con = Leer(nodo, CONECTADO), bat = Leer(nodo, BATERIA), tipo = Leer(nodo, TIPO);
      if (c == null || c.Length != 16) continue;
      Console.WriteLine(string.Join("\t", new[] {
        id.IndexOf("\\DEV_", StringComparison.OrdinalIgnoreCase) > 0 && grupo != "HID" ? "EQUIPO" : grupo, new Guid(c).ToString("N"), Texto(Leer(nodo, CLASE)), con == null ? "" : con[0] != 0 ? "1" : "0", bat == null ? "" : bat[0].ToString(),
        tipo == null || tipo.Length < 4 ? "" : BitConverter.ToUInt32(tipo, 0).ToString(), Texto(Leer(nodo, NOMBRE)) }));
    }
  }
  // ---------- Mouse con receptor CompX ----------
  // No le pasan la batería a Windows: se la pide con el informe 8, orden 4, que solo lee (17 bytes que suman 0x55). Contesta con la misma
  // orden: [2] 0 si está bien, [6] el porcentaje, [7] 1 si está cargando. Solo a sus dos fabricantes y en su canal, FF02:0002, de 17 y 17.
  [StructLayout(LayoutKind.Sequential)]
  struct Atributos { public int tam; public ushort vid, pid, ver; }
  [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] static extern int CM_Get_Device_Interface_List_SizeW(out int n, ref Guid g, string id, uint que);
  [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] static extern int CM_Get_Device_Interface_ListW(ref Guid g, string id, char[] b, int n, uint que);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern SafeFileHandle CreateFileW(string f, uint acceso, uint comparte, IntPtr seg, uint como, uint marcas, IntPtr plantilla);
  [DllImport("hid.dll")] static extern void HidD_GetHidGuid(out Guid g);
  [DllImport("hid.dll")] static extern bool HidD_GetAttributes(SafeFileHandle h, ref Atributos a);
  [DllImport("hid.dll")] static extern bool HidD_GetPreparsedData(SafeFileHandle h, out IntPtr p);
  [DllImport("hid.dll")] static extern bool HidD_FreePreparsedData(IntPtr p);
  [DllImport("hid.dll")] static extern int HidP_GetCaps(IntPtr p, [Out] ushort[] caps);
  [DllImport("hid.dll", CharSet = CharSet.Unicode)] static extern bool HidD_GetProductString(SafeFileHandle h, byte[] b, int n);

  static byte[] Preguntar(SafeFileHandle h) {
    byte[] p = new byte[17], r = new byte[17];
    p[0] = 8; p[1] = 4; p[16] = 0x49;
    using (FileStream f = new FileStream(h, FileAccess.ReadWrite, 17, true)) {
      DateTime fin = DateTime.UtcNow.AddMilliseconds(600);
      IAsyncResult a = f.BeginRead(r, 0, 17, null, null);   // antes de preguntar, para no perder la respuesta
      f.Write(p, 0, 17); f.Flush();
      while (true) {   // por el mismo canal llegan otros informes: se saltean
        int queda = (int)(fin - DateTime.UtcNow).TotalMilliseconds, suma = 0;
        if (queda <= 0 || !a.AsyncWaitHandle.WaitOne(queda)) return null;
        if (f.EndRead(a) == 17 && r[0] == 8 && r[1] == 4) {
          foreach (byte x in r) suma += x;
          return (suma & 255) == 0x55 && r[2] == 0 && r[6] <= 100 ? r : null;
        }
        a = f.BeginRead(r, 0, 17, null, null);
      }
    }
  }
  static void Receptores() {
    Guid g;
    int n;
    HidD_GetHidGuid(out g);
    if (CM_Get_Device_Interface_List_SizeW(out n, ref g, null, 0) != 0 || n < 2) return;
    char[] l = new char[n];
    if (CM_Get_Device_Interface_ListW(ref g, null, l, n, 0) != 0) return;
    foreach (string ruta in new string(l).Split(new[] { '\0' }, StringSplitOptions.RemoveEmptyEntries)) {
      string q = ruta.ToLowerInvariant();
      if (q.IndexOf("vid_373b") < 0 && q.IndexOf("vid_3554") < 0) continue;
      try {
        using (SafeFileHandle h = CreateFileW(ruta, 0xC0000000, 3, IntPtr.Zero, 3, 0x40000000, IntPtr.Zero)) {
          Atributos a = new Atributos();
          IntPtr pre;
          ushort[] caps = new ushort[32];   // uso, página, y los largos de entrada y de salida
          byte[] nombre = new byte[256];
          a.tam = Marshal.SizeOf(typeof(Atributos));
          if (h.IsInvalid || !HidD_GetAttributes(h, ref a) || !HidD_GetPreparsedData(h, out pre)) continue;
          HidP_GetCaps(pre, caps);
          HidD_FreePreparsedData(pre);
          if (caps[0] != 2 || caps[1] != 0xFF02 || caps[2] != 17 || caps[3] != 17) continue;
          string como = HidD_GetProductString(h, nombre, nombre.Length) ? Texto(nombre) : "";
          byte[] r = Preguntar(h);
          Console.WriteLine(string.Join("\t", new[] { "RECEPTOR", a.vid.ToString("x4") + ":" + a.pid.ToString("x4"), "", r == null ? "0" : "1", r == null ? "" : r[6].ToString(), r != null && r[7] == 1 ? "1" : "0", como }));
        }
      } catch (Exception) { /* desenchufado en el medio, o de otro programa: los demás siguen */ }
    }
  }

  static void Main() {
    Console.OutputEncoding = new UTF8Encoding(false);
    foreach (string g in new[] { "BTHENUM", "BTHLE", "BTHLEDEVICE", "BTHHFENUM", "HID" }) Grupo(g);
    Receptores();
  }
}
