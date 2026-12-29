package br.com.arvirtual.coleira;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

/** Mostra a tela que vai dentro do APK (painel/) e liga os avisos dela às notificações do Android. */
public class MainActivity extends Activity {
    private static final String INICIO = "file:///android_asset/index.html";
    private WebView web;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle salvo) {
        super.onCreate(salvo);
        Avisos.criarCanais(this);
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);

        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.addJavascriptInterface(new Ponte(), "ArNativo");
        web.setWebViewClient(new WebViewClient() {
            // Só a tela do próprio APK abre aqui dentro: a ponte não pode ficar ao alcance de outro site.
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !INICIO.equals(r.getUrl().toString());
            }
        });
        FrameLayout moldura = new FrameLayout(this);
        moldura.addView(web);
        // Android 15 desenha atrás das barras do sistema: afasta o conteúdo delas.
        moldura.setOnApplyWindowInsetsListener((v, i) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets b = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                v.setPadding(b.left, b.top, b.right, b.bottom);
            } else {
                v.setPadding(i.getSystemWindowInsetLeft(), i.getSystemWindowInsetTop(),
                        i.getSystemWindowInsetRight(), i.getSystemWindowInsetBottom());
            }
            return i;
        });
        setContentView(moldura);
        web.loadUrl(INICIO);
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    private final class Ponte {
        @JavascriptInterface
        public void avisar(String nivel, String titulo, String texto, double lat, double lon) {
            Avisos.mostrar(getApplicationContext(), nivel, titulo, texto, lat, lon);
        }

        @JavascriptInterface
        public void rota(double lat, double lon) {
            Intent i = Avisos.rota(lat, lon);
            if (i == null) return;
            runOnUiThread(() -> {
                try {
                    startActivity(i);
                } catch (ActivityNotFoundException e) {
                    Toast.makeText(MainActivity.this, "Instale um app de mapas para ver a rota.", Toast.LENGTH_LONG).show();
                }
            });
        }
    }
}
