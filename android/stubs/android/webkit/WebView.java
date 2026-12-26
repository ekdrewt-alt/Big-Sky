package android.webkit;
/* Signatures only, to compile: the real class is on the phone */
public class WebView extends android.view.ViewGroup {
  public WebView(android.content.Context c) { super(c); }
  protected void onLayout(boolean a, int b, int c, int d, int e) { }
  public WebSettings getSettings() { return null; }
  public void setWebViewClient(WebViewClient c) { }
  public void setWebChromeClient(WebChromeClient c) { }
  public void addJavascriptInterface(Object o, String n) { }
  public void evaluateJavascript(String s, ValueCallback<String> c) { }
  public void loadUrl(String u) { }
  public void onPause() { }
  public void onResume() { }
  public void destroy() { }
}
