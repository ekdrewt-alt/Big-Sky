import java.awt.*;
import java.awt.geom.*;
import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.security.cert.X509Certificate;
import java.util.*;
import java.util.List;
import java.util.zip.*;

/** Assembles the APK without the Android SDK: binary manifest, resource table, icon, aligned archive, v2 signature.
 *  Usage: Apk <site folder> <classes.dex> <key.p12> <password> <versionCode> <versionName> <output.apk> */
public class Apk {
  static final String NS = "http://schemas.android.com/apk/res/android";
  /* --- little-endian writer --- */
  static class W extends ByteArrayOutputStream {
    W u1(int v) { write(v); return this; } W u2(int v) { return u1(v).u1(v >> 8); } W u4(long v) { return u2((int) v).u2((int) (v >> 16)); } W u8(long v) { return u4(v).u4(v >> 32); }
    W b(byte[] a) { write(a, 0, a.length); return this; } W lp(byte[] a) { return u4(a.length).b(a); } W pad() { while (size() % 4 != 0) write(0); return this; }
  }
  static byte[] chunk(int type, byte[] head, byte[] body) { return new W().u2(type).u2(8 + head.length).u4(8L + head.length + body.length).b(head).b(body).toByteArray(); }
  static byte[] pool(List<String> S) {
    W d = new W(), o = new W(); for (String s : S) { o.u4(d.size()); d.u2(s.length()); for (char c : s.toCharArray()) d.u2(c); d.u2(0); } d.pad();
    return chunk(1, new W().u4(S.size()).u4(0).u4(0).u4(28 + 4L * S.size()).u4(0).toByteArray(), o.b(d.toByteArray()).toByteArray());
  }

