package br.com.arvirtual.app;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.SweepGradient;
import android.graphics.Typeface;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.view.animation.DecelerateInterpolator;
import android.view.animation.OvershootInterpolator;

/**
 * Abertura do app ArVirtual: grade de circuito, anéis girando, o logo entrando com brilho, uma linha de varredura
 * e o nome letra a letra. Some (esmaece e aproxima) quando o sistema termina de carregar, depois de um tempo mínimo.
 * Tudo desenhado aqui, sem bibliotecas.
 */
final class AberturaView extends View {
    private static final int AZUL = Color.parseColor("#2FA4E7");
    private static final int DOURADO = Color.parseColor("#E6C158");
    private static final long MINIMO = 2200, MAXIMO = 8000, SAIDA = 520;

    private final Bitmap logo;
    private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
    private final Paint brilho = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final OvershootInterpolator mola = new OvershootInterpolator(1.6f);
    private final DecelerateInterpolator suave = new DecelerateInterpolator(2f);
    private final float dp;
    private final long inicio = SystemClock.uptimeMillis();
    private long saindoDesde = -1;
    private boolean carregou;

    AberturaView(Context ctx) {
        super(ctx);
        dp = ctx.getResources().getDisplayMetrics().density;
        logo = BitmapFactory.decodeResource(ctx.getResources(), R.drawable.logo_ar);
        setClickable(true); // não deixa tocar no site por baixo durante a abertura
    }

    /** O sistema terminou de carregar: a abertura sai quando passar o tempo mínimo. */
    void pronto() {
        carregou = true;
    }

    private static float faixa(float t, float de, float ate) {
        return Math.max(0f, Math.min(1f, (t - de) / (ate - de)));
    }

