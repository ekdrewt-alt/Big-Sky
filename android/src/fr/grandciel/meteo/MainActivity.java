package fr.grandciel.meteo;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Locale;

/** Shows Big Sky, bundled in the app, and lends it the phone's location, voice and Back button. */
public class MainActivity extends Activity {
  /* Address reserved by Google for bundled pages: it never leaves the phone */
  private static final String HOST = "appassets.androidplatform.net", HOME = "https://" + HOST + "/index.html";
  private WebView web;
  private FrameLayout root;
  private volatile String margins = "0,0";
  private GeolocationPermissions.Callback geo;
  private String geoOrigin;
  private TextToSpeech tts;
  private volatile boolean ttsReady;
  private volatile String pending;

  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    getWindow().setStatusBarColor(Color.TRANSPARENT);
    getWindow().setNavigationBarColor(Color.TRANSPARENT);
    if (Build.VERSION.SDK_INT >= 28) {
      WindowManager.LayoutParams p = getWindow().getAttributes();
      p.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
      getWindow().setAttributes(p);
    }
    if (Build.VERSION.SDK_INT >= 29) getWindow().setNavigationBarContrastEnforced(false);
    root = new FrameLayout(this);
    root.setBackgroundColor(0xFF0B1A33);
    root.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    root.setOnApplyWindowInsetsListener((v, in) -> { place(in); return in.consumeSystemWindowInsets(); });
    setContentView(root);
    open();
  }

  /* Insets of the system bars; the keyboard shrinks the page instead */
  private void place(WindowInsets in) {
    int l = in.getSystemWindowInsetLeft(), t = in.getSystemWindowInsetTop(), r = in.getSystemWindowInsetRight(), b = in.getSystemWindowInsetBottom();
    float d = getResources().getDisplayMetrics().density;
    boolean keys = b > 140 * d;
    root.setPadding(l, 0, r, keys ? b : 0);
    margins = Math.round(t / d) + "," + (keys ? 0 : Math.round(b / d));
    if (web != null) web.evaluateJavascript("window.marges&&marges(" + margins + ")", null);
  }

  private void open() {
    web = new WebView(this);
    web.setBackgroundColor(0xFF0B1A33);
    web.setOverScrollMode(View.OVER_SCROLL_NEVER);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setGeolocationEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setSupportZoom(false);
    s.setTextZoom(100);
    web.addJavascriptInterface(new Pont(), "Natif");
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest q) {
        return HOST.equals(q.getUrl().getHost()) ? asset(q.getUrl().getPath()) : null;
      }
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest q) {
        Uri u = q.getUrl();
        if (HOST.equals(u.getHost())) return false;
        if ("https".equals(u.getScheme()) || "http".equals(u.getScheme())) try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (RuntimeException e) { /* no browser */ }
        return true;
      }
      /* Memory reclaimed by the phone: reopen instead of crashing */
      @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
        root.removeView(v); v.destroy(); if (v == web) open(); return true;
      }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
        if (allowed()) { cb.invoke(origin, true, false); return; }
        geo = cb; geoOrigin = origin;
        requestPermissions(new String[] { Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION }, 1);
      }
    });
    root.addView(web, new FrameLayout.LayoutParams(-1, -1));
    web.loadUrl(HOME);
  }

  private WebResourceResponse asset(String path) {
    if (path == null || path.equals("/")) path = "/index.html";
    String type = path.endsWith(".html") ? "text/html" : path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css" : "application/octet-stream";
    try { return new WebResourceResponse(type, "utf-8", getAssets().open("www" + path)); }
    catch (IOException e) { return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0])); }
  }

  private boolean allowed() {
    return checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED || checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
  }
  @Override public void onRequestPermissionsResult(int code, String[] p, int[] r) {
    if (geo != null) { geo.invoke(geoOrigin, allowed(), false); geo = null; }
  }

  @Override public void onBackPressed() { web.evaluateJavascript("!!(window.retour&&retour())", v -> { if (!"true".equals(v)) moveTaskToBack(true); }); }
  @Override protected void onPause() { super.onPause(); web.onPause(); if (tts != null) tts.stop(); }
  @Override protected void onResume() { super.onResume(); web.onResume(); }
  @Override protected void onDestroy() { if (tts != null) tts.shutdown(); root.removeAllViews(); web.destroy(); super.onDestroy(); }

  /** What the page may ask of the phone. */
  public final class Pont {
    @JavascriptInterface public String marges() { return margins; }
    @JavascriptInterface public boolean parle() { return pending != null || tts != null && tts.isSpeaking(); }
    @JavascriptInterface public void taire() { pending = null; if (tts != null) tts.stop(); }
    @JavascriptInterface public void dire(String t, String lang) {
      runOnUiThread(() -> {
        Locale l = Locale.forLanguageTag(lang);
        if (ttsReady) { tts.setLanguage(l); tts.speak(t, 0, null, "forecast"); return; }
        pending = t;
        if (tts == null) tts = new TextToSpeech(MainActivity.this, ok -> {
          String p = pending; pending = null;
          if (ok != 0) { tts = null; return; }
          ttsReady = true; tts.setLanguage(l);
          if (p != null) tts.speak(p, 0, null, "forecast");
        });
      });
    }
  }
}
