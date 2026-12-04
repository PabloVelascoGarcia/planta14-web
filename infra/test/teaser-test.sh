#!/usr/bin/env bash
# Página de espera de planta14.com (PLANTA14_TEASER=on) con HTTP real: infra/Caddyfile.production (certificado
# interno) delante de una "web" sustituta en la red de Compose, como en el servidor de pruebas:
#   - planta14.com sirve infra/teaser/index.html tal cual en cualquier ruta (200), sin noindex, con HSTS y CSP;
#   - www.planta14.com → https://planta14.com (301) y http → https;
#   - pruebas.planta14.com sigue IGUAL: misma configuración de Caddy (comparada) y mismas respuestas con y sin teaser;
#   - el despliegue se niega a encenderlo con SITE_DOMAIN=planta14.com y valida on/off;
#   - visitas-teaser.sh cuenta visitas, visitantes, procedencia, móvil y robots, sin mostrar IPs.
# Uso: infra/test/teaser-test.sh   (Docker; no toca nada fuera de sus contenedores temporales)
set -Eeuo pipefail
SCRIPT_NAME=teaser-test
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
root=$(cd "$here/../.." && pwd)
# shellcheck source=SCRIPTDIR/../lib/common.sh
source "$root/infra/lib/common.sh"
require_cmd docker openssl python3 curl
caddy=caddy:2.10.2-alpine@sha256:4c6e91c6ed0e2fa03efd5b44747b625fec79bc9cd06ac5235a779726618e530d
id=$(openssl rand -hex 4) net=p14tz-$id app=p14tz-app-$id proxy=p14tz-caddy-$id port=18453 http_port=18083
work=$(mktemp -d)
failures=0
check() { local desc=$1; shift; if "$@"; then log "OK    $desc"; else log "FALLO $desc"; failures=$((failures + 1)); fi; }
cleanup() { docker rm -f -v "$app" "$proxy" >/dev/null 2>&1 || true; docker network rm "$net" >/dev/null 2>&1 || true; rm -rf -- "$work"; }
trap cleanup EXIT
page=$root/infra/teaser/index.html
hash=$(docker run --rm "$caddy" caddy hash-password --plaintext "contrasena-sintetica")

# --- 1. Configuración: pruebas.planta14.com idéntica con y sin teaser.
adapt() { docker run --rm -e ACME_EMAIL=info@planta14.com -e SITE_DOMAIN=pruebas.planta14.com -e CADDY_WWW_REDIRECT=off \
  -e PREPRODUCTION_AUTH=on -e "PREPRODUCTION_AUTH_HASH=$hash" "$@" \
  -v "$root/infra/Caddyfile.production:/etc/caddy/Caddyfile:ro" "$caddy" caddy adapt --config /etc/caddy/Caddyfile 2>/dev/null; }
