package com.estante.leitor;

import android.net.Uri;
import android.os.Message;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.graphics.Bitmap;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayInputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import org.json.JSONObject;
import org.json.JSONTokener;

/**
 * Janela de leitura: um WebView do próprio app, aberto por cima da tela, logo abaixo da barra
 * (a barra é desenhada pelo app). Avisa a cada mudança de endereço, recusa pop-ups e saltos
 * para outros sites e barra endereços de anúncios conhecidos.
 */
@CapacitorPlugin(name = "Leitor")
public class LeitorPlugin extends Plugin {
    private WebView wv;
    private String base = "";
    private final List<String> bloq = new ArrayList<>();
    private int bloqueados = 0;

    private static String semWww(String h) { return h == null ? "" : (h.startsWith("www.") ? h.substring(4) : h); }

    private boolean doSite(String host) {
        String h = semWww(host);
        return !base.isEmpty() && (h.equals(base) || h.endsWith("." + base));
    }

    private boolean ehAnuncio(String host) {
        if (host == null) return false;
        for (String b : bloq) { if (host.equals(b) || host.endsWith("." + b)) return true; }
        return false;
    }

    private void contar() {
        bloqueados++;
        JSObject o = new JSObject();
        o.put("n", bloqueados);
        notifyListeners("bloqueio", o);
    }

    @PluginMethod
    public void abrir(PluginCall call) {
        final String url = call.getString("url", "");
        final int topo = call.getInt("topo", 0);
        JSArray lista = call.getArray("bloquear");
        bloq.clear();
        try { if (lista != null) for (Object o : lista.toList()) bloq.add(String.valueOf(o)); } catch (Exception e) { }
        bloqueados = 0;
        try { base = semWww(Uri.parse(url).getHost()); } catch (Exception e) { base = ""; }
        getActivity().runOnUiThread(() -> {
            removerInterno();
            wv = new WebView(getContext());
            WebSettings s = wv.getSettings();
            s.setJavaScriptEnabled(true);
            s.setDomStorageEnabled(true);
            s.setSupportMultipleWindows(true);            // pedidos de nova janela passam por onCreateWindow (e são recusados)
            s.setJavaScriptCanOpenWindowsAutomatically(false);
            s.setMediaPlaybackRequiresUserGesture(true);
            s.setLoadWithOverviewMode(true);
            s.setUseWideViewPort(true);
            CookieManager.getInstance().setAcceptCookie(true);
            CookieManager.getInstance().setAcceptThirdPartyCookies(wv, true);   // sites que carregam por outro endereço precisam disso
            s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
            // alguns sites recusam o "modo app" do Android: apresenta-se como o Chrome normal
            String ua = s.getUserAgentString();
            if (ua != null) s.setUserAgentString(ua.replace("; wv)", ")").replaceAll("Version/\\d+\\.\\d+ ", ""));
            wv.setWebChromeClient(new WebChromeClient() {
                @Override
                public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                    contar();
                    return false;
                }

                @Override
                public void onReceivedTitle(WebView view, String title) {
                    avisarPagina(view, "titulo");
                }
            });
            wv.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                    Uri u = req.getUrl();
                    String sch = u.getScheme();
                    if (!"http".equals(sch) && !"https".equals(sch)) { contar(); return true; }   // intent://, market:// etc.
                    if (!req.isForMainFrame()) return false;
                    if (doSite(u.getHost())) return false;
                    if (ehAnuncio(u.getHost())) { contar(); return true; }
                    // o próprio site mudando de endereço (redirecionamento sem toque): segue e passa a valer o endereço novo
                    if (req.isRedirect() || !req.hasGesture()) { base = semWww(u.getHost()); return false; }
                    contar();
                    return true;
                }

                @Override
                public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                    String h = req.getUrl().getHost();
                    if (!req.isForMainFrame() && ehAnuncio(h)) {
                        contar();
                        return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
                    }
                    return null;
                }

                @Override
                public void onReceivedError(WebView view, WebResourceRequest req, android.webkit.WebResourceError err) {
                    if (req.isForMainFrame()) { JSObject o = new JSObject(); o.put("codigo", err.getErrorCode()); o.put("texto", String.valueOf(err.getDescription())); notifyListeners("erro", o); }
                }

                @Override
                public void onReceivedHttpError(WebView view, WebResourceRequest req, WebResourceResponse resp) {
                    if (req.isForMainFrame()) { JSObject o = new JSObject(); o.put("codigo", resp.getStatusCode()); o.put("texto", "HTTP " + resp.getStatusCode()); notifyListeners("erro", o); }
                }

