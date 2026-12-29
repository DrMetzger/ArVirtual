package br.com.arvirtual.coleira;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;

import java.util.Locale;

/**
 * Notificações para o dono. A fuga usa um canal próprio, com som de alarme e vibração longa.
 * Não depende da tela: o push do servidor, quando existir, chama o mesmo mostrar().
 */
final class Avisos {
    private static final String FUGA = "fuga", GERAL = "geral";
    private static final int ID_FUGA = 1, ID_GERAL = 2;

    private Avisos() {}

    static void criarCanais(Context ctx) {
        NotificationChannel fuga = new NotificationChannel(FUGA, "Alerta de fuga", NotificationManager.IMPORTANCE_HIGH);
        fuga.setDescription("O cachorro saiu da área segura");
        fuga.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM), new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build());
        fuga.enableVibration(true);
        fuga.setVibrationPattern(new long[]{0, 600, 200, 600, 200, 600});
        fuga.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        NotificationChannel geral = new NotificationChannel(GERAL, "Bateria, base e retorno", NotificationManager.IMPORTANCE_DEFAULT);
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(fuga);
        nm.createNotificationChannel(geral);
    }

    /** lat/lon podem vir como NaN quando ainda não há posição: o aviso sai sem o botão de rota. */
    static void mostrar(Context ctx, String nivel, String titulo, String texto, double lat, double lon) {
        if (Build.VERSION.SDK_INT >= 33
                && ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        boolean urgente = "urgente".equals(nivel);
        int marca = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        Notification.Builder b = new Notification.Builder(ctx, urgente ? FUGA : GERAL)
                .setSmallIcon(R.drawable.ic_pata)
                .setColor(urgente ? 0xFFC4262D : 0xFF0F3B66)
                .setContentTitle(titulo)
                .setContentText(texto)
                .setStyle(new Notification.BigTextStyle().bigText(texto))
                .setCategory(urgente ? Notification.CATEGORY_ALARM : Notification.CATEGORY_STATUS)
                .setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(ctx, 0, new Intent(ctx, MainActivity.class), marca));
        Intent rota = rota(lat, lon);
        if (rota != null) {
            b.addAction(new Notification.Action.Builder(null, "Ver rota",
                    PendingIntent.getActivity(ctx, 1, rota, marca)).build());
        }
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        // O cachorro voltou ou foi localizado: tira o alerta antigo da tela.
        if ("info".equals(nivel)) nm.cancel(ID_FUGA);
        nm.notify(urgente ? ID_FUGA : ID_GERAL, b.build());
    }

    /** Rota a pé no app de mapas do celular, ou null se a posição não for válida. */
    static Intent rota(double lat, double lon) {
        if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return null;
        return new Intent(Intent.ACTION_VIEW, Uri.parse(String.format(Locale.US,
                "https://www.google.com/maps/dir/?api=1&destination=%.6f,%.6f&travelmode=walking", lat, lon)));
    }
}
