package app.dockit.launcher;

// SRP-6a del lado del celular: prueba que se conoce el código de 6 números sin mandarlo, y que la PC también lo conoce.
// Mismo cálculo que server/modules/wifi/srp.js (RFC 5054, 2048 bits, SHA-256); ahí está explicado.

import java.math.BigInteger;
import java.security.MessageDigest;
import java.security.SecureRandom;

class Srp {
    static final BigInteger N = new BigInteger(""
        + "AC6BDB41324A9A9BF166DE5E1389582FAF72B6651987EE07FC3192943DB56050A37329CBB4A099ED8193E0757767A13DD52312AB4B03310D"
        + "CD7F48A9DA04FD50E8083969EDB767B0CF6095179A163AB3661A05FBD5FAAAE82918A9962F0B93B855F97993EC975EEAA80D740ADBF4FF74"
        + "7359D041D5C33EA71D281E446B14773BCA97B43A23FB801676BD207A436C6481F1D2B9078717461A5B9D32E688F87748544523B524B0D57D"
        + "5EA77A2775D2ECFA032CFBDBF52FB3786160279004E57AE6AF874E7303CE53299CCC041C7BC308D82A5698F3A8D0C38271AE35F8E9DBFBB6"
        + "94B5C803D89F7AE435DE236D525F54759B65E372FCD68EF20FA7111F9E4AFF73", 16);
    static final BigInteger G = BigInteger.valueOf(2);

    final BigInteger a = new BigInteger(256, new SecureRandom()), A = G.modPow(a, N);
    final String codigo;
    final byte[] huella;
    private byte[] m2;

    Srp(String codigo, byte[] huella) { this.codigo = codigo; this.huella = huella; }

    String publico() { return hex(pad(A)); }

    // Recibe { s, B } de la PC y devuelve la prueba del celular.
    String responder(String s, String b) throws Exception {
        BigInteger B = new BigInteger(b, 16);
        if (B.mod(N).signum() == 0) throw new Exception("B inválido");
        BigInteger x = num(sha(bytes(s), sha(("dockit:" + codigo).getBytes("UTF-8"))));
        BigInteger k = num(sha(pad(N), pad(G))), u = num(sha(pad(A), pad(B)));
        byte[] clave = sha(pad(B.subtract(k.multiply(G.modPow(x, N))).mod(N).modPow(a.add(u.multiply(x)), N)));
        byte[] m1 = sha(new byte[] { 'C' }, pad(A), pad(B), huella, clave);
        m2 = sha(new byte[] { 'S' }, pad(A), m1, clave);
        return hex(m1);
    }
    // La PC tiene que contestar con su propia prueba: si no, no conocía el código.
    boolean esLaPc(String prueba) { return m2 != null && MessageDigest.isEqual(m2, bytes(prueba)); }

    static byte[] sha(byte[]... partes) throws Exception {
        MessageDigest d = MessageDigest.getInstance("SHA-256");
        for (byte[] p : partes) d.update(p);
        return d.digest();
    }
    static BigInteger num(byte[] b) { return new BigInteger(1, b); }
    static byte[] pad(BigInteger n) {
        byte[] b = n.toByteArray(), r = new byte[256];
        int l = Math.min(b.length, 256);
        System.arraycopy(b, b.length - l, r, 256 - l, l);
        return r;
    }
    static String hex(byte[] b) {
        StringBuilder s = new StringBuilder();
        for (byte x : b) s.append(Character.forDigit((x >> 4) & 15, 16)).append(Character.forDigit(x & 15, 16));
        return s.toString();
    }
    static byte[] bytes(String h) {
        byte[] r = new byte[h.length() / 2];
        for (int i = 0; i < r.length; i++) r[i] = (byte) Integer.parseInt(h.substring(i * 2, i * 2 + 2), 16);
        return r;
    }
}