  /* --- binary XML --- */
  record Attr(String name, int id, int type, Object val) { }
  static Attr str(String n, int id, String v) { return new Attr(n, id, 3, v); }
  static Attr num(String n, int id, int v) { return new Attr(n, id, 0x10, v); }
  static Attr hex(String n, int id, int v) { return new Attr(n, id, 0x11, v); }
  static Attr yes(String n, int id, boolean v) { return new Attr(n, id, 0x12, v ? -1 : 0); }
  static Attr ref(String n, int id, int v) { return new Attr(n, id, 1, v); }
  static class El { String name; List<Attr> at; List<El> kids; El(String n, List<Attr> a, El... k) { name = n; at = new ArrayList<>(a); at.sort(Comparator.comparingLong(x -> x.id == 0 ? 1L << 40 : x.id)); kids = List.of(k); } }
  static El el(String n, List<Attr> a, El... k) { return new El(n, a, k); }
  static void walk(El e, java.util.function.Consumer<El> f) { f.accept(e); e.kids.forEach(k -> walk(k, f)); }
  static byte[] xml(El root) {
    TreeMap<Integer, String> ids = new TreeMap<>(); walk(root, e -> e.at.forEach(a -> { if (a.id != 0) ids.put(a.id, a.name); }));
    List<String> S = new ArrayList<>(ids.values()); int n = S.size(); List<Integer> I = new ArrayList<>(ids.keySet());
    LinkedHashSet<String> more = new LinkedHashSet<>(List.of("android", NS)); walk(root, e -> { more.add(e.name); for (Attr a : e.at) { if (a.id == 0) more.add(a.name); if (a.type == 3) more.add((String) a.val); } });
    Map<String, Integer> at = new HashMap<>(); for (String s : more) { at.put(s, S.size()); S.add(s); }
    W map = new W(); I.forEach(map::u4); W b = new W(); byte[] ln = new W().u4(1).u4(-1).toByteArray();
    b.b(pool(S)).b(chunk(0x180, new byte[0], map.toByteArray())); byte[] ns = new W().u4(at.get("android")).u4(at.get(NS)).toByteArray(); b.b(chunk(0x100, ln, ns)); emit(root, b, at, I, ln); b.b(chunk(0x101, ln, ns));
    return chunk(3, new byte[0], b.toByteArray());
  }
  static void emit(El e, W b, Map<String, Integer> at, List<Integer> I, byte[] ln) {
    W x = new W().u4(-1).u4(at.get(e.name)).u2(20).u2(20).u2(e.at.size()).u2(0).u2(0).u2(0);
    for (Attr a : e.at) { int v = a.type == 3 ? at.get((String) a.val) : (Integer) a.val; x.u4(a.id == 0 ? -1 : at.get(NS)).u4(a.id == 0 ? at.get(a.name) : I.indexOf(a.id)).u4(a.type == 3 ? v : -1).u2(8).u1(0).u1(a.type).u4(v); }
    b.b(chunk(0x102, ln, x.toByteArray())); for (El k : e.kids) emit(k, b, at, I, ln); b.b(chunk(0x103, ln, new W().u4(-1).u4(at.get(e.name)).toByteArray()));
  }
  static final int NAME = 0x01010003, BACK = 0x7f010001, DRAWING = 0x7f010000, IC = 0x7f020000, LABEL = 0x7f030000;
  static byte[] manifest(int code, String ver) {
    List<Attr> no = List.of(); String P = "android.permission.";
    return xml(el("manifest", List.of(num("versionCode", 0x0101021b, code), str("versionName", 0x0101021c, ver), num("compileSdkVersion", 0x01010572, 35), str("package", 0, "fr.grandciel.meteo")),
      el("uses-sdk", List.of(num("minSdkVersion", 0x0101020c, 26), num("targetSdkVersion", 0x01010270, 35))),
      el("uses-permission", List.of(str("name", NAME, P + "INTERNET"))), el("uses-permission", List.of(str("name", NAME, P + "ACCESS_COARSE_LOCATION"))), el("uses-permission", List.of(str("name", NAME, P + "ACCESS_FINE_LOCATION"))),
      el("uses-feature", List.of(hex("glEsVersion", 0x01010281, 0x30000), yes("required", 0x0101028e, true))), el("uses-feature", List.of(str("name", NAME, "android.hardware.location"), yes("required", 0x0101028e, false))), el("uses-feature", List.of(str("name", NAME, "android.hardware.location.gps"), yes("required", 0x0101028e, false))),
      el("queries", no, el("intent", no, el("action", List.of(str("name", NAME, "android.intent.action.TTS_SERVICE"))))),
      el("application", List.of(ref("theme", 0x01010000, 0x0103022e), ref("label", 0x01010001, LABEL), ref("icon", 0x01010002, IC), yes("allowBackup", 0x01010280, true), yes("hardwareAccelerated", 0x010102d3, true), yes("usesCleartextTraffic", 0x010104ec, false)),
        el("activity", List.of(str("name", NAME, "fr.grandciel.meteo.MainActivity"), yes("exported", 0x01010010, true), num("launchMode", 0x0101001d, 2), hex("configChanges", 0x0101001f, 0x40003ff0), hex("windowSoftInputMode", 0x0101022b, 0x10)),
          el("intent-filter", no, el("action", List.of(str("name", NAME, "android.intent.action.MAIN"))), el("category", List.of(str("name", NAME, "android.intent.category.LAUNCHER"))))))));
  }

