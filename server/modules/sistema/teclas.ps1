# Dockit - aprieta un atajo de teclado en la PC (accesos de tipo "teclas" y algunas acciones de Windows).
# Lo llama apps.js con los codigos de tecla virtual en SK_TECLAS, separados por coma y en orden: primero los
# modificadores (Ctrl, Alt, Shift, Win) y al final la tecla. Los aprieta en ese orden y los suelta al reves, con
# SendInput, sobre la ventana que este al frente. Escribe "ok".
# Con SK_PRUEBA=1 solo escribe los codigos que apretaria, sin tocar nada.
$ErrorActionPreference = 'Stop'
$vk = @($env:SK_TECLAS -split ',' | Where-Object { $_ -match '^\d{1,3}$' } | ForEach-Object { [int]$_ })
if ($vk.Count -lt 1 -or $vk.Count -gt 5) { 'sin-teclas'; exit 1 }
if ($env:SK_PRUEBA -eq '1') { 'prueba ' + ($vk -join ','); exit 0 }

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class SkTeclas {
    [StructLayout(LayoutKind.Sequential)]
    struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Sequential)]
    struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Explicit)]
    struct UNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
    [StructLayout(LayoutKind.Sequential)]
    struct INPUT { public uint type; public UNION u; }
    [DllImport("user32.dll", SetLastError = true)]
    static extern uint SendInput(uint n, INPUT[] inputs, int size);
    [DllImport("user32.dll")]
    static extern uint MapVirtualKey(uint code, uint mapType);

    const uint KEYUP = 0x0002, EXTENDED = 0x0001;
    // Teclas que Windows marca como "extendidas" (flechas, Inicio/Fin, RePag/AvPag, Insert/Supr, Win, multimedia).
    static bool Extendida(int v) {
        return (v >= 0x21 && v <= 0x28) || v == 0x2D || v == 0x2E || v == 0x5B || v == 0x5C || v == 0x2C || (v >= 0xAD && v <= 0xB3);
    }
    static INPUT Tecla(int v, bool soltar) {
        INPUT i = new INPUT();
        i.type = 1;
        i.u.ki.wVk = (ushort)v;
        i.u.ki.wScan = (ushort)MapVirtualKey((uint)v, 0);
        i.u.ki.dwFlags = (soltar ? KEYUP : 0) | (Extendida(v) ? EXTENDED : 0);
        return i;
    }
    public static uint Apretar(int[] vk) {
        INPUT[] l = new INPUT[vk.Length * 2];
        for (int k = 0; k < vk.Length; k++) l[k] = Tecla(vk[k], false);
        for (int k = 0; k < vk.Length; k++) l[vk.Length + k] = Tecla(vk[vk.Length - 1 - k], true);
        return SendInput((uint)l.Length, l, Marshal.SizeOf(typeof(INPUT)));
    }
}
'@
$n = [SkTeclas]::Apretar([int[]]$vk)
if ($n -eq ($vk.Count * 2)) { 'ok' } else { 'fallo' }