adapt -e PLANTA14_TEASER=off > "$work/off.json"
adapt -e PLANTA14_TEASER=on > "$work/on.json"
adapt > "$work/sin-variable.json"
routes() { python3 -c "
import json,sys
c=json.load(open(sys.argv[1])); out={}
for name,srv in c['apps']['http']['servers'].items():
    for r in srv.get('routes',[]):
        hosts=sorted(h for m in r.get('match',[]) for h in m.get('host',[]))
        out[','.join(hosts)]=r
print(json.dumps(out.get(sys.argv[2]),sort_keys=True) if len(sys.argv)>2 else ' '.join(sorted(out)))" "$@"; }
check "Caddy: sin la variable, como con PLANTA14_TEASER=off (nada cambia en pruebas hoy)" cmp -s "$work/off.json" "$work/sin-variable.json"
route_off=$(routes "$work/off.json" pruebas.planta14.com) route_on=$(routes "$work/on.json" pruebas.planta14.com)
check "Caddy: con teaser, pruebas.planta14.com tiene exactamente la misma ruta (contraseña, mantenimiento, proxy)" \
  bash -c "[[ \$1 != null && \$1 == \"\$2\" ]]" _ "$route_off" "$route_on"
check "Caddy: sin teaser, solo pruebas.planta14.com" test "$(routes "$work/off.json")" = "pruebas.planta14.com"
check "Caddy: con teaser, se añaden planta14.com y www.planta14.com" test "$(routes "$work/on.json")" = "planta14.com pruebas.planta14.com www.planta14.com"
check "Caddy: con teaser y Let's Encrypt (acme), configuración válida" bash -c "docker run --rm -e SITE_DOMAIN=pruebas.planta14.com -e ACME_EMAIL=info@planta14.com -e CADDY_WWW_REDIRECT=off -e PLANTA14_TEASER=on -v '$root/infra/Caddyfile.production:/etc/caddy/Caddyfile:ro' $caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile 2>&1 | grep -q 'Valid configuration'"
check "CSP: los hashes del Caddyfile son los del estilo y el script de la página" python3 -c "
import re,hashlib,base64,sys
h=open('$page',encoding='utf-8').read(); c=open('$root/infra/Caddyfile.production',encoding='utf-8').read()
for t in ('style','script'):
    body=re.search(rf'<{t}>(.*?)</{t}>',h,re.S).group(1)
    d='sha256-'+base64.b64encode(hashlib.sha256(body.encode()).digest()).decode()
    assert f\"{t}-src '{d}'\" in c, t"
check "página: sin recursos externos (ni http, ni //, ni fuentes)" bash -c "! grep -Eq '(src|href)=\"(https?:)?//|@import|url\\((https?:)?//' '$page'"
check "página: sin noindex" bash -c "! grep -qi noindex '$page'"

# --- 2. HTTP real.
docker network create "$net" >/dev/null
docker run -d --name "$app" --network "$net" --network-alias app "$caddy" caddy respond --listen :3000 --body 'web sustituta' >/dev/null
start_caddy() { # variables -e
  docker rm -f -v "$proxy" >/dev/null 2>&1 || true
  docker run -d --name "$proxy" --network "$net" -p "127.0.0.1:$port:443" -p "127.0.0.1:$http_port:80" \
    -e SITE_DOMAIN=pruebas.planta14.com -e ACME_EMAIL=info@planta14.com -e CADDY_TLS_MODE=internal -e CADDY_WWW_REDIRECT=off "$@" \
    -v "$root/infra/Caddyfile.production:/etc/caddy/Caddyfile:ro" -v "$root/infra/teaser:/srv/teaser:ro" -v "$work/logs:/var/log/caddy" "$caddy" >/dev/null
  for _ in $(seq 1 40); do [[ $(req pruebas.planta14.com /api/health -o /dev/null -w '%{http_code}') == 200 ]] && return 0; sleep 0.5; done
  docker logs "$proxy" 2>&1 | tail -5 >&2; return 1
}
req() { # DOMINIO RUTA [curl args...]
  local domain=$1 path=$2; shift 2
  curl -sk --noproxy '*' --max-time 5 --resolve "$domain:$port:127.0.0.1" "$@" "https://$domain:$port$path" 2>/dev/null || true
}
pruebas_snapshot() { # respuestas de pruebas.planta14.com que no deben cambiar
  local p
  for p in / /cms /noticia/una /api/health /robots.txt; do
    printf '%s %s %s\n' "$p" "$(req pruebas.planta14.com "$p" -o /dev/null -w '%{http_code}')" "$(req pruebas.planta14.com "$p" -u "planta14:contrasena-sintetica")"
  done
  req pruebas.planta14.com / -u "planta14:contrasena-sintetica" -D - -o /dev/null | grep -i '^\(strict-transport\|x-frame\|x-content\|referrer\|permissions\|www-auth\|content-security\|cache-control\)' | sort
  req pruebas.planta14.com / -D - -o /dev/null | grep -i '^www-auth' | sort
}
mkdir -p "$work/logs"
start_caddy -e PREPRODUCTION_AUTH=on -e "PREPRODUCTION_AUTH_HASH=$hash" -e PLANTA14_TEASER=off
pruebas_snapshot > "$work/pruebas-off.txt"
check "teaser apagado: planta14.com no se sirve" bash -c "[[ \$(curl -sk --noproxy '*' --max-time 5 --resolve 'planta14.com:$port:127.0.0.1' -o /dev/null -w '%{http_code}' 'https://planta14.com:$port/') != 200 ]]"

start_caddy -e PREPRODUCTION_AUTH=on -e "PREPRODUCTION_AUTH_HASH=$hash" -e PLANTA14_TEASER=on
pruebas_snapshot > "$work/pruebas-on.txt"
check "teaser encendido: pruebas.planta14.com responde igual (códigos, cuerpos, contraseña y cabeceras)" cmp -s "$work/pruebas-off.txt" "$work/pruebas-on.txt"
check "teaser encendido: pruebas.planta14.com sigue pidiendo la contraseña (401) y con ella da la web (200)" \
  bash -c "grep -q '^/ 401 web sustituta$' '$work/pruebas-on.txt'"
req planta14.com / -o "$work/portada.html"
check "planta14.com/ → la página de espera tal cual" cmp -s "$page" "$work/portada.html"
for path in /noticia/cualquiera /cms /api/health '/x?y=1' /index.html /robots.txt /no/existe/; do
  check "planta14.com$path → 200 con la misma página" bash -c "[[ \$(curl -sk --noproxy '*' --max-time 5 --resolve 'planta14.com:$port:127.0.0.1' -o '$work/r.html' -w '%{http_code}' 'https://planta14.com:$port$path') == 200 ]] && cmp -s '$page' '$work/r.html'"
done
req planta14.com / -D "$work/h.txt" -o /dev/null
check "cabeceras: HSTS, nosniff, CSP, HTML en UTF-8, sin Server" bash -c "grep -qi '^strict-transport-security: max-age=31536000' '$work/h.txt' && grep -qi '^x-content-type-options: nosniff' '$work/h.txt' && grep -qi \"^content-security-policy: default-src 'none'\" '$work/h.txt' && grep -qi '^content-type: text/html; charset=utf-8' '$work/h.txt' && ! grep -qi '^server:' '$work/h.txt'"
check "cabeceras: sin noindex (X-Robots-Tag)" bash -c "! grep -qi '^x-robots-tag' '$work/h.txt'"
check "comprimida para el navegador" bash -c "curl -sk --noproxy '*' --resolve 'planta14.com:$port:127.0.0.1' -H 'Accept-Encoding: gzip' -D - -o /dev/null 'https://planta14.com:$port/' | grep -qi '^content-encoding: gzip'"
check "www.planta14.com/ruta?x=1 → 301 a https://planta14.com/ruta?x=1" test "$(req www.planta14.com '/ruta?x=1' -o /dev/null -w '%{http_code} %{redirect_url}')" = "301 https://planta14.com/ruta?x=1"
check "http://planta14.com → https (redirección permanente)" bash -c "[[ \$(curl -s --noproxy '*' --max-time 5 --resolve 'planta14.com:$http_port:127.0.0.1' -o /dev/null -w '%{http_code} %{redirect_url}' 'http://planta14.com:$http_port/hola') =~ ^30[18]\ https://planta14.com/hola ]]"
check "http://www.planta14.com → https" bash -c "[[ \$(curl -s --noproxy '*' --max-time 5 --resolve 'www.planta14.com:$http_port:127.0.0.1' -o /dev/null -w '%{http_code} %{redirect_url}' 'http://www.planta14.com:$http_port/') =~ ^30[18]\ https://www.planta14.com/ ]]"

# --- 3. Registro y visitas-teaser.sh con peticiones reales.
ua_movil='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'
ua_pc='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36'
html=(-H 'Accept: text/html,application/xhtml+xml')
req planta14.com / "${html[@]}" -A "$ua_movil" -e 'https://www.linkedin.com/' -o /dev/null
req planta14.com / "${html[@]}" -A "$ua_pc" -e 'https://www.google.com/' -o /dev/null
req planta14.com / "${html[@]}" -A "$ua_pc" -o /dev/null
req planta14.com / -A 'LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)' -o /dev/null
req planta14.com /wp-login.php "${html[@]}" -A "$ua_pc" -o /dev/null
sleep 1
check "registro aparte para planta14.com (teaser-access.log), en JSON" bash -c "[[ -s '$work/logs/teaser-access.log' ]] && head -1 '$work/logs/teaser-access.log' | python3 -c 'import json,sys; json.loads(sys.stdin.readline())'"
docker run --rm -v "$work/logs:/l" "$caddy" chmod -R a+rX /l >/dev/null 2>&1 || true
out=$(bash "$root/infra/deploy/visitas-teaser.sh" --archivo "$work/logs/teaser-access.log" 2>&1 || true)
printf '%s\n' "$out" > "$work/informe-real.txt"
check "visitas: las 3 del navegador (sin el robot ni el escaneo), 1 visitante (misma red), LinkedIn, Google y directo, 33 % móvil" \
  python3 -c "
import re,sys
t=open('$work/informe-real.txt').read()
row=[l for l in t.split('Robots conocidos')[0].splitlines() if l.startswith('| Total')][0]
c=[x.strip() for x in row.strip('|').split('|')]
assert c[1:9]==['3','1','1','1','0','0','0','1'] and c[9]=='33 %' and c[10]=='67 %', c
assert 'LinkedIn (vista previa)' in t, t"
check "visitas: el informe no muestra IPs" bash -c "! grep -Eq '([0-9]{1,3}\\.){3}[0-9]{1,3}|[0-9a-f]{1,4}(:[0-9a-f]{0,4}){3,}' '$work/informe-real.txt'"

# Registro sintético: días, IPv4/IPv6 truncadas, Facebook, X, otras webs y robots variados.
python3 - "$work/sintetico.log" <<'PY'
import json, sys, time
now = time.time()
def e(ts, ip, ua, ref="", uri="/", status=200, host="planta14.com", accept="text/html"):
    h = {"User-Agent": [ua]}
    if ref: h["Referer"] = [ref]
    if accept: h["Accept"] = [accept]
    return json.dumps({"ts": ts, "status": status, "request": {"client_ip": ip, "remote_ip": ip, "host": host, "method": "GET", "uri": uri, "headers": h}})
pc = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Safari/605.1.15"
mv = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36"
hoy, ayer = now, now - 86400
lines = [
    e(hoy, "83.45.10.1", mv, "https://l.facebook.com/l.php?u=x"),
    e(hoy, "83.45.10.200", mv, "https://t.co/abc"),              # misma /24: un visitante
    e(hoy, "2a02:9130:1:2::5", pc, "https://www.elcomercio.es/noticia"),
    e(hoy, "2a02:9130:1:ffff::9", pc, "https://planta14.com/"),  # misma /48; referer propio = directo
    e(hoy, "66.249.66.1", "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"),
    e(hoy, "1.2.3.4", "curl/8.5.0"),
    e(hoy, "5.6.7.8", "", "", "/"),                               # sin User-Agent: robot sin identificar
    e(hoy, "9.9.9.9", pc, "", "/favicon.ico", accept="image/*"),
    e(hoy, "9.9.9.9", pc, "", "/", 301, "www.planta14.com"),
    e(ayer, "88.1.2.3", pc, "android-app://com.google.android.gm/"),
    e(ayer, "88.1.2.3", pc, ""),
    e(ayer - 86400 * 30, "77.7.7.7", pc, ""),                    # fuera del periodo
    "no es json",
]
open(sys.argv[1], "w").write("\n".join(lines) + "\n")
PY
bash "$root/infra/deploy/visitas-teaser.sh" --archivo "$work/sintetico.log" > "$work/informe.txt" 2>&1 || true
check "visitas (sintético): por día, IPs truncadas (IPv4 /24, IPv6 /48), Facebook, X, otras webs, directo y robots aparte" \
  python3 -c "
t=open('$work/informe.txt').read()
v=t.split('Robots conocidos')[0]
rows={l.split('|')[1].strip():[x.strip() for x in l.strip().strip('|').split('|')] for l in v.splitlines() if l.startswith('| 20') or l.startswith('| Total')}
vis=[r for k,r in rows.items() if k!='Total' and r[1]!='0']
tot=rows['Total']
assert tot[1:3]==['6','3'], tot          # 6 visitas; 3 visitantes (83.45.10.x, 2a02:9130:1::/48, 88.1.2.x)
assert tot[3:9]==['0','0','1','1','2','2'], tot  # LinkedIn, Google, Facebook, X, otras (elcomercio y la app de Gmail), directo
assert tot[9]=='33 %' and tot[10]=='67 %', tot
assert 'elcomercio.es (1)' in t and 'Googlebot' not in t.split('Robots conocidos')[0], t
rb=t.split('Robots conocidos')[1]
assert 'Google' in rb and 'Herramientas y escáneres' in rb and 'Sin identificar' in rb, rb
assert 'Líneas ilegibles: 0' not in t"
check "visitas (sintético): sin IPs en el informe" bash -c "! grep -Eq '([0-9]{1,3}\\.){3}[0-9]{1,3}|2a02' '$work/informe.txt'"

# --- 4. Despliegue: on/off y nunca con SITE_DOMAIN=planta14.com.
"$root/infra/deploy/generate-production-env.sh" --pruebas info@planta14.com "$work/pruebas.env" 2>/dev/null
"$root/infra/deploy/generate-production-env.sh" info@planta14.com "$work/produccion.env" 2>/dev/null
for f in pruebas produccion; do
  sed -i "s/^S3_ACCESS_KEY_ID=$/S3_ACCESS_KEY_ID=sintetica/; s/^S3_SECRET_ACCESS_KEY=$/S3_SECRET_ACCESS_KEY=sintetica/; s/^BACKUP_AGE_RECIPIENT=$/BACKUP_AGE_RECIPIENT=age1sintetica/; s|^PREPRODUCTION_AUTH_HASH=$|PREPRODUCTION_AUTH_HASH='$hash'|; s/^SITE_INDEXABLE=$/SITE_INDEXABLE=true/" "$work/$f.env"
done
variant() { cp -p "$work/$1.env" "$work/$2.env"; printf 'PLANTA14_TEASER=%s\n' "$3" >> "$work/$2.env"; }
variant pruebas pruebas-on on; variant pruebas pruebas-mal si; variant produccion produccion-on on; variant produccion produccion-off off
init() { DEPLOY_STATE_DIR=$work/state MAINTENANCE_DIR=$work/mantenimiento BACKUP_DIR=$work/backups bash -c "
    source '$root/infra/lib/common.sh'; infra='$root/infra'; source '$root/infra/deploy/lib.sh'; deploy_init '$1' && echo ACEPTADO" 2>&1 | tail -n 1; }
check "despliegue: acepta pruebas.planta14.com con PLANTA14_TEASER=on" test "$(init "$work/pruebas-on.env")" = ACEPTADO
check "despliegue: acepta planta14.com con PLANTA14_TEASER=off (el día del paso)" test "$(init "$work/produccion-off.env")" = ACEPTADO
check "despliegue: se niega a encender el teaser con SITE_DOMAIN=planta14.com" bash -c "[[ \"\$(echo '$(init "$work/produccion-on.env")')\" == *'ponlo en off'* ]]"
check "despliegue: PLANTA14_TEASER solo on u off" bash -c "[[ \"\$(echo '$(init "$work/pruebas-mal.env")')\" == *'PLANTA14_TEASER debe ser'* ]]"
check "Compose: Caddy recibe PLANTA14_TEASER y monta la página (solo lectura)" bash -c "APP_IMAGE=x docker compose -f '$root/infra/compose.production.yaml' --env-file '$work/pruebas-on.env' config --format json | python3 -c \"
import json,sys; c=json.load(sys.stdin)['services']['caddy']
assert c['environment']['PLANTA14_TEASER']=='on'
assert any(v.get('target')=='/srv/teaser' and v.get('read_only') and v['source'].endswith('/infra/teaser') for v in c['volumes'])\""
check "Compose: sin la variable, apagado" bash -c "APP_IMAGE=x docker compose -f '$root/infra/compose.production.yaml' --env-file '$work/pruebas.env' config --format json | python3 -c \"import json,sys; assert json.load(sys.stdin)['services']['caddy']['environment']['PLANTA14_TEASER']=='off'\""

if (( failures == 0 )); then log "RESULTADO: página de espera de planta14.com SUPERADA"; else log "RESULTADO: $failures comprobaciones FALLIDAS"; exit 1; fi