  /* --- resource table --- */
  /* One variant of a resource type: screen density, language and index of its first value */
  record Config(int density, String lang, int first) { }
  static byte[] type(int id, int varies, int[] keys, Config... configs) {
    int n = keys.length; W spec = new W(); for (int i = 0; i < n; i++) spec.u4(varies);
    W out = new W().b(chunk(0x202, new W().u1(id).u1(0).u2(0).u4(n).toByteArray(), spec.toByteArray()));
    for (Config c : configs) {
      ByteBuffer cfg = ByteBuffer.allocate(64).order(ByteOrder.LITTLE_ENDIAN); cfg.putInt(0, 64); cfg.putShort(14, (short) c.density); for (int i = 0; i < c.lang.length(); i++) cfg.put(8 + i, (byte) c.lang.charAt(i));
      W body = new W(); for (int i = 0; i < n; i++) body.u4(16L * i); for (int i = 0; i < n; i++) body.u2(8).u2(0).u4(keys[i]).u2(8).u1(0).u1(3).u4(c.first + i);
      out.b(chunk(0x201, new W().u1(id).u1(0).u2(0).u4(n).u4(84 + 4L * n).b(cfg.array()).toByteArray(), body.toByteArray()));
    }
    return out.toByteArray();
  }
  /* The app is called "Grand Ciel" on French phones and "Big Sky" on all the others */
  static byte[] arsc() {
    byte[] T = pool(List.of("drawable", "mipmap", "string")), K = pool(List.of("drawing", "back", "ic", "app_name")); W name = new W(); String p = "fr.grandciel.meteo"; for (int i = 0; i < 128; i++) name.u2(i < p.length() ? p.charAt(i) : 0);
    byte[] types = new W().b(type(1, 0x100, new int[] { 0, 1 }, new Config(640, "", 0))).b(type(2, 0, new int[] { 2 }, new Config(0, "", 2))).b(type(3, 4, new int[] { 3 }, new Config(0, "", 3), new Config(0, "fr", 4))).toByteArray();
    byte[] pk = chunk(0x200, new W().u4(0x7f).b(name.toByteArray()).u4(288).u4(3).u4(288 + T.length).u4(4).u4(0).toByteArray(), new W().b(T).b(K).b(types).toByteArray());
    return chunk(2, new W().u4(1).toByteArray(), new W().b(pool(List.of("res/drawing.png", "res/back.png", "res/ic.xml", "Big Sky", "Grand Ciel"))).b(pk).toByteArray());
  }

