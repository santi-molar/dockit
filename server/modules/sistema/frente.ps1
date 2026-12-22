# Dockit - trae al frente la ventana de un programa abierto (aviso > Abrir en la PC).
# Lo llama apps.js con el nombre del proceso en SK_PROC (sin .exe). Escribe "ok" si la ventana quedo al frente,
# "sin-ventana" si el programa no tiene una ventana con titulo, o "intentado" si Windows no le dio el foco.
# Con SK_PRUEBA=1 solo informa que ventana elegiria, sin tocar nada.
#
# Por que no alcanza con MainWindowHandle: en algunos programas la "ventana principal" que reporta Windows es
# una ventana interna sin titulo; la de verdad es otra y suele estar minimizada o en la bandeja.
# Por que el truco del foco: Windows no deja que un proceso en segundo plano (el servidor) robe el foco; se engancha
# la entrada al hilo de la ventana que esta al frente (AttachThreadInput) y, si igual no alcanza, se simula soltar
# Alt, que es lo que Windows acepta como interaccion del usuario.
$ErrorActionPreference = 'Stop'
$ids = @(Get-Process -Name $env:SK_PROC -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
if ($ids.Count -eq 0) { 'sin-ventana'; exit 0 }

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class SkFrente {
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int n);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool unir);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);

    static string Texto(IntPtr h, bool clase) {
        StringBuilder s = new StringBuilder(256);
        if (clase) GetClassName(h, s, 256); else GetWindowText(h, s, 256);
        return s.ToString();
    }
    // La ventana con titulo del programa (sin dueno, que no sea de IME): primero una visible, si no, una oculta.
    public static IntPtr Elegir(int[] pids) {
        HashSet<uint> set = new HashSet<uint>();
        foreach (int p in pids) set.Add((uint)p);
        IntPtr vis = IntPtr.Zero, oculta = IntPtr.Zero;
        EnumWindows(delegate (IntPtr h, IntPtr l) {
            uint pid; GetWindowThreadProcessId(h, out pid);
            if (!set.Contains(pid) || GetWindow(h, 4) != IntPtr.Zero) return true;   // 4 = GW_OWNER
            string t = Texto(h, false), c = Texto(h, true);
            if (t.Length == 0 || c == "IME" || c == "MSCTFIME UI" || t == c) return true;
            if (IsWindowVisible(h)) { if (vis == IntPtr.Zero) vis = h; }
            else if (oculta == IntPtr.Zero) oculta = h;
            return true;
        }, IntPtr.Zero);
        return vis != IntPtr.Zero ? vis : oculta;
    }
    public static string Describir(IntPtr h) {
        return h == IntPtr.Zero ? "sin-ventana" : "elegida: " + Texto(h, false) + " (" + Texto(h, true) + ") visible=" + IsWindowVisible(h) + " minimizada=" + IsIconic(h);
    }
    public static string Traer(IntPtr h) {
        if (h == IntPtr.Zero) return "sin-ventana";
        if (!IsWindowVisible(h)) ShowWindow(h, 5);   // SW_SHOW: estaba en la bandeja
        if (IsIconic(h)) ShowWindow(h, 9);           // SW_RESTORE: estaba minimizada
        if (GetForegroundWindow() == h) return "ok";
        uint yo = GetCurrentThreadId(), pid, frente = GetWindowThreadProcessId(GetForegroundWindow(), out pid);
        bool unido = frente != 0 && frente != yo && AttachThreadInput(yo, frente, true);
        BringWindowToTop(h);
        SetForegroundWindow(h);
        if (unido) AttachThreadInput(yo, frente, false);
        if (GetForegroundWindow() != h) {
            keybd_event(0x12, 0, 0, UIntPtr.Zero);   // Alt apretado y soltado: Windows lo toma como interaccion del usuario
            keybd_event(0x12, 0, 2, UIntPtr.Zero);
            SetForegroundWindow(h);
        }
        return GetForegroundWindow() == h ? "ok" : "intentado";
    }
}
'@

$h = [SkFrente]::Elegir([int[]]$ids)
if ($env:SK_PRUEBA -eq '1') { [SkFrente]::Describir($h); exit 0 }
[SkFrente]::Traer($h)
