#!/bin/bash
set -eu
export PATH="/opt/homebrew/opt/node@24/bin:/usr/local/opt/node@24/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
fail(){ echo "MyJarvis — $*" >&2; exit 1; }
cd "$HOME/myjarvis" || fail "A pasta ~/myjarvis não foi encontrada."
case "$(git remote get-url origin)" in
  https://github.com/M4MUT399/myjarvis|https://github.com/M4MUT399/myjarvis.git|git@github.com:M4MUT399/myjarvis.git) ;;
  *) fail "A origem da pasta não corresponde ao repositório M4MUT399/myjarvis." ;;
esac
[ "$(git branch --show-current)" = main ] || fail "A pasta não está na branch main. Seus arquivos foram preservados."
git diff --quiet && git diff --cached --quiet || fail "Há alterações locais. Não atualizei os arquivos."
command -v node >/dev/null || fail "Não encontrei o Node 24."
node -e 'if (Number(process.versions.node.split(".")[0]) < 24) process.exit(1)' || fail "Use o Node 24 ou mais recente."
echo 'Conferindo a atualização do MyJarvis…'
git fetch --no-tags origin main
git merge --ff-only FETCH_HEAD
[ "$(git rev-parse HEAD)" = "$(git rev-parse FETCH_HEAD)" ] || fail "A versão local difere do GitHub."
exec node abrir-central.mjs "$@"
