#!/usr/bin/env bash
# Ensayo general del paso a planta14.com SIN tocar el DNS ni la web en marcha (docs/PASO-A-PLANTA14.md, apartado 3):
# arranca un SEGUNDO Caddy temporal, con la configuración de producción (SITE_DOMAIN=planta14.com, sin contraseña,
# www → planta14.com, pruebas.planta14.com → planta14.com) y un certificado interno, delante de la misma web, escuchando
# SOLO en 127.0.0.1 del servidor (nadie de fuera lo ve). Comprueba las respuestas y lo deja abierto unos minutos para
# verlo desde el PC de Pablo por un túnel SSH. Al terminar (o con --parar) lo quita. El Caddy de pruebas.planta14.com,
# la web, la base de datos y los certificados reales no se tocan.
#
# Uso: bash infra/deploy/ensayo-dominio.sh [--env-file infra/.env.production] [--minutos 30] [--puerto 8443] [--parar]
set -Eeuo pipefail
SCRIPT_NAME=ensayo-dominio
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
infra=$(cd "$here/.." && pwd)
# shellcheck source=SCRIPTDIR/../lib/common.sh
source "$infra/lib/common.sh"
require_cmd docker curl
env_file=$infra/.env.production minutes=30 port=8443 stop=0
while (($#)); do
  case $1 in
    --env-file) env_file=${2:?}; shift 2 ;;
    --minutos) minutes=${2:?}; shift 2 ;;
    --puerto) port=${2:?}; shift 2 ;;
    --parar) stop=1; shift ;;
    *) die "Opción no reconocida: $1. Uso: ensayo-dominio.sh [--env-file F] [--minutos N] [--puerto P] [--parar]" ;;
  esac
done
[[ $minutes =~ ^[0-9]+$ && $port =~ ^[0-9]+$ ]] || die "--minutos y --puerto son números"
[[ -f $env_file ]] && load_env_file "$env_file"
project=${COMPOSE_PROJECT_NAME:-planta14}
network=${ENSAYO_NETWORK:-${project}_edge}
name=planta14-ensayo-dominio
caddy_image=${CADDY_IMAGE:-caddy:2.10.2-alpine@sha256:4c6e91c6ed0e2fa03efd5b44747b625fec79bc9cd06ac5235a779726618e530d}
docker rm -f -v "$name" >/dev/null 2>&1 || true
if ((stop)); then log "Ensayo parado"; exit 0; fi
docker network inspect "$network" >/dev/null 2>&1 || die "No existe la red $network: ¿está la web en marcha (deploy.sh)?"
trap 'docker rm -f -v "$name" >/dev/null 2>&1 || true; log "Ensayo terminado: Caddy temporal quitado"' EXIT
docker run -d --name "$name" --network "$network" -p "127.0.0.1:$port:443" \
  -v "$infra/Caddyfile.production:/etc/caddy/Caddyfile:ro" \
  -e SITE_DOMAIN=planta14.com -e ACME_EMAIL=info@planta14.com -e CADDY_TLS_MODE=internal -e CADDY_WWW_REDIRECT=on \
  -e PREPRODUCTION_AUTH=off -e CADDY_PREVIOUS_DOMAIN_REDIRECT=on -e SITE_PREVIOUS_DOMAIN=pruebas.planta14.com \
  "$caddy_image" >/dev/null
at() { curl -sk --noproxy '*' --max-time 20 --resolve "$1:$port:127.0.0.1" -o /dev/null -w "$3" "https://$1:$port$2" 2>/dev/null || true; }
for _ in $(seq 1 30); do [[ $(at planta14.com /api/health '%{http_code}') == 200 ]] && break; sleep 2; done
failures=0
check() { local desc=$1; shift; if "$@"; then log "OK    $desc"; else log "FALLO $desc"; failures=$((failures + 1)); fi; }
check "https://planta14.com/api/health responde 200" test "$(at planta14.com /api/health '%{http_code}')" = 200
check "https://planta14.com/ se ve SIN contraseña (200)" test "$(at planta14.com / '%{http_code}')" = 200
check "https://www.planta14.com/fiestas → 301 a https://planta14.com/fiestas" test "$(at www.planta14.com /fiestas '%{http_code} %{redirect_url}')" = "301 https://planta14.com/fiestas"
check "https://pruebas.planta14.com/util → 301 a https://planta14.com/util" test "$(at pruebas.planta14.com /util '%{http_code} %{redirect_url}')" = "301 https://planta14.com/util"
check "cabecera HSTS en planta14.com" grep -qi '^strict-transport-security' <(curl -skI --noproxy '*' --max-time 20 --resolve "planta14.com:$port:127.0.0.1" "https://planta14.com:$port/")
((failures == 0)) || die "$failures comprobaciones fallidas: revisa infra/Caddyfile.production y el .env antes del paso"
log "Caddy de producción: correcto. La web responde todavía con sus direcciones de pruebas (cambian al activar el .env de producción)."
log "Desde el PC: ssh -N -L $port:127.0.0.1:$port planta14@87.106.30.18 y abre https://planta14.com:$port/ (ver la guía). Quedan $minutes minutos; Ctrl+C para terminar antes."
sleep $((minutes * 60))
