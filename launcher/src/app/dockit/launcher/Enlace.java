package app.dockit.launcher;

// Conexión con la PC por WiFi (server/modules/wifi/index.js). Abre un puerto en el propio celular (127.0.0.1) y pasa cada
// conexión a la PC por TLS. Así la página sigue siendo http://127.0.0.1, que para Android es un origen seguro (service
// worker), y lo que sale al WiFi va siempre cifrado.
//   - Solo se acepta el certificado cuya huella quedó guardada al vincular.
//   - La llave cambia cada vez que se abre la app y viaja en una cookie: otra app del celular que encuentre el puerto no
//     puede usar Dockit.
//   - El WiFi de un celular se corta sin avisar (ahorro de energía, señal débil): una conexión que no contesta se cierra
//     (vigilar) y la página abre otra. Se sale siempre por el WiFi, aunque Android prefiera los datos móviles.
// Nada de esta clase toca la pantalla. Todo lo que usa la red bloquea: se llama desde hilos aparte.

import android.content.Context;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.security.SecureRandom;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

class Enlace {
    static final int PUERTO_PC = 3443, PUERTO_LOCAL = 3001;
    // Sin respuesta a un pedido (la página espera 15 s) y sin nada de nada (la PC cierra a los 60 s lo que no se usa).
    static int SIN_RESPUESTA_MS = 20000, QUIETA_MS = 75000, VIGILAR_MS = 2000;

    interface Aviso { void desvinculado(); }

    static class Pc { String dir, nombre, huella; int puerto; }

    // Una conexión de la página y la suya con la PC.
    private static class Paso {
        final Socket c, crudo;
        final SSLSocket s;
        volatile long pedido = 0, ultimo = ahora();   // pedido: desde cuándo se espera una respuesta; 0, no se espera
        Paso(Socket c, Tls t) { this.c = c; s = t.s; crudo = t.crudo; }
        // Primero la de abajo: cerrar TLS sobre una red muerta puede quedar esperando.
        void cerrar() { Enlace.cerrar(c); Enlace.cerrar(crudo); Enlace.cerrar(s); }
    }
    private static class Tls { Socket crudo; SSLSocket s; void cerrar() { Enlace.cerrar(crudo); Enlace.cerrar(s); } }
    private static long ahora() { return System.nanoTime() / 1000000; }

    private final List<Paso> pasos = new CopyOnWriteArrayList<Paso>();
    private final ConnectivityManager redes;
    private final SharedPreferences datos;
    private final Aviso aviso;
    private final ExecutorService hilos = Executors.newCachedThreadPool();
    final String llave = azar(16);
    private ServerSocket puerta;
    private SSLContext tls;
    private long buscado = 0;

    Enlace(Context c, Aviso a) { redes = (ConnectivityManager) c.getSystemService(Context.CONNECTIVITY_SERVICE); datos = c.getSharedPreferences("wifi", Context.MODE_PRIVATE); aviso = a; }

    static String azar(int n) { byte[] b = new byte[n]; new SecureRandom().nextBytes(b); return Srp.hex(b); }

    boolean vinculado() { return datos.getString("token", null) != null; }
    void olvidar() { datos.edit().clear().apply(); synchronized (this) { tls = null; } }