    @Override
    protected void onDraw(Canvas c) {
        long agora = SystemClock.uptimeMillis();
        float t = agora - inicio;
        if (saindoDesde < 0 && ((carregou && t >= MINIMO) || t >= MAXIMO)) saindoDesde = agora;
        float saida = saindoDesde < 0 ? 0f : Math.min(1f, (agora - saindoDesde) / (float) SAIDA);
        if (saida >= 1f) {
            ViewGroup pai = (ViewGroup) getParent();
            if (pai != null) pai.post(() -> pai.removeView(this));
            return;
        }

        int w = getWidth(), h = getHeight();
        float cx = w / 2f, cy = h * 0.43f;
        float base = Math.min(w, h);
        int alfaGeral = (int) (255 * (1f - suave.getInterpolation(saida)));
        c.saveLayerAlpha(0, 0, w, h, alfaGeral);
        float zoom = 1f + 0.08f * saida;
        c.scale(zoom, zoom, cx, cy);

        // Fundo: azul-marinho com brilho no centro.
        p.setShader(new RadialGradient(cx, cy, base * 0.9f, Color.parseColor("#123A66"), Color.parseColor("#040B1D"), Shader.TileMode.CLAMP));
        c.drawRect(0, 0, w, h, p);
        p.setShader(null);

        // Grade de circuito que acende do centro para fora.
        float grade = faixa(t, 0, 900);
        p.setStrokeWidth(1f * dp);
        float passo = 28 * dp;
        for (float x = cx % passo; x < w; x += passo) {
            float d = Math.abs(x - cx) / (w / 2f);
            p.setColor(Color.argb((int) (40 * grade * Math.max(0, 1 - d)), 47, 164, 231));
            c.drawLine(x, 0, x, h, p);
        }
        for (float y = cy % passo; y < h; y += passo) {
            float d = Math.abs(y - cy) / (h / 2f);
            p.setColor(Color.argb((int) (40 * grade * Math.max(0, 1 - d)), 47, 164, 231));
            c.drawLine(0, y, w, y, p);
        }

        // Pulsos correndo pelas trilhas da grade em direção ao logo.
        p.setStyle(Paint.Style.FILL);
        for (int i = 0; i < 10; i++) {
            float fase = ((t / 1400f) + i * 0.1f) % 1f;
            double ang = i * Math.PI * 2 / 10 + 0.3;
            float r = base * (0.62f - 0.4f * fase);
            float px = cx + (float) Math.cos(ang) * r, py = cy + (float) Math.sin(ang) * r;
            p.setColor(i % 2 == 0 ? DOURADO : AZUL);
            p.setAlpha((int) (200 * grade * Math.sin(Math.PI * fase)));
            c.drawCircle(px, py, 2.4f * dp, p);
        }

        // Anéis girando em sentidos opostos.
        float aneis = suave.getInterpolation(faixa(t, 150, 900));
        float raio = base * 0.27f;
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeCap(Paint.Cap.ROUND);
        RectF r1 = new RectF(cx - raio, cy - raio, cx + raio, cy + raio);
        p.setStrokeWidth(3f * dp);
        p.setShader(new SweepGradient(cx, cy, new int[] {Color.TRANSPARENT, DOURADO}, null));
        c.save();
        c.rotate(t * 0.22f, cx, cy);
        p.setAlpha((int) (255 * aneis));
        c.drawArc(r1, 0, 300 * aneis, false, p);
        c.restore();
        float raio2 = raio * 1.14f;
        RectF r2 = new RectF(cx - raio2, cy - raio2, cx + raio2, cy + raio2);
        p.setStrokeWidth(1.6f * dp);
        p.setShader(new SweepGradient(cx, cy, new int[] {Color.TRANSPARENT, AZUL}, null));
        c.save();
        c.rotate(-t * 0.15f, cx, cy);
        p.setAlpha((int) (220 * aneis));
        c.drawArc(r2, 0, 220 * aneis, false, p);
        c.restore();
        p.setShader(null);
        // Marcas de "mira" no anel externo.
        p.setColor(AZUL);
        p.setAlpha((int) (160 * aneis));
        for (int i = 0; i < 4; i++) {
            c.save();
            c.rotate(i * 90 + t * 0.05f, cx, cy);
            c.drawLine(cx + raio2 + 6 * dp, cy, cx + raio2 + 14 * dp, cy, p);
            c.restore();
        }
        p.setStyle(Paint.Style.FILL);

        // Logo: entra com mola e brilho pulsando atrás.
        float entra = faixa(t, 250, 1000);
        float escala = 0.6f + 0.4f * mola.getInterpolation(entra);
        float lw = raio * 1.5f * escala, lh = lw * logo.getHeight() / logo.getWidth();
        float pulso = 0.6f + 0.4f * (float) Math.sin(t / 380.0);
        int ouro = Color.argb((int) (110 * entra * pulso), 230, 193, 88);
        brilho.setShader(new RadialGradient(cx, cy, raio * 0.95f, ouro, Color.TRANSPARENT, Shader.TileMode.CLAMP));
        c.drawCircle(cx, cy, raio * 0.95f, brilho);
        p.setAlpha((int) (255 * Math.min(1f, entra * 1.4f)));
        RectF onde = new RectF(cx - lw / 2, cy - lh / 2, cx + lw / 2, cy + lh / 2);
        c.drawBitmap(logo, null, onde, p);

        // Linha de varredura passando pelo logo.
        float varre = faixa(t, 900, 1600);
        if (varre > 0 && varre < 1) {
            float y = onde.top - 10 * dp + (onde.height() + 20 * dp) * varre;
            p.setShader(new LinearGradient(onde.left - 20 * dp, y, onde.right + 20 * dp, y,
                    new int[] {Color.TRANSPARENT, DOURADO, Color.TRANSPARENT}, null, Shader.TileMode.CLAMP));
            p.setAlpha(230);
            c.drawRect(onde.left - 20 * dp, y - 1.2f * dp, onde.right + 20 * dp, y + 1.2f * dp, p);
            p.setShader(null);
        }

        // Nome, letra a letra, e o lema.
        String nome = "ARVIRTUAL";
        p.setTypeface(Typeface.create("sans-serif-black", Typeface.BOLD));
        p.setTextSize(26 * dp);
        p.setLetterSpacing(0.28f);
        p.setTextAlign(Paint.Align.LEFT);
        float larg = p.measureText(nome);
        float x = cx - larg / 2, yTexto = cy + raio2 + 54 * dp;
        for (int i = 0; i < nome.length(); i++) {
            float a = faixa(t, 1000 + i * 70, 1250 + i * 70);
            String letra = String.valueOf(nome.charAt(i));
            p.setColor(Color.WHITE);
            p.setAlpha((int) (255 * a));
            c.drawText(letra, x, yTexto + (1 - a) * 10 * dp, p);
            x += p.measureText(letra);
        }
        p.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        p.setTextSize(10.5f * dp);
        p.setLetterSpacing(0.32f);
        p.setTextAlign(Paint.Align.CENTER);
        p.setColor(DOURADO);
        p.setAlpha((int) (255 * faixa(t, 1700, 2100)));
        c.drawText("PESQUISA & DESENVOLVIMENTO", cx, yTexto + 24 * dp, p);
        p.setTextAlign(Paint.Align.LEFT);
        p.setLetterSpacing(0f);

        // Barra de carregamento com brilho correndo.
        float bw = base * 0.36f, by = h - 72 * dp;
        p.setColor(Color.argb((int) (60 * grade), 255, 255, 255));
        c.drawRoundRect(cx - bw / 2, by, cx + bw / 2, by + 3 * dp, 2 * dp, 2 * dp, p);
        float corre = (t % 1300) / 1300f;
        float bx = cx - bw / 2 + (bw + 60 * dp) * corre - 60 * dp;
        p.setShader(new LinearGradient(bx, by, bx + 60 * dp, by, new int[] {Color.TRANSPARENT, AZUL, DOURADO, Color.TRANSPARENT}, null, Shader.TileMode.CLAMP));
        p.setAlpha((int) (255 * grade));
        c.save();
        c.clipRect(cx - bw / 2, by, cx + bw / 2, by + 3 * dp);
        c.drawRect(bx, by, bx + 60 * dp, by + 3 * dp, p);
        c.restore();
        p.setShader(null);
        p.setAlpha(255);

        c.restore();
        postInvalidateOnAnimation();
    }
}
