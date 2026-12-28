"""Optional natural voice: a compact Chatterbox on the Mac's GPU. Same pipe protocol as speech.py."""
import base64
import json
import os
import sys
from pathlib import Path

# The library prints while it loads. Only replies may reach the parent.
answers = os.fdopen(os.dup(1), 'w')
os.dup2(2, 1)
os.environ['HF_HUB_OFFLINE'] = '1'

import mlx.core as mx
import mlx.nn as nn
import numpy as np
from mlx_audio.tts.models.chatterbox.chatterbox import Conditionals, Model
from mlx_audio.tts.models.chatterbox.config import ModelConfig
from mlx_audio.tts.models.chatterbox.t3.cond_enc import T3Cond

# Unused buffers otherwise grow to 3.7 GB and push the other models to disk.
mx.set_cache_limit(128 * 1024 * 1024)
root = Path(sys.argv[1]).resolve() / 'voice-lab' / 'chatterbox-rapida'
model = Model(ModelConfig.from_dict(json.loads((root / 'config.json').read_text())))
model.t3.tfmr.model.embed_tokens = nn.Embedding(8, 1024)  # Unused table, saved tiny.
nn.quantize(model.t3.tfmr, group_size=64, bits=8)
weights = mx.load(str(root / 'model.safetensors'))
for part in ('t3', 's3gen'):
    module = getattr(model, part)
    module.load_weights([(k[len(part) + 1:], v) for k, v in weights.items() if k.startswith(part + '.')], strict=True)
    mx.eval(module.parameters())
del weights
# Only needed to copy a new voice. The two voices here are ready-made.
model.ve = model._s3_tokenizer = None
model.eval()
model._init_text_tokenizers(root)
model.s3gen.flow.n_timesteps = 5  # Half of the default, twice as fast.


def voice(name):
    data = mx.load(str(root / (name + '.safetensors')))
    return Conditionals(
        T3Cond(speaker_emb=data['t3.speaker_emb'], cond_prompt_speech_tokens=data['t3.tokens'],
               emotion_adv=mx.ones((1, 1, 1)) * 0.1),
        {k[4:]: v for k, v in data.items() if k.startswith('gen.')})


voices = {'cb_masculina': voice('masculina'), 'cb_feminina': voice('feminina')}


def reply(req):
    text = req['text']
    # About 25 tokens a second of speech. The limit stops a runaway sentence.
    limit = min(1000, 75 + len(text) * 4)
    part = next(model.generate(text=text, conds=voices[req['voice']], lang_code='pt',
                               max_new_tokens=limit, verbose=False))
    audio = np.array(part.audio).reshape(-1)
    if not 0 < len(audio) <= 24000 * 40 or not np.isfinite(audio).all():
        raise ValueError('audio')
    audio = audio * min(4, 0.8 / max(float(np.abs(audio).max()), 1e-4))
    return {'audio': base64.b64encode((np.clip(audio, -1, 1) * 32767).astype('<i2').tobytes()).decode('ascii')}


reply({'voice': 'cb_masculina', 'text': 'Olá, tudo bem?'})  # The first run compiles for the GPU.
for line in sys.stdin:
    try:
        result = reply(json.loads(line))
    except Exception:
        result = {'error': True}
    print(json.dumps(result), file=answers, flush=True)