    // ---------- Cable ----------
    // ¿Contesta Dockit por el adb reverse?
    static boolean usb() {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL("http://127.0.0.1:3000/api/meta").openConnection();
            c.setConnectTimeout(1500);
            c.setReadTimeout(1500);
            return c.getResponseCode() == 200;
        } catch (IOException e) { return false; }
        finally { if (c != null) c.disconnect(); }
    }

    // ---------- Red ----------
    // La red de la casa. Sin esto, si el WiFi anda mal Android puede pasar la app a los datos móviles, y ahí no está la PC.
    // null: no hay (por ejemplo, el celular comparte su red) y decide Android.
    private Network casa() {
        try {
            for (Network n : redes.getAllNetworks()) {
                NetworkCapabilities k = redes.getNetworkCapabilities(n);
                if (k != null && !k.hasTransport(NetworkCapabilities.TRANSPORT_VPN) && (k.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || k.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET))) return n;
            }
        } catch (RuntimeException e) { /* decide Android */ }
        return null;
    }

    // ---------- Buscar la PC ----------
    // Pregunta por UDP a toda la red. Con huella, solo vale esa PC; sin huella, la primera que conteste.
    Pc buscar(String huella) {
        DatagramSocket s = null;
        try {
            s = new DatagramSocket();
            s.setBroadcast(true);
            Network red = casa();
            // Android 5.0 no puede atar esta búsqueda a una red (sí las conexiones): sale por la que elija Android.
            if (red != null && Build.VERSION.SDK_INT >= 22) try { red.bindSocket(s); } catch (IOException e) { /* una VPN puede no dejar */ }
            s.setSoTimeout(500);
            byte[] q = "DOCKIT1?".getBytes("UTF-8"), b = new byte[1024];
            for (int i = 0; i < 3; i++) {
                for (InetAddress a : difusion()) try { s.send(new DatagramPacket(q, q.length, a, PUERTO_PC)); } catch (IOException e) { /* esa red no */ }
                long hasta = System.currentTimeMillis() + 1000;
                try {
                    while (System.currentTimeMillis() < hasta) {
                        DatagramPacket p = new DatagramPacket(b, b.length);
                        s.receive(p);
                        Pc pc = leer(p);
                        if (pc != null && (huella == null || huella.equals(pc.huella))) return pc;
                    }
                } catch (SocketTimeoutException e) { /* otra vuelta */ }
            }
        } catch (IOException e) { /* sin red */ }
        finally { if (s != null) s.close(); }
        return null;
    }
    private static Pc leer(DatagramPacket p) throws IOException {
        try {
            JSONObject o = new JSONObject(new String(p.getData(), 0, p.getLength(), "UTF-8"));
            if (o.optInt("dockit") != 1) return null;
            Pc pc = new Pc();
            pc.dir = p.getAddress().getHostAddress();
            pc.puerto = o.getInt("puerto");
            if (pc.puerto < 1 || pc.puerto > 65535) return null;
            pc.nombre = o.optString("nombre");
            pc.huella = o.optString("huella");
            return pc;
        } catch (JSONException e) { return null; }   // no es Dockit
    }
    private static List<InetAddress> difusion() throws IOException {
        List<InetAddress> l = new ArrayList<InetAddress>();
        for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
            try {
                if (!n.isUp() || n.isLoopback()) continue;
                for (InterfaceAddress a : n.getInterfaceAddresses()) if (a.getBroadcast() != null) l.add(a.getBroadcast());
            } catch (IOException e) { /* se saltea */ }
        }
        l.add(InetAddress.getByName("255.255.255.255"));
        return l;
    }

    // ---------- TLS ----------
    // Con huella: rechaza cualquier otro certificado. Sin huella (solo al vincular) lo acepta: ahí lo valida el código.
    private static SSLContext contexto(final String huella) throws Exception {
        SSLContext c = SSLContext.getInstance("TLS");
        c.init(null, new TrustManager[] { new X509TrustManager() {
            public void checkClientTrusted(X509Certificate[] l, String t) throws CertificateException { throw new CertificateException(); }
            public void checkServerTrusted(X509Certificate[] l, String t) throws CertificateException {
                String h;
                try { h = Srp.hex(Srp.sha(l[0].getEncoded())); } catch (Exception e) { throw new CertificateException(e); }
                if (huella != null && !huella.equals(h)) throw new CertificateException("No es la PC vinculada");
            }
            public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
        } }, null);
        return c;
    }
    private Tls abrir(SSLContext c, String dir, int puerto) throws IOException {
        Socket s = new Socket();
        try {
            Network red = casa();
            if (red != null) try { red.bindSocket(s); } catch (IOException e) { /* una VPN puede no dejar */ }
            s.connect(new InetSocketAddress(dir, puerto), 3000);
            s.setTcpNoDelay(true);
            s.setSoTimeout(8000);
            Tls t = new Tls();
            t.crudo = s;
            t.s = (SSLSocket) c.getSocketFactory().createSocket(s, dir, puerto, true);
            t.s.startHandshake();
            return t;
        } catch (IOException e) { cerrar(s); throw e; }
    }
    private static void cerrar(Socket s) { try { s.close(); } catch (Exception e) { /* ya cerrada */ } }
    private static String linea(InputStream in) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        int c;
        while ((c = in.read()) != '\n') { if (c < 0 || b.size() > 4096) throw new IOException("corte"); b.write(c); }
        return b.toString("UTF-8");
    }
    private static void mandar(Socket s, String l) throws IOException { s.getOutputStream().write((l + "\n").getBytes("UTF-8")); s.getOutputStream().flush(); }

    // ---------- Vincular ----------
    // null si salió bien; si no, el error para conexion.html.
    String vincular(String dir, int puerto, String codigo, String nombre) {
        SSLSocket s = null;
        try {
            if (puerto <= 0) puerto = PUERTO_PC;
            s = abrir(contexto(null), dir, puerto).s;
            byte[] huella = Srp.sha(s.getSession().getPeerCertificates()[0].getEncoded());
            Srp p = new Srp(codigo, huella);
            mandar(s, "DOCKIT1 vincular");
            mandar(s, new JSONObject().put("A", p.publico()).put("nombre", nombre).toString());
            JSONObject r = new JSONObject(linea(s.getInputStream()));
            if (r.has("error")) return r.getString("error");
            mandar(s, new JSONObject().put("M1", p.responder(r.getString("s"), r.getString("B"))).toString());
            r = new JSONObject(linea(s.getInputStream()));
            if (r.has("error")) return r.getString("error");
            if (!p.esLaPc(r.getString("M2"))) return "impostor";
            datos.edit().putString("token", r.getString("token")).putString("huella", Srp.hex(huella)).putString("dir", dir).putInt("puerto", puerto).commit();
            synchronized (this) { tls = null; }
            return null;
        } catch (Exception e) { return "sin_pc"; }
        finally { if (s != null) cerrar(s); }
    }

    // ---------- Pasar las conexiones ----------
    // Conexión ya presentada con la PC, o null si no se pudo. Si la PC cambió de dirección, la vuelve a buscar.
    private Tls conectar() {
        String token = datos.getString("token", null), huella = datos.getString("huella", "");
        if (token == null) return null;
        Tls s = null;
        try {
            SSLContext c;
            synchronized (this) { if (tls == null) tls = contexto(huella); c = tls; }   // uno solo: reusa la sesión TLS
            // Dos intentos: el primero también despierta al WiFi.
            for (int i = 0; i < 2 && s == null; i++) try { s = abrir(c, datos.getString("dir", ""), datos.getInt("puerto", PUERTO_PC)); } catch (IOException e) { if (i == 0) Thread.sleep(300); }
            if (s == null) {
                synchronized (this) {   // una búsqueda cada 10 s como mucho
                    if (System.currentTimeMillis() - buscado < 10000) return null;
                    buscado = System.currentTimeMillis();
                }
                Pc pc = buscar(huella);
                if (pc == null) return null;
                s = abrir(c, pc.dir, pc.puerto);   // recién se guarda si el certificado es el de la PC
                datos.edit().putString("dir", pc.dir).putInt("puerto", pc.puerto).apply();
            }
            mandar(s.s, "DOCKIT1 " + token + " " + llave);
            String r = linea(s.s.getInputStream());
            if ("OK".equals(r)) { s.s.setSoTimeout(0); return s; }
            s.cerrar();
            if ("NO".equals(r) && token.equals(datos.getString("token", null))) { olvidar(); aviso.desvinculado(); }   // lo quitaron desde la PC
            return null;
        } catch (Exception e) { if (s != null) s.cerrar(); return null; }
    }
    boolean responde() {
        Tls s = conectar();
        if (s != null) s.cerrar();
        return s != null;
    }

    // Abre el puerto local (una sola vez) y devuelve la dirección de Dockit por WiFi, o null.
    synchronized String base() {
        if (puerta == null) {
            for (int p = PUERTO_LOCAL; p < PUERTO_LOCAL + 5 && puerta == null; p++) {
                try { puerta = new ServerSocket(p, 50, InetAddress.getByAddress(new byte[] { 127, 0, 0, 1 })); } catch (IOException e) { /* ocupado: el siguiente */ }
            }
            if (puerta == null) return null;
            final ServerSocket a = puerta;
            hilos.execute(new Runnable() {
                public void run() {
                    while (true) {
                        final Socket c;
                        // Un error suelto (demasiados archivos abiertos, por ejemplo) no puede dejar la app sin conexión.
                        try { c = a.accept(); } catch (IOException e) { if (a.isClosed()) return; dormir(500); continue; }
                        hilos.execute(new Runnable() { public void run() { pasar(c); } });
                    }
                }
            });
            hilos.execute(new Runnable() { public void run() { while (!a.isClosed()) { dormir(VIGILAR_MS); vigilar(); } } });
        }
        return "http://127.0.0.1:" + puerta.getLocalPort() + "/";
    }
    private static void dormir(int ms) { try { Thread.sleep(ms); } catch (InterruptedException e) { /* sigue */ } }
    private void vigilar() {
        long t = ahora();
        for (Paso p : pasos) if ((p.pedido != 0 && t - p.pedido > SIN_RESPUESTA_MS) || t - p.ultimo > QUIETA_MS) p.cerrar();
    }
    // Al volver a la app después de un rato: lo que quedó abierto seguramente ya no sirve.
    void renovar() { hilos.execute(new Runnable() { public void run() { for (Paso p : pasos) p.cerrar(); } }); }

    private void pasar(Socket c) {
        Tls t = conectar();
        if (t == null) { cerrar(c); return; }
        final Paso p = new Paso(c, t);
        pasos.add(p);
        hilos.execute(new Runnable() { public void run() { copiar(p, false); } });
        copiar(p, true);
        pasos.remove(p);
    }
    // ida: de la página a la PC.
    private static void copiar(Paso p, boolean ida) {
        byte[] b = new byte[16384];
        int n;
        try {
            InputStream in = (ida ? p.c : p.s).getInputStream();
            OutputStream out = (ida ? p.s : p.c).getOutputStream();
            while ((n = in.read(b)) > 0) {
                p.ultimo = ahora();
                if (!ida) p.pedido = 0; else if (p.pedido == 0) p.pedido = p.ultimo;
                out.write(b, 0, n);
                out.flush();
            }
        } catch (IOException e) { /* se cortó una de las dos */ }
        p.cerrar();
    }
}
