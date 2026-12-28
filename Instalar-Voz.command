#!/bin/bash
set -eu
umask 077
export PATH="/opt/homebrew/opt/node@24/bin:/usr/local/opt/node@24/bin:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
cd "$HOME/myjarvis"
[ "$(uname -s)" = Darwin ] || { echo 'Use o Mac Mini.'; exit 1; }
command -v brew >/dev/null && command -v node >/dev/null || { echo 'Verifique Homebrew e Node 24.'; exit 1; }
echo 'Verificando o reconhecedor local de voz…'
if [ ! -x /opt/homebrew/bin/whisper-cli ] && [ ! -x /usr/local/bin/whisper-cli ]; then
  brew install whisper.cpp
fi
mkdir -p "$HOME/.myjarvis"
model="$HOME/.myjarvis/ggml-small.bin"
verify(){ [ -f "$1" ] && [ ! -L "$1" ] && [ "$(/usr/bin/shasum -a 256 "$1" | cut -d ' ' -f 1)" = 1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b ]; }
if [ -e "$model" ] || [ -L "$model" ]; then
  verify "$model" || { echo 'O modelo existente é diferente. Arquivo preservado. Verifique ~/.myjarvis/ggml-small.bin.'; exit 1; }
else
  echo 'Baixando o Whisper Small multilíngue (488 MB) para uso local…'
  temp=$(mktemp "$HOME/.myjarvis/voz.XXXXXXXX")
  trap 'rm -f "$temp"' EXIT
  curl --proto '=https' --proto-redir '=https' --fail --location --retry 2 --progress-bar 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin' -o "$temp"
  verify "$temp" || { echo 'Falha de integridade. Tente novamente.'; exit 1; }
  ln "$temp" "$model"
  rm -f "$temp"
  trap - EXIT
fi
node --input-type=module -e 'import {speechEngine} from "./voice.mjs"; import {execFileSync} from "node:child_process";const engine=speechEngine(process.env.HOME+"/.myjarvis"); if(!engine)throw Error("Confira brew info whisper.cpp");execFileSync(engine.file,["--help"],{stdio:"ignore",timeout:10000})'
echo 'Whisper instalado e modelo verificado. Preparando o painel…'
node abrir-central.mjs --painel
