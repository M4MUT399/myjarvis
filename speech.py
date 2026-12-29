"""Local audio worker. Only the parent process has access to these pipes."""
import base64
import json
import sys
from pathlib import Path

import numpy as np
import onnxruntime as rt
from kokoro_onnx import Kokoro
from pywhispercpp.model import Model

root = Path(sys.argv[1]).resolve()
# Small hears short Portuguese questions better for about 0.1 s more. Base is the fallback.
small = root / 'ggml-small.bin'
ready = small.is_file() and not small.is_symlink() and small.stat().st_size == 487601967
model = (small if ready else root / 'ggml-base.bin').resolve(strict=True)
recognizer = Model(str(model), n_threads=4, no_context=True, print_progress=False,
                   print_realtime=False, print_timestamps=False, temperature_inc=0.0,
                   redirect_whispercpp_logs_to=None)
options = rt.SessionOptions()
options.intra_op_num_threads = 3
options.inter_op_num_threads = 1
options.add_session_config_entry('session.intra_op.allow_spinning', '0')
session = rt.InferenceSession(str(root / 'kokoro-v1.0.onnx'), options, providers=['CPUExecutionProvider'])
speaker = Kokoro.from_session(session, str(root / 'voices-v1.0.bin'))


def reply(req):
    if 'pcm' in req:
        samples = np.frombuffer(base64.b64decode(req['pcm'], validate=True), '<i2').astype('float32') / 32768
        # 50 encoder steps/s. A tight window made Whisper repeat and invent text at the
        # end of 9 s sentences and hear "E da França?" as "Ida França".
        width = min(1500, max(768, len(samples) * 3 // 640))
        parts = recognizer.transcribe(samples, language=req['lang'], audio_ctx=width,
                                      initial_prompt=req['hint'])
        return {'text': ' '.join(p.text.strip() for p in parts)}
    if req.get('voice') not in ('pm_alex', 'pf_dora', 'pm_santa'):
        raise ValueError('voice')
    audio, rate = speaker.create(req['text'], voice=req['voice'], lang='pt-br',
                                 speed=min(1.5, max(0.7, req.get('pace', 1.2) / 1.2)))
    if rate != 24000 or not 0 < len(audio) <= 24000 * 40:
        raise ValueError('audio')
    pcm = (np.clip(audio, -1, 1) * 32767).astype('<i2').tobytes()
    return {'audio': base64.b64encode(pcm).decode('ascii')}


if '--check' in sys.argv:
    reply({'voice': 'pm_alex', 'text': 'Olá, tudo bem?'})
    print('OK · ' + ('Whisper Small' if ready else 'Whisper Base') + ' e Kokoro em português')
else:
    for line in sys.stdin:
        try:
            result = reply(json.loads(line))
        except Exception:
            result = {'error': True}
        print(json.dumps(result), flush=True)
