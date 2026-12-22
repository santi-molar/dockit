// Dockit — mezclador de volumen de Windows (Core Audio / WASAPI).
// Compatible con C# 5 (compilador de Windows PowerShell 5.1). Solo expone operaciones fijas:
// listar sesiones, cambiar volumen y silenciar. No ejecuta comandos ni acepta rutas.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace DockitAudio
{
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    internal class MMDeviceEnumeratorCom { }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDeviceEnumerator
    {
        void EnumAudioEndpoints(int dataFlow, int stateMask, out IMMDeviceCollection devices);
        void GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice device);
        void GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IMMDevice device);
        void RegisterEndpointNotificationCallback(IntPtr client);
        void UnregisterEndpointNotificationCallback(IntPtr client);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDevice
    {
        void Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
        void OpenPropertyStore(int access, out IPropertyStore properties);
        void GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
        void GetState(out int state);
    }

    [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDeviceCollection
    {
        void GetCount(out uint count);
        void Item(uint index, out IMMDevice device);
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct PropertyKey { public Guid FormatId; public uint PropertyId; }

    [StructLayout(LayoutKind.Sequential)]
    internal struct PropVariant { public ushort Type; public ushort R1, R2, R3; public IntPtr P1; public IntPtr P2; }

    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IPropertyStore
    {
        void GetCount(out uint count);
        void GetAt(uint index, out PropertyKey key);
        void GetValue(ref PropertyKey key, out PropVariant value);
        void SetValue(ref PropertyKey key, ref PropVariant value);
        void Commit();
    }

    // Interfaz NO documentada por Microsoft (la usan SoundSwitch, AudioDeviceCmdlets, etc.) para cambiar el dispositivo predeterminado.
    [ComImport, Guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9")]
    internal class PolicyConfigClient { }

    [ComImport, Guid("F8679F50-850A-41CF-9C72-430F290290C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IPolicyConfig
    {
        [PreserveSig] int GetMixFormat([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr format);
        [PreserveSig] int GetDeviceFormat([MarshalAs(UnmanagedType.LPWStr)] string id, int defaultFormat, IntPtr format);
        [PreserveSig] int ResetDeviceFormat([MarshalAs(UnmanagedType.LPWStr)] string id);
        [PreserveSig] int SetDeviceFormat([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr endpointFormat, IntPtr mixFormat);
        [PreserveSig] int GetProcessingPeriod([MarshalAs(UnmanagedType.LPWStr)] string id, int defaultPeriod, IntPtr defPeriod, IntPtr minPeriod);
        [PreserveSig] int SetProcessingPeriod([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr period);
        [PreserveSig] int GetShareMode([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr mode);
        [PreserveSig] int SetShareMode([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr mode);
        [PreserveSig] int GetPropertyValue([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr key, IntPtr value);
        [PreserveSig] int SetPropertyValue([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr key, IntPtr value);
        [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role);
        [PreserveSig] int SetEndpointVisibility([MarshalAs(UnmanagedType.LPWStr)] string id, int visible);
    }

    [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioSessionManager2
    {
        void GetAudioSessionControl(IntPtr sessionGuid, int streamFlags, [MarshalAs(UnmanagedType.IUnknown)] out object control);
        void GetSimpleAudioVolume(IntPtr sessionGuid, int streamFlags, [MarshalAs(UnmanagedType.IUnknown)] out object volume);
        void GetSessionEnumerator(out IAudioSessionEnumerator sessions);
        void RegisterSessionNotification(IntPtr notification);
        void UnregisterSessionNotification(IntPtr notification);
        void RegisterDuckNotification([MarshalAs(UnmanagedType.LPWStr)] string sessionId, IntPtr notification);
        void UnregisterDuckNotification(IntPtr notification);
    }

    [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioSessionEnumerator
    {
        void GetCount(out int count);
        void GetSession(int index, [MarshalAs(UnmanagedType.IUnknown)] out object session);
    }

    [ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioSessionControl2
    {
        // IAudioSessionControl
        void GetState(out int state);
        void GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string name);
        void SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string name, ref Guid context);
        void GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string path);
        void SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string path, ref Guid context);
        void GetGroupingParam(out Guid grouping);
        void SetGroupingParam(ref Guid grouping, ref Guid context);
        void RegisterAudioSessionNotification(IntPtr notification);
        void UnregisterAudioSessionNotification(IntPtr notification);
        // IAudioSessionControl2
        void GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
        void GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
        void GetProcessId(out uint pid);
        [PreserveSig] int IsSystemSoundsSession();
        void SetDuckingPreference([MarshalAs(UnmanagedType.Bool)] bool optOut);
    }

    [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface ISimpleAudioVolume
    {
        void SetMasterVolume(float level, ref Guid context);
        void GetMasterVolume(out float level);
        void SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid context);
        void GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }

    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioEndpointVolume
    {
        void RegisterControlChangeNotify(IntPtr notify);
        void UnregisterControlChangeNotify(IntPtr notify);
        void GetChannelCount(out uint count);
        void SetMasterVolumeLevel(float db, ref Guid context);
        void SetMasterVolumeLevelScalar(float level, ref Guid context);
        void GetMasterVolumeLevel(out float db);
        void GetMasterVolumeLevelScalar(out float level);
        void SetChannelVolumeLevel(uint channel, float db, ref Guid context);
        void SetChannelVolumeLevelScalar(uint channel, float level, ref Guid context);
        void GetChannelVolumeLevel(uint channel, out float db);
        void GetChannelVolumeLevelScalar(uint channel, out float level);
        void SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid context);
        void GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }

    internal delegate bool SessionVisitor(ISimpleAudioVolume volume, int state, uint pid, bool system);

    internal class Group
    {
        public string Key, Name, Note;
        public int Count, Volume;
        public bool Muted, Active;
    }

    public static class Mixer
    {
        static readonly Guid IidMgr2 = new Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F");
        static readonly Guid IidEndpoint = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A");

        static readonly Dictionary<string, string> Friendly = new Dictionary<string, string>
        {
            { "spotify", "Spotify" }, { "chrome", "Google Chrome" }, { "msedge", "Microsoft Edge" },
            { "firefox", "Firefox" }, { "discord", "Discord" }, { "vlc", "VLC" }, { "brave", "Brave" },
            { "opera", "Opera" }, { "steam", "Steam" }, { "ms-teams", "Microsoft Teams" }, { "teams", "Microsoft Teams" },
            { "zoom", "Zoom" }, { "whatsapp", "WhatsApp" }, { "telegram", "Telegram" }
        };

        // ---------- punto de entrada: una línea JSON entra por PowerShell, una línea JSON sale ----------
        public static string Handle(long id, string op, string key, double volume, bool mute)
        {
            StringBuilder sb = new StringBuilder();
            sb.Append("{\"id\":").Append(id).Append(",");
            try
            {
                if (op == "list") List(sb);
                else if (op == "volume") { SetVolume(key, volume); sb.Append("\"ok\":true"); }
                else if (op == "mute") { SetMute(key, mute); sb.Append("\"ok\":true"); }
                else if (op == "devices") Devices(sb);
                else if (op == "setdefault") SetDefaultDevice(key, sb);
                else throw new ArgumentException("operación no permitida");
            }
            catch (Exception e)
            {
                sb.Length = 0;
                sb.Append("{\"id\":").Append(id).Append(",\"ok\":false,\"error\":").Append(Q(e.Message)).Append(",\"code\":")
                  .Append(Q(e is KeyNotFoundException ? "not_found" : "windows_error"));
            }
            sb.Append("}");
            return sb.ToString();
        }

        static void List(StringBuilder sb)
        {
            List<string> warnings = new List<string>();
            Dictionary<string, Group> map = new Dictionary<string, Group>();
            List<Group> order = new List<Group>();
            int bad = 0;
            Each(delegate (ISimpleAudioVolume v, int state, uint pid, bool system)
            {
                if (state == 2) return true; // sesión expirada
                try
                {
                    string key, name, note;
                    Resolve(pid, system, out key, out name, out note);
                    float vol; bool muted;
                    v.GetMasterVolume(out vol); v.GetMute(out muted);
                    Group g;
                    if (!map.TryGetValue(key, out g))
                    {
                        g = new Group(); g.Key = key; g.Name = name; g.Muted = muted; g.Volume = 0;
                        map[key] = g; order.Add(g);
                    }
                    g.Count++;
                    g.Volume = Math.Max(g.Volume, (int)Math.Round(vol * 100));
                    g.Muted = g.Muted && muted;
                    g.Active = g.Active || state == 1;
                    if (note != null) g.Note = note;
                }
                catch (Exception) { bad++; }
                return true;
            }, delegate (Exception e) { warnings.Add("No se pudo leer el dispositivo de audio: " + e.Message); });
            if (bad > 0) warnings.Add(bad + " sesión(es) de audio no se pudieron leer");

            sb.Append("\"ok\":true,\"master\":");
            try
            {
                float mv; bool mm;
                IAudioEndpointVolume ep = null; IMMDevice dev = null;
                try { ep = OpenEndpoint(out dev); ep.GetMasterVolumeLevelScalar(out mv); ep.GetMute(out mm); }
                finally { Release(ep); Release(dev); }
                sb.Append("{\"volume\":").Append((int)Math.Round(mv * 100)).Append(",\"muted\":").Append(mm ? "true" : "false").Append("}");
            }
            catch (Exception e) { sb.Append("null"); warnings.Add("Volumen general no disponible: " + e.Message); }

            sb.Append(",\"sessions\":[");
            for (int i = 0; i < order.Count; i++)
            {
                Group g = order[i];
                if (i > 0) sb.Append(",");
                sb.Append("{\"key\":").Append(Q(g.Key)).Append(",\"name\":").Append(Q(g.Name))
                  .Append(",\"volume\":").Append(g.Volume).Append(",\"muted\":").Append(g.Muted ? "true" : "false")
                  .Append(",\"active\":").Append(g.Active ? "true" : "false").Append(",\"count\":").Append(g.Count)
                  .Append(",\"note\":").Append(g.Note == null ? "null" : Q(g.Note)).Append("}");
            }
            sb.Append("],\"warnings\":[");
            for (int i = 0; i < warnings.Count; i++) { if (i > 0) sb.Append(","); sb.Append(Q(warnings[i])); }
            sb.Append("]");
        }

        static void SetVolume(string key, double volume)
        {
            if (double.IsNaN(volume) || volume < 0 || volume > 100) throw new ArgumentException("volumen fuera de rango");
            float level = (float)(volume / 100.0);
            if (key == "master")
            {
                IAudioEndpointVolume ep = null; IMMDevice dev = null;
                try { ep = OpenEndpoint(out dev); Guid ctx = Guid.Empty; ep.SetMasterVolumeLevelScalar(level, ref ctx); }
                finally { Release(ep); Release(dev); }
                return;
            }
            int hits = 0;
            Each(delegate (ISimpleAudioVolume v, int state, uint pid, bool system)
            {
                if (state != 2 && KeyOf(pid, system) == key) { Guid ctx = Guid.Empty; v.SetMasterVolume(level, ref ctx); hits++; }
                return true;
            }, null);
            if (hits == 0) throw new KeyNotFoundException("La aplicación ya no tiene una sesión de audio");
        }

        static void SetMute(string key, bool mute)
        {
            if (key == "master")
            {
                IAudioEndpointVolume ep = null; IMMDevice dev = null;
                try { ep = OpenEndpoint(out dev); Guid ctx = Guid.Empty; ep.SetMute(mute, ref ctx); }
                finally { Release(ep); Release(dev); }
                return;
            }
            int hits = 0;
            Each(delegate (ISimpleAudioVolume v, int state, uint pid, bool system)
            {
                if (state != 2 && KeyOf(pid, system) == key) { Guid ctx = Guid.Empty; v.SetMute(mute, ref ctx); hits++; }
                return true;
            }, null);
            if (hits == 0) throw new KeyNotFoundException("La aplicación ya no tiene una sesión de audio");
        }

        // ---------- dispositivos de salida de Windows ----------
        [DllImport("ole32.dll")]
        static extern int PropVariantClear(ref PropVariant pv);

        static string FriendlyName(IMMDevice dev)
        {
            IPropertyStore ps = null;
            try
            {
                dev.OpenPropertyStore(0, out ps); // STGM_READ
                PropertyKey k = new PropertyKey();
                k.FormatId = new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"); k.PropertyId = 14; // PKEY_Device_FriendlyName
                PropVariant v;
                ps.GetValue(ref k, out v);
                try { if (v.Type == 31 && v.P1 != IntPtr.Zero) return Marshal.PtrToStringUni(v.P1); }
                finally { PropVariantClear(ref v); }
            }
            catch (Exception) { }
            finally { Release(ps); }
            return null;
        }

        static string DefaultId()
        {
            IMMDeviceEnumerator en = null; IMMDevice dev = null;
            try { en = (IMMDeviceEnumerator)(new MMDeviceEnumeratorCom()); en.GetDefaultAudioEndpoint(0, 0, out dev); string id; dev.GetId(out id); return id; }
            catch (Exception) { return null; }
            finally { Release(dev); Release(en); }
        }

        static List<string[]> ActiveDevices()
        {
            List<string[]> list = new List<string[]>();
            IMMDeviceEnumerator en = null; IMMDeviceCollection col = null;
            try
            {
                en = (IMMDeviceEnumerator)(new MMDeviceEnumeratorCom());
                en.EnumAudioEndpoints(0, 1, out col); // eRender, DEVICE_STATE_ACTIVE
                uint n; col.GetCount(out n);
                for (uint i = 0; i < n; i++)
                {
                    IMMDevice d = null;
                    try { col.Item(i, out d); string id; d.GetId(out id); list.Add(new string[] { id, FriendlyName(d) ?? "Dispositivo sin nombre" }); }
                    finally { Release(d); }
                }
            }
            finally { Release(col); Release(en); }
            return list;
        }

        static void Devices(StringBuilder sb)
        {
            string def = DefaultId();
            List<string[]> list = ActiveDevices();
            sb.Append("\"ok\":true,\"default\":").Append(def == null ? "null" : Q(def)).Append(",\"devices\":[");
            for (int i = 0; i < list.Count; i++)
            {
                if (i > 0) sb.Append(",");
                sb.Append("{\"id\":").Append(Q(list[i][0])).Append(",\"name\":").Append(Q(list[i][1]))
                  .Append(",\"default\":").Append(list[i][0] == def ? "true" : "false").Append("}");
            }
            sb.Append("]");
        }

        static void SetDefaultDevice(string id, StringBuilder sb)
        {
            bool found = false;
            foreach (string[] d in ActiveDevices()) if (d[0] == id) found = true;
            if (!found) throw new KeyNotFoundException("El dispositivo ya no está disponible");
            IPolicyConfig pc = null;
            try
            {
                pc = (IPolicyConfig)(new PolicyConfigClient());
                for (int role = 0; role < 3; role++) // eConsole, eMultimedia, eCommunications
                {
                    int hr = pc.SetDefaultEndpoint(id, role);
                    if (hr != 0) throw new InvalidOperationException("Windows rechazó el cambio (HRESULT 0x" + hr.ToString("X8") + ")");
                }
            }
            finally { Release(pc); }
            string now = DefaultId();
            if (now != id) throw new InvalidOperationException("Windows no confirmó el cambio de dispositivo");
            sb.Append("\"ok\":true,\"default\":").Append(Q(now));
        }

        // ---------- Core Audio ----------
        static IAudioEndpointVolume OpenEndpoint(out IMMDevice dev)
        {
            IMMDeviceEnumerator en = (IMMDeviceEnumerator)(new MMDeviceEnumeratorCom());
            try
            {
                en.GetDefaultAudioEndpoint(0, 0, out dev); // eRender, eConsole
                Guid iid = IidEndpoint; object o;
                dev.Activate(ref iid, 23, IntPtr.Zero, out o); // CLSCTX_ALL
                return (IAudioEndpointVolume)o;
            }
            finally { Release(en); }
        }

        // Recorre las sesiones del dispositivo de salida predeterminado.
        static void Each(SessionVisitor visit, Action<Exception> onError)
        {
            IMMDeviceEnumerator en = null; IMMDevice dev = null; object mo = null; IAudioSessionEnumerator se = null;
            try
            {
                en = (IMMDeviceEnumerator)(new MMDeviceEnumeratorCom());
                en.GetDefaultAudioEndpoint(0, 0, out dev);
                Guid iid = IidMgr2;
                dev.Activate(ref iid, 23, IntPtr.Zero, out mo);
                IAudioSessionManager2 mgr = (IAudioSessionManager2)mo;
                mgr.GetSessionEnumerator(out se);
                int n; se.GetCount(out n);
                for (int i = 0; i < n; i++)
                {
                    object so = null;
                    try
                    {
                        se.GetSession(i, out so);
                        IAudioSessionControl2 c = (IAudioSessionControl2)so;
                        ISimpleAudioVolume v = (ISimpleAudioVolume)so;
                        int state; c.GetState(out state);
                        uint pid = 0; try { c.GetProcessId(out pid); } catch (COMException) { }
                        bool system = c.IsSystemSoundsSession() == 0;
                        if (!visit(v, state, pid, system)) break;
                    }
                    catch (COMException) { }
                    finally { Release(so); }
                }
            }
            catch (Exception e)
            {
                if (onError != null) onError(e); else throw;
            }
            finally { Release(se); Release(mo); Release(dev); Release(en); }
        }

        static void Release(object o)
        {
            if (o != null && Marshal.IsComObject(o)) { try { Marshal.ReleaseComObject(o); } catch (Exception) { } }
        }

        // ---------- nombres de aplicación ----------
        static string KeyOf(uint pid, bool system)
        {
            string key, name, note;
            Resolve(pid, system, out key, out name, out note);
            return key;
        }

        static void Resolve(uint pid, bool system, out string key, out string name, out string note)
        {
            note = null;
            if (system) { key = "system"; name = "Sonidos del sistema"; return; }
            if (pid == 0) { key = "pid:0"; name = "Sesión sin proceso"; note = "Windows no informó el proceso"; return; }
            try
            {
                using (Process p = Process.GetProcessById((int)pid))
                {
                    string pn = p.ProcessName;
                    key = pn.ToLowerInvariant();
                    string f;
                    if (Friendly.TryGetValue(key, out f)) name = f;
                    else
                    {
                        name = pn;
                        try
                        {
                            string d = p.MainModule.FileVersionInfo.FileDescription;
                            if (!string.IsNullOrEmpty(d)) name = d.Trim();
                        }
                        catch (Exception) { note = "Nombre amigable no disponible"; }
                    }
                }
            }
            catch (Exception)
            {
                key = "pid:" + pid; name = "Proceso " + pid; note = "No se pudo leer el nombre del proceso";
            }
        }

        // ---------- JSON mínimo ----------
        static string Q(string s)
        {
            StringBuilder b = new StringBuilder("\"");
            foreach (char c in s)
            {
                if (c == '"') b.Append("\\\"");
                else if (c == '\\') b.Append("\\\\");
                else if (c < 32) b.Append("\\u").Append(((int)c).ToString("x4"));
                else b.Append(c);
            }
            return b.Append("\"").ToString();
        }
    }
}
