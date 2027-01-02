package app.dockit.launcher;

// Dockit Launcher (GUIA-ESTILO.md §11): una sola pantalla con un WebView a pantalla completa que muestra Dockit. Es una
// app común y, si se elige en Ajustes, la pantalla de inicio de Android. Se conecta con la PC de dos maneras:
//   - por cable: http://127.0.0.1:3000 (adb reverse). Si contesta, siempre se usa;
//   - por WiFi, en un equipo vinculado: http://127.0.0.1:3001, que Enlace pasa cifrado a la PC.
// Toda la interfaz es la página; acá solo hay lo que la página no puede hacer sola:
//   - pantalla siempre encendida y sin barras del sistema;
//   - elegir la conexión, vincular y esperar a la PC (assets/conexion.html);
//   - ocupar también la franja de la cámara (notch) e informarle a la página cuánto mide;
//   - window.DockitAndroid: brillo (suspensión), apps del equipo (barra lateral), márgenes del notch, pantalla de
//     inicio y vincular por WiFi (Ajustes), y control (el celular en vertical y la medida del teclado, en el control remoto).

import android.app.Activity;
import android.app.ActivityManager;
import android.app.role.RoleManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Rect;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Base64;
import android.view.DisplayCutout;
import android.view.View;
import android.view.ViewTreeObserver;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.text.Collator;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class Principal extends Activity {
    static final String USB = "http://127.0.0.1:3000/";
    static final String LOCAL = "file:///android_asset/conexion.html";
    static final int REVISAR_MS = 4000;
    static final int WEBVIEW_MINIMO = 84;
    static final int ICONO = 96;

    WebView web;
    final Handler h = new Handler();
    // La página cargada es la de Dockit: el puente solo responde ahí. Ojo: addJavascriptInterface llega también a
    // los iframes; Dockit no usa iframes de terceros y no tiene que usarlos.
    volatile boolean propia = false;
    volatile boolean local = false;     // se está viendo conexion.html: el otro puente (Conexion) solo responde ahí
    enum Modo { NADA, USB, WIFI, VINCULAR, ESPERAR, VERSION }
    volatile Modo modo = Modo.NADA;
    volatile String base = USB;         // dirección de Dockit en uso
    String dato = "";                   // texto o dato para conexion.html
    static Enlace enlace;               // uno por proceso: sobrevive a que Android recree la pantalla
    static volatile Principal visible;
    static Principal viva;              // la pantalla que tiene la página: nunca dos a la vez (unica)
    boolean celular = false, revisando = false, siguioIgual = false;
    int seguidas = 0;                   // revisiones seguidas con la misma novedad (cable que aparece o se va)
    volatile boolean inicio = false;    // Dockit es la pantalla de inicio de Android
    long pedido = 0;                    // cuándo se le preguntó
    volatile boolean vinculando = false;
    boolean eligiendo = false;          // Android está preguntando por la pantalla de inicio
    boolean aPedido = false;            // se tocó «Vincular por WiFi» en Ajustes: no volver solo al cable
    WifiManager.WifiLock despierto;     // por WiFi y con la app a la vista, el WiFi no se duerme
    long pausada = 0;                   // cuándo se dejó de ver la app
    SharedPreferences datos;            // "cable": este equipo ya se usó por USB
    volatile String cache = null;   // lista de apps ya armada (Puente.apps)
    volatile long cacheAt = 0;
    volatile String margenes = "0,0,0";   // franja de la cámara a la izquierda, a la derecha y arriba, en dp (Puente.margenes)

    // Cada 4 s, con la app a la vista: si volvió la PC, si se enchufó el cable o si hay que pasar a WiFi.
    final Runnable revisar = new Runnable() {
        public void run() { h.postDelayed(this, REVISAR_MS); revisar(); }
    };

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (!unica()) return;
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        // chrome://inspect por USB, solo en la APK compilada con -Depurar.
        WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);

        datos = getSharedPreferences("app", MODE_PRIVATE);
        celular = getResources().getConfiguration().smallestScreenWidthDp < 600;
        visible = this;
        if (enlace == null) enlace = new Enlace(getApplicationContext(), new Enlace.Aviso() {
            public void desvinculado() {
                final Principal p = visible;
                if (p != null) p.runOnUiThread(new Runnable() {
                    public void run() { if (p.modo == Modo.WIFI || p.modo == Modo.ESPERAR) p.mostrar(Modo.VINCULAR, "Este dispositivo se quitó desde la PC."); }
                });
            }
        });
        verInicio();
        WifiManager wm = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
        if (wm != null) {
            despierto = wm.createWifiLock(Build.VERSION.SDK_INT >= 29 ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY : WifiManager.WIFI_MODE_FULL_HIGH_PERF, "dockit");
            despierto.setReferenceCounted(false);
        }

        web = new WebView(this);
        web.setBackgroundColor(0xFF0F0F11);   // --bg: sin destello blanco al cargar
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(false);
        s.setTextZoom(100);   // ignora el tamaño de letra de Android: la guía fija los tamaños
        s.setUserAgentString(s.getUserAgentString() + " DockitLauncher/" + version());   // la PC ofrece la app nueva

        web.setWebViewClient(new Cliente());
        web.addJavascriptInterface(new Puente(), "DockitAndroid");
        web.addJavascriptInterface(new Conexion(), "DockitConexion");
        setContentView(web);
        usarNotch();
        pantallaCompleta();
        vigilarBarras();

        empezar();   // siempre de cero (stateNotNeeded)
    }

    // Android puede abrir Dockit dos veces: como pantalla de inicio y desde su ícono (son dos tareas). Cada una cargaría
    // la página entera, y hay tablets con 1 GB. Queda una sola: la de inicio le gana a la otra; desde el ícono, se vuelve
    // a la que ya está. false = esta se cierra sin cargar nada (web queda en null).
    boolean unica() {
        Principal otra = viva;
        if (otra != null && otra != this && !otra.isFinishing() && !otra.isDestroyed()) {
            if (!getIntent().hasCategory(Intent.CATEGORY_HOME)) {
                for (ActivityManager.AppTask t : ((ActivityManager) getSystemService(ACTIVITY_SERVICE)).getAppTasks()) {
                    ActivityManager.RecentTaskInfo i = t.getTaskInfo();
                    if (i == null || i.persistentId != otra.getTaskId()) continue;
                    t.moveToFront();
                    finish();
                    return false;
                }
            }
            otra.finish();
        }
        viva = this;
        return true;
    }

    int version() { try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionCode; } catch (PackageManager.NameNotFoundException e) { return 0; } }

    // ---------- Pantalla de inicio ----------
    // Dockit se ofrece como pantalla de inicio solo si se pide en Ajustes: la actividad .Inicio viene apagada y así
    // Android nunca pregunta. Quien elige es Android; si no se elige Dockit, se vuelve a apagar.
    void ofrecerInicio(boolean si) {
        ComponentName c = new ComponentName(this, "app.dockit.launcher.Inicio");
        boolean ahora = getPackageManager().getComponentEnabledSetting(c) == PackageManager.COMPONENT_ENABLED_STATE_ENABLED;   // sin tocar: apagada (manifiesto)
        if (si != ahora) getPackageManager().setComponentEnabledSetting(c,
            si ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
    }
    boolean esInicio() {
        ResolveInfo r = getPackageManager().resolveActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), PackageManager.MATCH_DEFAULT_ONLY);
        return r != null && getPackageName().equals(r.activityInfo.packageName);
    }
    // Como pantalla de inicio no aparece entre las apps recientes; como app común, sí.
    void verInicio() {
        boolean antes = inicio;
        inicio = esInicio();
        for (ActivityManager.AppTask t : ((ActivityManager) getSystemService(ACTIVITY_SERVICE)).getAppTasks()) t.setExcludeFromRecents(inicio);
        if (inicio != antes && propia) web.evaluateJavascript("window.SK&&SK.emit&&SK.emit('pantalla-inicio')", null);
    }
    void usarInicio(boolean si) {
        if (!si) { ofrecerInicio(false); verInicio(); return; }
        ofrecerInicio(true);
        eligiendo = true;
        try {
            pedido = System.currentTimeMillis();
            if (Build.VERSION.SDK_INT >= 29) {
                RoleManager r = (RoleManager) getSystemService(ROLE_SERVICE);
                if (r != null && r.isRoleAvailable(RoleManager.ROLE_HOME)) { startActivityForResult(r.createRequestRoleIntent(RoleManager.ROLE_HOME), 1); return; }
            }
        } catch (ActivityNotFoundException e) { /* en los Ajustes de Android */ }
        elegirEnAjustes();
    }
    void elegirEnAjustes() {
        ofrecerInicio(true);
        eligiendo = true;
        try { startActivity(new Intent(Settings.ACTION_HOME_SETTINGS)); } catch (ActivityNotFoundException e) { eligiendo = false; ofrecerInicio(false); }
    }
    // Con «No volver a preguntar» marcado, Android contesta que no sin mostrar nada: se elige en sus Ajustes. Con post,
    // porque onResume viene después y daría por terminada la elección.
    @Override
    protected void onActivityResult(int cod, int res, Intent i) {
        super.onActivityResult(cod, res, i);
        if (cod == 1 && res != RESULT_OK && System.currentTimeMillis() - pedido < 700) h.post(new Runnable() { public void run() { elegirEnAjustes(); } });
    }

    // ---------- Conexión ----------
    void empezar() {
        Matcher m = Pattern.compile("Chrome/(\\d+)").matcher(web.getSettings().getUserAgentString());
        if (!siguioIgual && m.find() && Integer.parseInt(m.group(1)) < WEBVIEW_MINIMO) { mostrar(Modo.VERSION, m.group(1)); return; }
        new Thread(new Runnable() {
            public void run() {
                final boolean usb = Enlace.usb(), vinculado = enlace.vinculado();
                runOnUiThread(new Runnable() {
                    public void run() {
                        if (isDestroyed()) return;
                        if (usb) abrir(Modo.USB);
                        else if (vinculado) abrir(Modo.WIFI);
                        else if (!celular && datos.getBoolean("cable", false)) abrir(Modo.USB);   // tablet que se usa por cable: lo guardado o, si no hay nada, la espera
                        else mostrar(Modo.VINCULAR, "");
                    }
                });
            }
        }).start();
    }
    void mantenerWifi(boolean aLaVista) {
        if (despierto == null) return;
        boolean si = aLaVista && (modo == Modo.WIFI || (modo == Modo.ESPERAR && enlace.vinculado()));
        try { if (si) despierto.acquire(); else if (despierto.isHeld()) despierto.release(); } catch (RuntimeException e) { /* sin permiso: sigue como antes */ }
    }
    void abrir(Modo m) {
        final String b = m == Modo.WIFI ? enlace.base() : USB;
        if (b == null) { mostrar(Modo.ESPERAR, "wifi"); return; }
        if (m == Modo.USB) datos.edit().putBoolean("cable", true).apply();   // solo se llega con el cable andando, o si ya estaba
        modo = m; base = b; seguidas = 0; local = false; aPedido = false;
        mantenerWifi(true);
        // Las cookies no distinguen puertos: por cable la llave se borra antes de cargar, para que no le llegue a quien
        // conteste en el 3000.
        String valor = m == Modo.WIFI ? enlace.llave + "; path=/; HttpOnly; SameSite=Strict" : "; path=/; Max-Age=0";
        CookieManager.getInstance().setCookie(b, "sk_llave=" + valor, new ValueCallback<Boolean>() {
            public void onReceiveValue(Boolean v) { if (!isDestroyed() && b.equals(base) && (modo == Modo.USB || modo == Modo.WIFI)) web.loadUrl(b); }
        });
    }
    // conexion.html: vincular, esperar a la PC o aviso de WebView viejo.
    void mostrar(Modo m, String d) {
        WindowManager.LayoutParams p = getWindow().getAttributes();   // si se cayó en plena suspensión, que no quede a oscuras
        p.screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
        getWindow().setAttributes(p);
        propia = false; modo = m; dato = d; seguidas = 0;
        mantenerWifi(true);
        if (local) decirModo(); else web.loadUrl(LOCAL);
    }
    void vincularAPedido() { aPedido = true; mostrar(Modo.VINCULAR, ""); }
    void decirModo() {
        String n = modo == Modo.VERSION ? "version" : modo == Modo.ESPERAR ? "esperar" : "vincular";
        web.evaluateJavascript("modo('" + n + "'," + JSONObject.quote(dato) + "," + aPedido + ")", null);
    }
    void revisar() {
        final Modo antes = modo;
        // La tablet sin vincular solo usa el cable: no hay nada que revisar mientras anda.
        if (revisando || antes == Modo.NADA || antes == Modo.VERSION || (!celular && antes == Modo.USB && !enlace.vinculado())) return;
        revisando = true;
        new Thread(new Runnable() {
            public void run() {
                final boolean usb = Enlace.usb(), vinculado = enlace.vinculado();
                final boolean wifi = !usb && vinculado && (antes == Modo.ESPERAR || (antes == Modo.USB && seguidas > 0)) && enlace.responde();
                final Enlace.Pc pc = (!usb || aPedido) && antes == Modo.VINCULAR ? enlace.buscar(null) : null;
                runOnUiThread(new Runnable() { public void run() { revisando = false; if (!isDestroyed() && modo == antes) novedad(usb, vinculado, wifi, pc); } });
            }
        }).start();
    }
    void novedad(boolean usb, boolean vinculado, boolean wifi, Enlace.Pc pc) {
        if (modo == Modo.ESPERAR || modo == Modo.VINCULAR) {
            if (usb && !aPedido) abrir(Modo.USB);
            else if (wifi) abrir(Modo.WIFI);
            else if (pc != null) encontrada(pc);
            return;
        }
        if (usb == (modo == Modo.USB)) { seguidas = 0; return; }
        if (++seguidas < 2) return;   // dos veces seguidas: un corte de un momento no recarga la página
        if (usb) abrir(Modo.USB);
        else if (wifi) abrir(Modo.WIFI);
        else if (celular && !vinculado) mostrar(Modo.VINCULAR, "Se perdió la conexión por cable.");
    }
    void encontrada(Enlace.Pc pc) {
        try { web.evaluateJavascript("encontrada(" + new JSONObject().put("dir", pc.dir).put("puerto", pc.puerto).put("nombre", pc.nombre) + ")", null); }
        catch (org.json.JSONException e) { /* no pasa */ }
    }

    // window.DockitConexion: solo para conexion.html. Corre en un hilo aparte.
    class Conexion {
        @JavascriptInterface
        public void lista() {
            runOnUiThread(new Runnable() { public void run() { if (local) { decirModo(); if (modo == Modo.VINCULAR) revisar(); } } });
        }
        @JavascriptInterface
        public void vincular(final String dir, final int puerto, final String codigo) {
            if (!local || vinculando || dir == null || codigo == null) return;
            vinculando = true;
            new Thread(new Runnable() {
                public void run() {
                    String n = Build.VERSION.SDK_INT >= 25 ? Settings.Global.getString(getContentResolver(), "device_name") : null;
                    final String e = enlace.vincular(dir, puerto, codigo, n == null || n.isEmpty() ? Build.MODEL : n);
                    runOnUiThread(new Runnable() {
                        public void run() {
                            vinculando = false;
                            if (isDestroyed() || modo != Modo.VINCULAR) return;
                            if (e == null) abrir(Modo.WIFI); else web.evaluateJavascript("resultado(" + JSONObject.quote(e) + ")", null);
                        }
                    });
                }
            }).start();
        }
        @JavascriptInterface
        public void irAVincular() { runOnUiThread(new Runnable() { public void run() { if (local) { aPedido = enlace.vinculado(); mostrar(Modo.VINCULAR, ""); } } }); }
        @JavascriptInterface
        public void volver() { runOnUiThread(new Runnable() { public void run() { if (local && aPedido) { aPedido = false; empezar(); } } }); }
        @JavascriptInterface
        public void seguir() { runOnUiThread(new Runnable() { public void run() { if (local) { siguioIgual = true; empezar(); } } }); }
        @JavascriptInterface
        public void actualizar() {
            if (!local) return;
            // Quién trae el WebView: desde Android 8 se pregunta; en Android 7 es Chrome, si está activado.
            String paq = "com.google.android.webview";
            if (Build.VERSION.SDK_INT >= 26 && WebView.getCurrentWebViewPackage() != null) paq = WebView.getCurrentWebViewPackage().packageName;
            else if (Build.VERSION.SDK_INT >= 24) try { if (getPackageManager().getApplicationInfo("com.android.chrome", 0).enabled) paq = "com.android.chrome"; } catch (PackageManager.NameNotFoundException e) { /* sin Chrome */ }
            for (String d : new String[] { "market://details?id=", "https://play.google.com/store/apps/details?id=" })
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(d + paq))); return; } catch (ActivityNotFoundException e) { /* sin Play Store: con el navegador */ }
        }
    }

    // Android 9 en adelante: la ventana ocupa la franja de la cámara en los bordes cortos. La página corre su contenido
    // con los márgenes que se le informan; cambian de lado al dar vuelta el celular.
    void usarNotch() {
        if (Build.VERSION.SDK_INT < 28) return;
        WindowManager.LayoutParams p = getWindow().getAttributes();
        p.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        getWindow().setAttributes(p);
        web.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            public WindowInsets onApplyWindowInsets(View v, WindowInsets i) {
                DisplayCutout c = i.getDisplayCutout();
                float d = getResources().getDisplayMetrics().density;
                String m = c == null ? "0,0,0" : Math.round(c.getSafeInsetLeft() / d) + "," + Math.round(c.getSafeInsetRight() / d) + "," + Math.round(c.getSafeInsetTop() / d);
                if (!m.equals(margenes)) {
                    margenes = m;
                    if (propia) web.evaluateJavascript("window.SK&&SK.formato&&SK.formato()", null);
                }
                return v.onApplyWindowInsets(i);
            }
        });
    }

    @Override protected void onResume() { super.onResume(); if (web == null) return; visible = this;
        if (pausada != 0 && SystemClock.elapsedRealtime() - pausada > 15000) enlace.renovar();
        pausada = 0;
        mantenerWifi(true);
        web.onResume(); pantallaCompleta();
        eligiendo = false;
        if (!esInicio()) ofrecerInicio(false);   // no se eligió, o después se eligió otra
        verInicio(); h.removeCallbacks(revisar); h.postDelayed(revisar, REVISAR_MS);
        if (controlando) { h.removeCallbacks(mirarTeclado); h.post(mirarTeclado); } }
    @Override protected void onPause() { h.removeCallbacks(revisar); h.removeCallbacks(mirarTeclado); if (web != null) { web.onPause(); mantenerWifi(false); pausada = SystemClock.elapsedRealtime(); } super.onPause(); }
    @Override protected void onDestroy() { h.removeCallbacksAndMessages(null); if (visible == this) visible = null; if (viva == this) viva = null; if (web != null) web.destroy(); super.onDestroy(); }

    // Botón Inicio estando ya en Dockit: vuelve a la pantalla Inicio de Dockit.
    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        if (propia && i.hasCategory(Intent.CATEGORY_HOME)) web.evaluateJavascript("window.SK&&SK.ir&&SK.ir('inicio')", null);
    }

    // Atrás. Como pantalla de inicio solo cierra la ventana abierta, nunca sale de Dockit. Si no, como en cualquier app:
    // cierra la ventana, vuelve a Inicio y, desde ahí, sale.
    static final String ATRAS = "(function(){var S=window.SK;if(!S||!S.ventana)return false;"
        + "if(S.ventana.abierta()){S.ventana.cerrar();return true}"
        + "if(S.pantallaActual()!=='inicio'){S.ir('inicio');return true}return false})()";
    @Override
    public void onBackPressed() {
        if (vinculando) return;
        if (local && aPedido) { aPedido = false; empezar(); return; }
        if (inicio) { if (propia) web.evaluateJavascript("window.SK&&SK.ventana&&SK.ventana.cerrar()", null); return; }
        if (!propia) { moveTaskToBack(true); return; }
        web.evaluateJavascript(ATRAS, new ValueCallback<String>() {
            public void onReceiveValue(String v) { if (!"true".equals(v)) moveTaskToBack(true); }
        });
    }

    @Override
    public void onWindowFocusChanged(boolean foco) {
        super.onWindowFocusChanged(foco);
        if (foco && web != null) pantallaCompleta();
    }

    // Al abrirse el teclado, Android muestra las barras de navegación y saca el modo inmersivo; al cerrarse no lo
    // devuelve solo. Se vuelve a pedir cuando el teclado se cierra, y si las barras aparecen con el teclado cerrado
    // (gesto desde el borde), a los 2 s.
    boolean teclado = false;
    int tapado = 0;   // lo que tapa el teclado, en milésimos del alto
    boolean controlando = false;
    // Se le dice a la página, que acomoda el control remoto arriba del teclado. Android no siempre avisa cuando se abre o
    // se cierra: mientras se ve el control, se mira cada tanto.
    final Runnable mirarTeclado = new Runnable() { public void run() { avisarTeclado(); h.postDelayed(this, 300); } };
    void avisarTeclado() {
        View d = getWindow().getDecorView();
        int alto = d.getHeight(), t;
        if (alto <= 0) return;
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsets i = d.getRootWindowInsets();
            t = i == null ? 0 : i.getInsets(WindowInsets.Type.ime()).bottom;
        } else {
            Rect r = new Rect();
            d.getWindowVisibleDisplayFrame(r);
            t = alto - r.bottom;
        }
        t = t * 1000 / alto;
        if (t < 150) t = 0;   // las barras de Android
        if (t == tapado && t == 0) return;   // abierto se repite: la página pudo haberlo abierto recién
        tapado = t;
        if (propia) web.evaluateJavascript("window.SK&&SK.teclado&&SK.teclado(" + t / 1000.0 + ")", null);
    }
    // En el control remoto, el celular se puede usar también en vertical (todo lo demás, siempre horizontal) y Android
    // informa lo que tapa el teclado: con adjustNothing, el del manifiesto, no lo hace.
    void enControl(boolean si) {
        h.removeCallbacks(mirarTeclado);
        tapado = 0;
        controlando = si;
        if (si) h.post(mirarTeclado);
        getWindow().setSoftInputMode(si ? WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE : WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING);
        if (!celular) return;
        int o = si ? ActivityInfo.SCREEN_ORIENTATION_SENSOR : ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE;
        if (getRequestedOrientation() != o) setRequestedOrientation(o);
    }
    final Runnable ocultarBarras = new Runnable() { public void run() { if (!teclado) pantallaCompleta(); } };

    void vigilarBarras() {
        final View d = getWindow().getDecorView();
        d.getViewTreeObserver().addOnGlobalLayoutListener(new ViewTreeObserver.OnGlobalLayoutListener() {
            public void onGlobalLayout() {
                Rect r = new Rect();
                d.getWindowVisibleDisplayFrame(r);
                boolean ahora = d.getHeight() - r.height() > d.getHeight() / 4;   // el teclado tapa más de un cuarto
                if (teclado && !ahora) { h.removeCallbacks(ocultarBarras); h.postDelayed(ocultarBarras, 300); }
                teclado = ahora;
            }
        });
        d.setOnSystemUiVisibilityChangeListener(new View.OnSystemUiVisibilityChangeListener() {
            public void onSystemUiVisibilityChange(int v) {
                if ((v & View.SYSTEM_UI_FLAG_HIDE_NAVIGATION) == 0) { h.removeCallbacks(ocultarBarras); h.postDelayed(ocultarBarras, 2000); }
            }
        });
    }

    void pantallaCompleta() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    boolean esPropia(String url) { return url != null && (modo == Modo.USB || modo == Modo.WIFI) && url.startsWith(base); }

    class Cliente extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView v, String url) {
            if (esPropia(url) || LOCAL.equals(url)) return false;
            // Cualquier otra dirección se abre afuera (Chrome): el puente queda solo para Dockit.
            try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (ActivityNotFoundException e) { /* nada que la abra */ }
            return true;
        }
        @Override
        public void onPageStarted(WebView v, String url, Bitmap ico) { enControl(false); propia = esPropia(url); local = LOCAL.equals(url); }
        // Sin historial: la página de espera no queda atrás de Dockit.
        @Override
        public void onPageFinished(WebView v, String url) { v.clearHistory(); }
        @Override
        public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
            if (r.isForMainFrame()) cortada();
        }
        // Android 5 solo conoce esta forma, y la usa solo para la página principal. Desde Android 6 se usa la de arriba.
        @Override
        public void onReceivedError(WebView v, int cod, String texto, String url) {
            if (Build.VERSION.SDK_INT < 23 && esPropia(url)) cortada();
        }
        void cortada() { if (modo == Modo.USB || modo == Modo.WIFI) mostrar(Modo.ESPERAR, enlace.vinculado() ? "wifi" : "usb"); }
    }

    // window.DockitAndroid. Corre en un hilo aparte: lo que toca la ventana va con runOnUiThread.
    class Puente {
        @JavascriptInterface
        public int version() { return 4; }

        // Pantalla de inicio y WiFi, en la ventana de Ajustes (web/components/equipo.js).
        @JavascriptInterface
        public boolean esInicio() { return inicio; }
        @JavascriptInterface
        public void usarInicio(final boolean si) { if (propia) runOnUiThread(new Runnable() { public void run() { Principal.this.usarInicio(si); } }); }
        @JavascriptInterface
        public boolean vinculado() { return enlace.vinculado(); }
        @JavascriptInterface
        public void vincular() { if (propia) runOnUiThread(new Runnable() { public void run() { vincularAPedido(); } }); }

        // "usb" o "wifi" (web/nucleo/api.js): por WiFi la página no ofrece lo que la PC no permite.
        @JavascriptInterface
        public String conexion() { return modo == Modo.WIFI ? "wifi" : "usb"; }

        // Se abrió o se cerró el control remoto.
        @JavascriptInterface
        public void control(final boolean si) { if (propia) runOnUiThread(new Runnable() { public void run() { enControl(si); } }); }

        // Franja de la cámara en dp: "izquierda,derecha,arriba" (web/nucleo/formato.js).
        @JavascriptInterface
        public String margenes() { return margenes; }

        // Brillo de la pantalla: 0 a 1, o -1 para volver al de Android. Dockit lo baja en la suspensión.
        @JavascriptInterface
        public void brillo(final double valor) {
            if (!propia || Double.isNaN(valor)) return;
            runOnUiThread(new Runnable() {
                public void run() {
                    WindowManager.LayoutParams p = getWindow().getAttributes();
                    p.screenBrightness = valor < 0 ? WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE : (float) Math.max(0.01, Math.min(1, valor));
                    getWindow().setAttributes(p);
                }
            });
        }

        // Apps del equipo que se pueden abrir: [{ paquete, nombre, icono (PNG en data URL) }], por nombre.
        @JavascriptInterface
        public String apps() {
            if (!propia) return "[]";
            // Se arma una vez y se reusa 5 min: el puente es sincrónico y los íconos cuestan.
            if (cache != null && System.currentTimeMillis() - cacheAt < 300000) return cache;
            PackageManager pm = getPackageManager();
            Intent i = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
            List<String[]> l = new ArrayList<String[]>();
            List<ResolveInfo> rs = pm.queryIntentActivities(i, 0);
            final java.util.Map<String, ResolveInfo> por = new java.util.HashMap<String, ResolveInfo>();
            for (ResolveInfo r : rs) {
                String paq = r.activityInfo.packageName;
                if (paq.equals(getPackageName()) || por.containsKey(paq)) continue;
                por.put(paq, r);
                l.add(new String[] { paq, String.valueOf(r.loadLabel(pm)) });   // la etiqueta, una sola vez
            }
            final Collator col = Collator.getInstance();
            Collections.sort(l, new Comparator<String[]>() { public int compare(String[] a, String[] b) { return col.compare(a[1], b[1]); } });
            JSONArray out = new JSONArray();
            for (String[] x : l) {
                try {
                    JSONObject o = new JSONObject();
                    o.put("paquete", x[0]);
                    o.put("nombre", x[1]);
                    o.put("icono", icono(por.get(x[0]).loadIcon(pm)));
                    out.put(o);
                } catch (Exception e) { /* se saltea esa app */ }
            }
            cache = out.toString();
            cacheAt = System.currentTimeMillis();
            return cache;
        }

        @JavascriptInterface
        public boolean abrir(String paquete) {
            if (!propia || paquete == null) return false;
            Intent i = getPackageManager().getLaunchIntentForPackage(paquete);
            if (i == null) return false;
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try { startActivity(i); return true; } catch (Exception e) { return false; }
        }
    }

    static String icono(Drawable d) {
        Bitmap b = Bitmap.createBitmap(ICONO, ICONO, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(b);
        d.setBounds(0, 0, ICONO, ICONO);
        d.draw(c);
        ByteArrayOutputStream s = new ByteArrayOutputStream();
        b.compress(Bitmap.CompressFormat.PNG, 100, s);
        b.recycle();
        return "data:image/png;base64," + Base64.encodeToString(s.toByteArray(), Base64.NO_WRAP);
    }
}
