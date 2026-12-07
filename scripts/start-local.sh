#!/bin/zsh
set -eu
cd "$(dirname "$0")/.."

zangraf_node="$(command -v node || true)"
if [[ -z "$zangraf_node" ]]; then
  for candidate in /opt/homebrew/bin/node /usr/local/bin/node "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node"; do
    if [[ -x "$candidate" ]]; then zangraf_node="$candidate"; break; fi
  done
fi
if [[ -z "$zangraf_node" ]]; then
  print 'Instale o Node.js 24 e execute esta tarefa novamente.'
  exit 1
fi
if [[ ! -f node_modules/next/dist/bin/next ]]; then
  print 'Instale as dependências com pnpm install --frozen-lockfile.'
  exit 1
fi
export PATH="$(dirname "$zangraf_node"):$PATH"
# Com --celular, o site também abre em outros aparelhos do mesmo Wi-Fi (celular, tablet).
# Use só em rede de confiança (casa, empresa): em Wi-Fi público, inicie sem essa opção.
zangraf_host=127.0.0.1
if [[ "${1:-}" == "--celular" ]]; then
  zangraf_host=0.0.0.0
  zangraf_ip="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"
  print "Zangraf no celular: http://${zangraf_ip:-IP-DO-MAC}:3000 (mesmo Wi-Fi) — mantenha este terminal aberto."
fi
print 'Zangraf local: http://127.0.0.1:3000 — mantenha este terminal aberto.'
exec "$zangraf_node" node_modules/next/dist/bin/next dev --webpack --hostname "$zangraf_host" --port 3000
