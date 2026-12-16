#!/bin/sh
# Backup automático do ArVirtual (roda no container "backup" do docker-compose).
# Todo dia às 03h (Brasília): cópia do banco (pg_dump) e dos arquivos enviados (imagens, vídeos, notas).
# Guarda os últimos 14 backups do banco e 7 dos arquivos no volume "backups".
# Configurações › Backups lista, baixa e pede um backup na hora (arquivo em /backups/pedido).
set -u
D=/backups
mkdir -p "$D/pedido" && chmod 777 "$D/pedido"
umask 022

fazer() {
  quando=$(TZ=America/Sao_Paulo date +%Y-%m-%d_%H%M)
  if pg_dump -h arvirtual-db -U arvirtual -d arvirtual -Fc -f "$D/.banco.tmp" 2>"$D/.erro"; then
    mv "$D/.banco.tmp" "$D/banco_$quando.dump"
    tar -czf "$D/.arquivos.tmp" -C /uploads . 2>>"$D/.erro" && mv "$D/.arquivos.tmp" "$D/arquivos_$quando.tar.gz"
    rm -f "$D/.erro"
    echo "$(date -u +%FT%TZ) backup $quando concluído"
  else
    rm -f "$D/.banco.tmp"
    echo "$(date -u +%FT%TZ) backup falhou: $(head -c 300 "$D/.erro")"
  fi
  ls -1t "$D"/banco_*.dump 2>/dev/null | tail -n +15 | xargs -r rm -f
  ls -1t "$D"/arquivos_*.tar.gz 2>/dev/null | tail -n +8 | xargs -r rm -f
  rm -f "$D"/pedido/*
}

until pg_isready -q -h arvirtual-db -U arvirtual; do sleep 5; done
ls "$D"/banco_*.dump >/dev/null 2>&1 || fazer

while true; do
  hoje=$(TZ=America/Sao_Paulo date +%Y-%m-%d)
  hora=$(TZ=America/Sao_Paulo date +%H)
  if [ -n "$(ls -A "$D/pedido" 2>/dev/null)" ]; then
    fazer
  elif [ "$hora" -ge 3 ] && ! ls "$D"/banco_"$hoje"_*.dump >/dev/null 2>&1; then
    fazer
  fi
  sleep 30
done
