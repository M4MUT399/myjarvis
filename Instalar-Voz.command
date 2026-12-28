#!/bin/bash
set -eu
umask 077
export PATH="/opt/homebrew/opt/node@24/bin:/usr/local/opt/node@24/bin:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
cd "$HOME/myjarvis"
[ "$(uname -s)" = Darwin ] || { echo 'Use o Mac Mini.'; exit 1; }
command -v brew >/dev/null && command -v node >/dev/null || { echo 'Verifique Homebrew e Node 24.'; exit 1; }
root="$HOME/.myjarvis"
mkdir -p "$root"
echo 'Preparando o ambiente local de voz…'
python="$(brew --prefix)/opt/python@3.12/bin/python3.12"
if [ ! -x "$python" ]; then brew install python@3.12; fi
venv="$root/voice-env"
if [ ! -x "$venv/bin/python" ]; then "$python" -m venv "$venv"; fi
"$venv/bin/python" -m pip install --only-binary=:all: --disable-pip-version-check -q \
  'kokoro-onnx==0.7.0' 'onnxruntime==1.23.2' 'pywhispercpp==1.4.1' 'espeakng-loader==0.2.4' 'phonemizer==3.6.0' 'numpy==2.2.6'

verify(){
  [ -f "$1" ] && [ ! -L "$1" ] && [ "$(/usr/bin/shasum -a 256 "$1" | cut -d ' ' -f 1)" = "$2" ]
}
fetch_model(){
  local target="$root/$1"
  if [ -e "$target" ] || [ -L "$target" ]; then
    verify "$target" "$2" || { echo "Modelo diferente em $target. Arquivo preservado."; exit 1; }
    return
  fi
  echo "Baixando $1…"
  temp=$(mktemp "$root/voz.XXXXXXXX")
  trap 'rm -f "$temp"' EXIT
  curl --proto '=https' --proto-redir '=https' --fail --location --retry 2 --progress-bar "$3/$1" -o "$temp"
  verify "$temp" "$2" || { echo "Falha de integridade em $1. Tente novamente."; exit 1; }
  ln "$temp" "$target"
  rm -f "$temp"
  trap - EXIT
}

release='https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1'
fetch_model ggml-base.bin 60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main'
fetch_model kokoro-v1.0.onnx beb0d1848dee9a49da392cc3df26958d46cfa35d321edf434f52949153f0df3a "$release"
fetch_model voices-v1.0.bin bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d "$release"
"$venv/bin/python" -I speech.py "$root" --check
export OLLAMA_HOST=http://127.0.0.1:11434
if ! ollama show qwen3:1.7b >/dev/null 2>&1; then
  echo 'Preparando o Qwen3 1.7B para a conversa…'
  ollama pull qwen3:1.7b || echo 'Sem o modelo rápido. Abra o Ollama e repita o instalador. Usando o 8B se disponível.'
fi
node abrir-central.mjs --painel