  /* --- icon: 432 px, drawing inside the central circle --- */
  static byte[] icon(boolean back) throws IOException {
    BufferedImage im = new BufferedImage(432, 432, back ? BufferedImage.TYPE_INT_RGB : BufferedImage.TYPE_INT_ARGB); Graphics2D g = im.createGraphics(); g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON); g.setRenderingHint(RenderingHints.KEY_STROKE_CONTROL, RenderingHints.VALUE_STROKE_PURE);
    if (back) { g.setPaint(new LinearGradientPaint(0, 0, 0, 432, new float[] { 0, .55f, 1 }, new Color[] { new Color(0x0f2f5f), new Color(0x2f78bd), new Color(0x8cc4ea) })); g.fillRect(0, 0, 432, 432); }
    else {
      g.setPaint(new RadialGradientPaint(262, 176, 118, new float[] { .5f, 1 }, new Color[] { new Color(255, 205, 100, 110), new Color(255, 205, 100, 0) })); g.fill(new Ellipse2D.Double(144, 58, 236, 236));
      g.setPaint(new GradientPaint(0, 112, new Color(0xffd76a), 0, 240, new Color(0xffae2e))); g.fill(new Ellipse2D.Double(198, 112, 128, 128));
      Area c = new Area(new Ellipse2D.Double(112, 214, 96, 96)); c.add(new Area(new Ellipse2D.Double(156, 172, 124, 124))); c.add(new Area(new Ellipse2D.Double(234, 210, 100, 100))); c.add(new Area(new RoundRectangle2D.Double(112, 250, 222, 60, 60, 60)));
      g.setPaint(new GradientPaint(0, 172, Color.WHITE, 0, 312, new Color(0xd3e6f8))); g.fill(c);
    }
    g.dispose(); ByteArrayOutputStream o = new ByteArrayOutputStream(); javax.imageio.ImageIO.write(im, "png", o); return o.toByteArray();
  }

  /* --- archive: uncompressed files aligned on 4 bytes --- */
  static byte[][] zip(LinkedHashMap<String, byte[]> F) {
    W o = new W(), cd = new W();
    F.forEach((n, d) -> {
      boolean st = n.endsWith(".arsc") || n.endsWith(".png"); byte[] nm = n.getBytes(StandardCharsets.UTF_8), z = d; CRC32 c = new CRC32(); c.update(d);
      if (!st) { Deflater f = new Deflater(9, true); f.setInput(d); f.finish(); W t = new W(); byte[] q = new byte[65536]; while (!f.finished()) t.write(q, 0, f.deflate(q)); f.end(); z = t.toByteArray(); }
      int at = o.size(), pad = 0; if (st) { pad = 6; while ((at + 30 + nm.length + pad) % 4 != 0) pad++; } W ex = new W(); if (pad > 0) { ex.u2(0xd935).u2(pad - 4).u2(4); while (ex.size() < pad) ex.u1(0); }
      W h = new W().u2(20).u2(0x800).u2(st ? 0 : 8).u2(0).u2(0x5c21).u4(c.getValue()).u4(z.length).u4(d.length).u2(nm.length);
      o.u4(0x04034b50).b(h.toByteArray()).u2(pad).b(nm).b(ex.toByteArray()).b(z); cd.u4(0x02014b50).u2(20).b(h.toByteArray()).u2(0).u2(0).u2(0).u2(0).u4(0).u4(at).b(nm);
    });
    return new byte[][] { o.toByteArray(), cd.toByteArray(), new W().u4(0x06054b50).u4(0).u2(F.size()).u2(F.size()).u4(cd.size()).u4(o.size()).u2(0).toByteArray() };
  }

  /* --- APK signature v2 (RSA, SHA-256) --- */
  static byte[] digest(byte[]... parts) throws Exception {
    MessageDigest m = MessageDigest.getInstance("SHA-256"); W all = new W(); int n = 0;
    for (byte[] p : parts) for (int i = 0; i < p.length; i += 1 << 20) { int l = Math.min(1 << 20, p.length - i); m.update(new W().u1(0xa5).u4(l).toByteArray()); m.update(p, i, l); all.b(m.digest()); n++; }
    m.update(new W().u1(0x5a).u4(n).toByteArray()); return m.digest(all.toByteArray());
  }
  static byte[] block(byte[][] z, PrivateKey k, X509Certificate c) throws Exception {
    byte[] dg = new W().lp(new W().u4(0x103).lp(digest(z)).toByteArray()).toByteArray(), data = new W().lp(dg).lp(new W().lp(c.getEncoded()).toByteArray()).u4(0).toByteArray();
    Signature s = Signature.getInstance("SHA256withRSA"); s.initSign(k); s.update(data);
    byte[] signer = new W().lp(data).lp(new W().lp(new W().u4(0x103).lp(s.sign()).toByteArray()).toByteArray()).lp(c.getPublicKey().getEncoded()).toByteArray(), v = new W().lp(new W().lp(signer).toByteArray()).toByteArray();
    long size = 8 + 4 + v.length + 8 + 16; return new W().u8(size).u8(4 + v.length).u4(0x7109871a).b(v).u8(size).b("APK Sig Block 42".getBytes()).toByteArray();
  }

  public static void main(String[] a) throws Exception {
    Path site = Path.of(a[0]); LinkedHashMap<String, byte[]> F = new LinkedHashMap<>(); F.put("AndroidManifest.xml", manifest(Integer.parseInt(a[4]), a[5])); F.put("classes.dex", Files.readAllBytes(Path.of(a[1]))); F.put("resources.arsc", arsc());
    F.put("res/drawing.png", icon(false)); F.put("res/back.png", icon(true)); F.put("res/ic.xml", xml(el("adaptive-icon", List.of(), el("background", List.of(ref("drawable", 0x01010199, BACK))), el("foreground", List.of(ref("drawable", 0x01010199, DRAWING))))));
    F.put("assets/www/index.html", Files.readAllBytes(site.resolve("index.html"))); for (String d : List.of("css", "js")) try (var l = Files.list(site.resolve(d))) { for (Path p : l.sorted().toList()) F.put("assets/www/" + d + "/" + p.getFileName(), Files.readAllBytes(p)); }
    KeyStore ks = KeyStore.getInstance("PKCS12"); try (InputStream i = Files.newInputStream(Path.of(a[2]))) { ks.load(i, a[3].toCharArray()); } String al = ks.aliases().nextElement(); byte[][] z = zip(F); byte[] b = block(z, (PrivateKey) ks.getKey(al, a[3].toCharArray()), (X509Certificate) ks.getCertificate(al));
    ByteBuffer.wrap(z[2]).order(ByteOrder.LITTLE_ENDIAN).putInt(16, z[0].length + b.length); Files.write(Path.of(a[6]), new W().b(z[0]).b(b).b(z[1]).b(z[2]).toByteArray()); System.out.println(a[6] + ": " + Files.size(Path.of(a[6])) / 1024 + " KB, " + F.size() + " files");
  }
}
