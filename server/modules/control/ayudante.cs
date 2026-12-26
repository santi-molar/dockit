// Ayudante de Windows para Dockit: maneja el mouse y el teclado de la PC desde el control remoto (index.js), con SendInput.
// Queda abierto mientras se usa. Una orden por línea en stdin; no contesta, salvo "listo" al arrancar:
//   m dx dy   mover (relativo)        b i 1 | b i 0   apretar o soltar un botón: i, izquierdo; d, derecho
//   r n       rueda (120, un paso)    x               soltar lo que haya quedado apretado
//   t c c …   teclas juntas, por su código virtual: se aprietan en orden y se sueltan al revés
//   u hhhh…   texto, de a cuatro cifras hexadecimales por letra (UTF-16): no depende de la distribución del teclado
// Al cerrarse stdin suelta todo y termina. Windows no deja manejar así las ventanas abiertas como administrador.
// C# 5: lo compila el servidor con el csc de .NET Framework (server/compilar-cs.js).
using System;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Threading;

class Ayudante {
  [StructLayout(LayoutKind.Sequential)]
  struct MOUSEINPUT { public int dx; public int dy; public int mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Sequential)]
  struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Explicit)]
  struct DATO { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
  [StructLayout(LayoutKind.Sequential)]
  struct INPUT { public IntPtr type; public DATO d; }   // type es de 32 bits; IntPtr deja la alineación de 64
  [DllImport("user32.dll", SetLastError = true)]
  static extern uint SendInput(uint n, INPUT[] l, int cb);
  [DllImport("user32.dll")]
  static extern uint MapVirtualKey(uint c, uint que);

  const uint MOVER = 0x1, IZQ = 0x2, IZQ_SUELTA = 0x4, DER = 0x8, DER_SUELTA = 0x10, RUEDA = 0x800, EXTENDIDA = 0x1, SOLTAR = 0x2, UNICODE = 0x4;
  static readonly INPUT[] uno = new INPUT[1];
  static bool izq, der;

  static void Mandar(uint que, int dx, int dy, int dato) {
    uno[0].type = IntPtr.Zero;   // mouse
    uno[0].d.mi = new MOUSEINPUT { dx = dx, dy = dy, mouseData = dato, dwFlags = que };
    SendInput(1, uno, Marshal.SizeOf(typeof(INPUT)));
  }
  static void Boton(bool derecho, bool abajo) {
    if ((derecho ? der : izq) == abajo) return;
    if (derecho) der = abajo; else izq = abajo;
    Mandar(derecho ? (abajo ? DER : DER_SUELTA) : (abajo ? IZQ : IZQ_SUELTA), 0, 0, 0);
  }
  static INPUT Tecla(ushort c, ushort s, uint que) {
    var i = new INPUT { type = (IntPtr)1 };   // teclado
    i.d.ki = new KEYBDINPUT { wVk = c, wScan = s, dwFlags = que };
    return i;
  }
  // Las de la derecha del teclado (flechas, Supr, Inicio…), las multimedia y Win llevan la marca de extendidas.
  static bool Extendida(int c) { return (c >= 0x21 && c <= 0x2E) || c == 0x5B || (c >= 0xAD && c <= 0xB3); }
  static void Teclas(string[] p) {
    int n = p.Length - 1, i, c;
    var l = new INPUT[n * 2];
    for (i = 0; i < n; i++) {
      if (!int.TryParse(p[i + 1], out c) || c < 1 || c > 254) return;
      uint ext = Extendida(c) ? EXTENDIDA : 0;
      ushort s = (ushort)MapVirtualKey((uint)c, 0);
      l[i] = Tecla((ushort)c, s, ext);
      l[2 * n - 1 - i] = Tecla((ushort)c, s, ext | SOLTAR);
    }
    SendInput((uint)l.Length, l, Marshal.SizeOf(typeof(INPUT)));
  }
  static void Texto(string h) {
    int n = h.Length / 4, i;
    ushort c;
    var l = new INPUT[n * 2];
    for (i = 0; i < n; i++) {
      if (!ushort.TryParse(h.Substring(i * 4, 4), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out c)) return;
      l[i * 2] = Tecla(0, c, UNICODE);
      l[i * 2 + 1] = Tecla(0, c, UNICODE | SOLTAR);
    }
    if (n > 0) SendInput((uint)l.Length, l, Marshal.SizeOf(typeof(INPUT)));
  }
  static void Soltar() { Boton(false, false); Boton(true, false); }

  static int Main() {
    string l;
    Thread.CurrentThread.Priority = ThreadPriority.AboveNormal;
    Console.WriteLine("listo");
    try {
      while ((l = Console.In.ReadLine()) != null) {
        string[] p = l.Split(' ');
        int a, b;
        if (p[0] == "m" && p.Length == 3 && int.TryParse(p[1], out a) && int.TryParse(p[2], out b)) Mandar(MOVER, a, b, 0);
        else if (p[0] == "r" && p.Length == 2 && int.TryParse(p[1], out a)) Mandar(RUEDA, 0, 0, a);
        else if (p[0] == "b" && p.Length == 3) Boton(p[1] == "d", p[2] == "1");
        else if (p[0] == "t" && p.Length > 1 && p.Length < 7) Teclas(p);
        else if (p[0] == "u" && p.Length == 2) Texto(p[1]);
        else if (p[0] == "x") Soltar();
      }
    } finally { Soltar(); }
    return 0;
  }
}
