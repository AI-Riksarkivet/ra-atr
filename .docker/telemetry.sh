#!/bin/sh
# Run by the image's entrypoint before nginx starts. Where RA_ATR_OTEL_ENABLED is true, the browsers are told to say how
# the app does, and this server passes it on to the collector. It is off otherwise, whatever the other variables say.
#
#   OTEL_EXPORTER_OTLP_ENDPOINT  the collector, over HTTP: http://collector:4318
#   OTEL_EXPORTER_OTLP_HEADERS   what it asks for, such as a key: name=value,name=value. It never reaches a browser.
#   OTEL_RESOURCE_ATTRIBUTES     what to say with all of it: deployment.environment.name=production
#   OTEL_SERVICE_NAME            what the app is called there, where "ra-atr" will not do
#   RA_ATR_OTEL_ASK_FIRST        true: nothing is sent before a person has said yes
#
# The web server serves the app whatever is wrong with these.
set -eu

HERE=/tmp/ra-atr
say() { echo "telemetry: $*" >&2; }
off() {
  say "$* Telemetry is off."
  exit 0
}
is_true() { case "$1" in true | TRUE | True | 1) true ;; *) false ;; esac; }

rm -rf "$HERE"
is_true "${RA_ATR_OTEL_ENABLED:-}" || exit 0
mkdir -p "$HERE" 2>/dev/null || off "$HERE cannot be written."

# What goes into nginx's settings is what an address is made of, and no more: nothing else can be written there safely.
endpoint=${OTEL_EXPORTER_OTLP_ENDPOINT:-}
endpoint=${endpoint%/}
expr "$endpoint" : 'https\{0,1\}://[][A-Za-z0-9._:/~-]*$' >/dev/null ||
  off "OTEL_EXPORTER_OTLP_ENDPOINT is no address of a collector: \"$endpoint\"."

# nginx asks a name server by itself, at each request, so that it starts without the collector and finds it when it has
# moved. It knows nothing of the domains that short names are looked for in, as those of services in Kubernetes are.
scheme=${endpoint%%://*}
rest=${endpoint#*://}
authority=${rest%%/*}
path=${rest#"$authority"}
port=$(printf %s "$authority" | sed -n 's/.*\(:[0-9][0-9]*\)$/\1/p')
name=${authority%"$port"}
servers=$(awk '$1 == "nameserver" { print ($2 ~ /:/ ? "[" $2 "]" : $2) }' /etc/resolv.conf | tr '\n' ' ')
domains=$(awk '$1 == "search" { $1 = ""; found = $0 } END { print found }' /etc/resolv.conf)
for domain in $domains; do
  if [ "$domain" != . ] && getent hosts "$name.$domain" >/dev/null 2>&1; then
    name=$name.$domain
    break
  fi
done
collector=$scheme://$name$port$path

# name=value,name=value, with the signs of the values written as in an address.
headers=
rest=${OTEL_EXPORTER_OTLP_HEADERS:-}
while [ -n "$rest" ]; do
  pair=${rest%%,*}
  [ "$pair" = "$rest" ] && rest= || rest=${rest#*,}
  [ "$pair" = "${pair#*=}" ] && off "OTEL_EXPORTER_OTLP_HEADERS has a header without a value."
  key=$(printf %s "${pair%%=*}" | tr -d ' ')
  value=$(printf %b "$(printf %s "${pair#*=}" | sed 's/\\/\\\\/g; s/%\([0-9A-Fa-f][0-9A-Fa-f]\)/\\x\1/g')")
  expr "$key" : '[A-Za-z0-9-][A-Za-z0-9-]*$' >/dev/null || off "OTEL_EXPORTER_OTLP_HEADERS has a header without a name."
  expr "$value" : '[]A-Za-z0-9 ._~+/=:;,!@#%&*()?|^[-]*$' >/dev/null || off "The header $key has signs that cannot be passed on."
  headers="$headers
  proxy_set_header $key \"$value\";"
done

attributes=${OTEL_RESOURCE_ATTRIBUTES:-}${OTEL_SERVICE_NAME:+,service.name=$OTEL_SERVICE_NAME}
quoted() { printf %s "$1" | tr '\n' ' ' | sed 's/\\/\\\\/g; s/"/\\"/g'; }
is_true "${RA_ATR_OTEL_ASK_FIRST:-}" && ask=true || ask=false
cat >"$HERE/telemetry.json" <<JSON
{ "endpoint": "/otlp", "askFirst": $ask, "resourceAttributes": "$(quoted "$attributes")" }
JSON

# No add_header here: it would take away those of the server, which the app needs.
(
  umask 077
  cat >"$HERE/telemetry.conf" <<NGINX
location = /telemetry.json {
  alias $HERE/telemetry.json;
}
location ~ ^/otlp(/v1/(?:traces|logs))\$ {
  limit_except POST { deny all; }
  limit_req zone=telemetry burst=100 nodelay;
  limit_req_status 429;
  client_max_body_size 1m;
  client_body_buffer_size 1m;
  access_log off;

  resolver ${servers:-127.0.0.11 }valid=30s;
  set \$collector "$collector";
  proxy_pass \$collector\$1;
  proxy_connect_timeout 5s;
  proxy_read_timeout 10s;
  proxy_ssl_server_name on;
  # Not who has sent it: of the browser's headers only the one that says what the body is.
  proxy_pass_request_headers off;
  proxy_set_header Content-Type \$content_type;$headers
}
NGINX
)
say "It is on, and passed on to $collector."