                @Override
                public void onPageFinished(WebView view, String u) {
                    avisarPagina(view, "carregou");
                }

                @Override
                public void doUpdateVisitedHistory(WebView view, String u, boolean isReload) {
                    JSObject o = new JSObject();
                    o.put("url", u);
                    notifyListeners("url", o);
                }
            });
            FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
            float d = getContext().getResources().getDisplayMetrics().density;
            lp.topMargin = Math.round(topo * d);
            ViewGroup raiz = getActivity().findViewById(android.R.id.content);
            raiz.addView(wv, lp);
            wv.loadUrl(url);
            call.resolve();
        });
    }

    // Manda o endereço, o título e o primeiro cabeçalho da página (é onde os sites escrevem "Capítulo 168")
    private void avisarPagina(WebView view, String tipo) {
        if (view == null) return;
        final String u = view.getUrl();
        view.evaluateJavascript("(function(){var h=document.querySelector('h1,h2');return (document.title||'')+' \\n '+(h?h.textContent:'');})()", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String v) {
                JSObject o = new JSObject();
                o.put("tipo", tipo);
                o.put("url", u);
                o.put("texto", v == null ? "" : v);
                notifyListeners("pagina", o);
            }
        });
    }

    @PluginMethod
    public void executar(PluginCall call) {
        final String code = call.getString("code", "");
        getActivity().runOnUiThread(() -> {
            if (wv == null) { call.resolve(); return; }
            wv.evaluateJavascript(code, v -> { JSObject r = new JSObject(); r.put("valor", v); call.resolve(r); });
        });
    }

    @PluginMethod
    public void ajustar(PluginCall call) {
        final int topo = call.getInt("topo", 0);
        getActivity().runOnUiThread(() -> {
            if (wv != null) {
                FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) wv.getLayoutParams();
                lp.topMargin = Math.round(topo * getContext().getResources().getDisplayMetrics().density);
                wv.setLayoutParams(lp);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void voltar(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            JSObject r = new JSObject();
            if (wv != null && wv.canGoBack()) { wv.goBack(); r.put("voltou", true); } else r.put("voltou", false);
            call.resolve(r);
        });
    }

    @PluginMethod
    public void fechar(PluginCall call) {
        getActivity().runOnUiThread(() -> { removerInterno(); call.resolve(); });
    }

    private void removerInterno() {
        if (wv != null) {
            try {
                ViewGroup p = (ViewGroup) wv.getParent();
                if (p != null) p.removeView(wv);
                wv.stopLoading();
                wv.destroy();
            } catch (Exception e) { }
            wv = null;
        }
    }

    // ---------- Pesquisa por uma janela invisível do Chrome ----------
    // Alguns sites recusam o acesso "direto" do Android, mas respondem ao Chrome normalmente.
    // Para eles, o app abre o site numa janela escondida e faz a mesma pesquisa que a caixa de
    // busca do site faria. Uma janela por site, reaproveitada; fecha sozinha depois de 90 s parada.
    private final Map<String, WebView> ocultos = new HashMap<>();
    private final Map<String, Boolean> prontos = new HashMap<>();
    private final Map<String, List<Runnable>> fila = new HashMap<>();
    private final Map<String, Runnable> fechamentos = new HashMap<>();
    private final Handler mao = new Handler(Looper.getMainLooper());
    private int seq = 0;

    @PluginMethod
    public void buscar(PluginCall call) {
        final String origem = call.getString("origem", "");
        final String script = call.getString("script", "");
        final int limite = call.getInt("limite", 15000);
        Uri o;
        try { o = Uri.parse(origem); } catch (Exception e) { call.reject("endereço inválido"); return; }
        if (o == null || o.getHost() == null || !("https".equals(o.getScheme()) || "http".equals(o.getScheme()))) { call.reject("endereço inválido"); return; }
        final String host = semWww(o.getHost());
        getActivity().runOnUiThread(() -> {
            WebView w = ocultos.get(host);
            if (w == null) {
                w = new WebView(getContext());
                WebSettings s = w.getSettings();
                s.setJavaScriptEnabled(true);
                s.setDomStorageEnabled(true);
                s.setBlockNetworkImage(true);                 // só a pesquisa importa: sem imagens, mais rápido
                s.setSupportMultipleWindows(false);
                s.setJavaScriptCanOpenWindowsAutomatically(false);
                s.setMediaPlaybackRequiresUserGesture(true);
                CookieManager.getInstance().setAcceptCookie(true);
                String ua = s.getUserAgentString();
                if (ua != null) s.setUserAgentString(ua.replace("; wv)", ")").replaceAll("Version/\\d+\\.\\d+ ", ""));
                w.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                        Uri u = req.getUrl();
                        if (!"http".equals(u.getScheme()) && !"https".equals(u.getScheme())) return true;
                        String hh = semWww(u.getHost());
                        return !(hh.equals(host) || hh.endsWith("." + host));   // não sai do site
                    }
                    @Override
                    public void onPageFinished(WebView view, String u) { marcarPronto(host); }
                    @Override
                    public void onReceivedError(WebView view, WebResourceRequest req, android.webkit.WebResourceError err) {
                        if (req.isForMainFrame()) marcarPronto(host);
                    }
                });
                w.setAlpha(0f);
                w.setVisibility(View.INVISIBLE);
                ViewGroup raiz = getActivity().findViewById(android.R.id.content);
                raiz.addView(w, new FrameLayout.LayoutParams(1, 1));
                ocultos.put(host, w);
                prontos.put(host, false);
                fila.put(host, new ArrayList<>());
                w.loadUrl(origem);
            }
            final WebView alvo = w;
            Runnable rodar = () -> rodarOculto(alvo, script, limite, call);
            if (Boolean.TRUE.equals(prontos.get(host))) rodar.run(); else fila.get(host).add(rodar);
            agendarFechamento(host);
        });
    }

    private void marcarPronto(String host) {
        if (Boolean.TRUE.equals(prontos.get(host))) return;
        prontos.put(host, true);
        List<Runnable> f = fila.get(host);
        if (f != null) { List<Runnable> c = new ArrayList<>(f); f.clear(); for (Runnable r : c) r.run(); }
    }

    private void agendarFechamento(String host) {
        Runnable antigo = fechamentos.get(host);
        if (antigo != null) mao.removeCallbacks(antigo);
        Runnable r = () -> fecharOculto(host);
        fechamentos.put(host, r);
        mao.postDelayed(r, 90000);
    }

    private void fecharOculto(String host) {
        WebView w = ocultos.remove(host);
        prontos.remove(host); fila.remove(host); fechamentos.remove(host);
        if (w != null) {
            try { ViewGroup p = (ViewGroup) w.getParent(); if (p != null) p.removeView(w); w.stopLoading(); w.destroy(); } catch (Exception e) { }
        }
    }

    // Roda o script (uma Promise que devolve texto) e espera a resposta guardada na página.
    private void rodarOculto(WebView w, String script, int limite, PluginCall call) {
        final String id = "e" + (++seq);
        String js = "(function(){window.__er=window.__er||{};var id='" + id + "';window.__er[id]=null;"
            + "Promise.resolve().then(function(){return (" + script + ");})"
            + ".then(function(v){window.__er[id]={ok:true,v:String(v)};},function(e){window.__er[id]={ok:false,v:String((e&&e.message)||e)};});return 1;})()";
        w.evaluateJavascript(js, null);
        final long fim = System.currentTimeMillis() + limite;
        final Runnable[] checar = new Runnable[1];
        checar[0] = () -> {
            if (w.getParent() == null) { call.reject("janela fechada"); return; }
            w.evaluateJavascript("(function(){var r=window.__er&&window.__er['" + id + "'];if(r)delete window.__er['" + id + "'];return r?JSON.stringify(r):null;})()", v -> {
                try {
                    Object val = (v == null || "null".equals(v)) ? null : new JSONTokener(v).nextValue();
                    if (val instanceof String) {
                        JSONObject r = new JSONObject((String) val);
                        JSObject out = new JSObject();
                        out.put("ok", r.optBoolean("ok"));
                        out.put("valor", r.optString("v"));
                        call.resolve(out);
                        return;
                    }
                } catch (Exception e) { call.reject("resposta inválida"); return; }
                if (System.currentTimeMillis() > fim) { call.reject("tempo"); return; }
                mao.postDelayed(checar[0], 250);
            });
        };
        mao.postDelayed(checar[0], 200);
    }

    @Override
    protected void handleOnDestroy() {
        removerInterno();
        for (String h : new ArrayList<>(ocultos.keySet())) fecharOculto(h);
    }
}
