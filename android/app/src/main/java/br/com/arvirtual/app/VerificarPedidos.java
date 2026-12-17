package br.com.arvirtual.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.webkit.CookieManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * Roda a cada ~15 minutos, com o app aberto ou fechado: pergunta ao ERP se entraram pedidos novos e mostra uma
 * notificação para cada um (tocar abre o pedido no app). Também atualiza a bateria do aparelho no ERP.
 */
public class VerificarPedidos extends JobService {
    static final String CANAL = "pedidos";
    private static final int JOB = 1;
    private static final String URL_NOVIDADES = "https://" + BuildConfig.HOST + "/api/aparelhos/novidades";
    private static final String URL_MAGALU_ERP = "https://" + BuildConfig.HOST + "/api/aparelhos/magalu";
    private static final String URL_LOGIN_MAGALU = "https://id.magalu.com/oauth/token";
    private static final String PENDENTE_MAGALU = "magalu_pendente";

    /** Agenda a verificação periódica (mantida depois de reiniciar o celular). */
    static void agendar(Context ctx) {
        JobScheduler js = (JobScheduler) ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js == null || js.getPendingJob(JOB) != null) return;
        js.schedule(new JobInfo.Builder(JOB, new ComponentName(ctx, VerificarPedidos.class))
                .setPeriodic(15 * 60 * 1000L)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true)
                .build());
    }

    static void criarCanal(Context ctx) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationChannel c = new NotificationChannel(CANAL, "Pedidos novos", NotificationManager.IMPORTANCE_HIGH);
        c.setDescription("Aviso quando entra um pedido no Mercado Livre, Shopee, Magalu ou na loja");
        ((NotificationManager) ctx.getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(c);
    }

    @Override
    public boolean onStartJob(JobParameters params) {
        new Thread(() -> {
            try {
                verificar(this);
            } catch (Exception ignorado) {
                // sem internet ou servidor fora: tenta na próxima rodada
            }
            jobFinished(params, false);
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }

    static void verificar(Context ctx) throws Exception {
        verificar(ctx, false);
    }

    /**
     * Pergunta ao ERP se entraram pedidos novos. Com {@code esperar}, o ERP segura a resposta até ~45 s e responde no
     * mesmo segundo em que um pedido entra (é o que o serviço de conexão usa, sem Firebase).
     */
    static synchronized void verificar(Context ctx, boolean esperar) throws Exception {
        long desde = Aparelho.prefs(ctx).getLong("desde", 0);
        NotificationManager nm = (NotificationManager) ctx.getSystemService(NOTIFICATION_SERVICE);
        boolean podeNotificar = Build.VERSION.SDK_INT < 24 || nm.areNotificationsEnabled();
        JSONObject corpo = Aparelho.info(ctx, null, podeNotificar);
        corpo.put("desde", desde);
        if (esperar) corpo.put("esperar", true);

        String cookieErp = CookieManager.getInstance().getCookie("https://" + BuildConfig.HOST);
        devolverMagalu(ctx, cookieErp);
        HttpURLConnection con = (HttpURLConnection) new URL(URL_NOVIDADES).openConnection();
        con.setRequestMethod("POST");
        con.setConnectTimeout(20000);
        con.setReadTimeout(esperar ? 75000 : 30000);
        con.setDoOutput(true);
        con.setRequestProperty("Content-Type", "application/json");
        con.setRequestProperty("User-Agent", "ArVirtualApp/" + BuildConfig.VERSION_NAME + " aparelho/" + Aparelho.id(ctx));
        String cookie = CookieManager.getInstance().getCookie("https://" + BuildConfig.HOST);
        if (cookie != null) con.setRequestProperty("Cookie", cookie);
        try (OutputStream out = con.getOutputStream()) {
            out.write(corpo.toString().getBytes(StandardCharsets.UTF_8));
        }
        int status = con.getResponseCode();
        guardarCookies(con);
        if (status == 401) { avisarSemLogin(ctx, podeNotificar); return; }
        if (status != 200) return; // aparelho bloqueado (403) ou servidor fora
        Aparelho.prefs(ctx).edit().putBoolean("avisou_sem_login", false).apply();
        JSONObject r = new JSONObject(ler(con.getInputStream()));
        renovarMagalu(ctx, r.optJSONArray("magalu"), cookie);
        Aparelho.prefs(ctx).edit().putLong("desde", r.optLong("agora", System.currentTimeMillis())).apply();
        if (desde == 0 || !podeNotificar) return; // primeira rodada só marca a hora (não avisa pedido antigo)

        JSONArray pedidos = r.optJSONArray("pedidos");
        for (int i = 0; pedidos != null && i < pedidos.length(); i++) {
            JSONObject p = pedidos.getJSONObject(i);
            mostrar(ctx, p.optString("id"), p.optString("titulo", "Novo pedido"), p.optString("texto"), p.optString("link", "/pedidos"));
        }
    }

    /** O servidor renova o login de quem está usando (Set-Cookie): guarda no app para o login não vencer. */
    private static void guardarCookies(HttpURLConnection con) {
        java.util.List<String> novos = con.getHeaderFields().get("Set-Cookie");
        if (novos == null || novos.isEmpty()) return;
        CookieManager cm = CookieManager.getInstance();
        for (String c : novos) cm.setCookie("https://" + BuildConfig.HOST, c);
        cm.flush();
    }

    /** Login do app venceu: avisa uma vez (senão os avisos de pedido param em silêncio). */
    private static void avisarSemLogin(Context ctx, boolean podeNotificar) {
        if (!podeNotificar || Aparelho.prefs(ctx).getBoolean("avisou_sem_login", false)) return;
        Aparelho.prefs(ctx).edit().putBoolean("avisou_sem_login", true).apply();
        mostrar(ctx, "sem-login", "Entre no app de novo", "O login expirou: abra o app e entre para voltar a receber os avisos de pedido.", "/");
    }

    /**
     * Notificação de pedido (a do push e a da consulta usam esta). O mesmo pedido tem o mesmo id: se chegar pelos dois
     * caminhos, aparece uma vez só. Tocar abre o pedido no app.
     */
    static void mostrar(Context ctx, String pedidoId, String titulo, String texto, String link) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 24 && !nm.areNotificationsEnabled()) return;
        criarCanal(ctx);
        Intent abrir = new Intent(ctx, MainActivity.class)
                .setAction(Intent.ACTION_VIEW)
                .setData(Uri.parse("https://" + BuildConfig.HOST + (link.isEmpty() ? "/pedidos" : link)))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int id = ("pedido-" + pedidoId).hashCode();
        PendingIntent toque = PendingIntent.getActivity(ctx, id, abrir, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder n = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(ctx, CANAL) : new Notification.Builder(ctx);
        n.setSmallIcon(R.drawable.ic_notificacao)
                .setColor(0xFFE6C158)
                .setContentTitle(titulo)
                .setContentText(texto)
                .setStyle(new Notification.BigTextStyle().bigText(texto))
                .setAutoCancel(true)
                .setContentIntent(toque)
                .setCategory(Notification.CATEGORY_MESSAGE)
                .setWhen(System.currentTimeMillis())
                .setShowWhen(true);
        if (Build.VERSION.SDK_INT < 26) n.setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        nm.notify(id, n.build());
    }

    /**
     * O login do Magalu (id.magalu.com) recusa o servidor do ERP: quando o acesso está perto de vencer, o ERP manda
     * o pedido de renovação pronto e o celular o envia ao Magalu pela própria internet, devolvendo a resposta ao ERP.
     * Nada é guardado no celular.
     */
    private static void renovarMagalu(Context ctx, JSONArray pedidos, String cookie) {
        for (int i = 0; pedidos != null && i < pedidos.length(); i++) {
            try {
                JSONObject p = pedidos.getJSONObject(i);
                HttpURLConnection m = (HttpURLConnection) new URL(URL_LOGIN_MAGALU).openConnection();
                m.setRequestMethod("POST");
                m.setConnectTimeout(20000);
                m.setReadTimeout(30000);
                m.setDoOutput(true);
                m.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
                m.setRequestProperty("Accept", "application/json");
                try (OutputStream out = m.getOutputStream()) {
                    out.write(p.getString("corpo").getBytes(StandardCharsets.UTF_8));
                }
                int status = m.getResponseCode();
                InputStream in = status >= 400 ? m.getErrorStream() : m.getInputStream();
                String resposta = in == null ? "" : ler(in);

                JSONObject volta = new JSONObject();
                volta.put("aparelho", Aparelho.id(ctx));
                volta.put("id", p.getInt("id"));
                volta.put("marca", p.getString("marca"));
                volta.put("status", status);
                volta.put("resposta", resposta);
                // Guarda antes de devolver: se a internet cair agora, o acesso novo não se perde (vai na próxima rodada).
                Aparelho.prefs(ctx).edit().putString(PENDENTE_MAGALU, volta.toString()).apply();
                devolverMagalu(ctx, cookie);
            } catch (Exception ignorado) {
                // sem internet: o ERP pede de novo na próxima rodada
            }
        }
    }

    /** Entrega ao ERP a resposta do Magalu guardada; só apaga quando o ERP recebeu. */
    private static void devolverMagalu(Context ctx, String cookie) {
        String pendente = Aparelho.prefs(ctx).getString(PENDENTE_MAGALU, null);
        if (pendente == null) return;
        try {
            HttpURLConnection e = (HttpURLConnection) new URL(URL_MAGALU_ERP).openConnection();
            e.setRequestMethod("POST");
            e.setConnectTimeout(20000);
            e.setReadTimeout(30000);
            e.setDoOutput(true);
            e.setRequestProperty("Content-Type", "application/json");
            e.setRequestProperty("User-Agent", "ArVirtualApp/" + BuildConfig.VERSION_NAME + " aparelho/" + Aparelho.id(ctx));
            if (cookie != null) e.setRequestProperty("Cookie", cookie);
            try (OutputStream out = e.getOutputStream()) {
                out.write(pendente.getBytes(StandardCharsets.UTF_8));
            }
            int c = e.getResponseCode();
            if (c >= 200 && c < 500) Aparelho.prefs(ctx).edit().remove(PENDENTE_MAGALU).apply();
        } catch (Exception ignorado) {
            // fica guardada para a próxima rodada
        }
    }

    private static String ler(InputStream in) throws Exception {
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        byte[] b = new byte[8192];
        for (int n; (n = in.read(b)) > 0; ) buf.write(b, 0, n);
        return buf.toString("UTF-8");
    }
}
