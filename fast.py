"""Optional quick voice: Supertonic 3 on the CPU. Same pipe protocol as speech.py."""
import base64
import json
import os
import sys
from pathlib import Path

# Only replies may reach the parent.
answers = os.fdopen(os.dup(1), 'w')
os.dup2(2, 1)
os.environ['HF_HUB_OFFLINE'] = '1'

import numpy as np
from supertonic import TTS

root = Path(sys.argv[1]).resolve() / 'voice-lab' / 'supertonic-3'
speaker = TTS(model='supertonic-3', model_dir=str(root), auto_download=False,
              intra_op_num_threads=4, inter_op_num_threads=1)
voices = {'st_masculina': speaker.get_voice_style('M3'), 'st_feminina': speaker.get_voice_style('F4')}


def reply(req):
    # Five steps instead of eight: twice as fast. Above 1.25 words get harder to hear.
    audio, _ = speaker.synthesize(req['text'], voice_style=voices[req['voice']], lang='pt',
                                  speed=req['pace'], total_steps=5)
    audio = np.asarray(audio).reshape(-1)
    if not 0 < len(audio) <= speaker.sample_rate * 40 or not np.isfinite(audio).all():
        raise ValueError('audio')
    pcm = (np.clip(audio, -1, 1) * 32767).astype('<i2').tobytes()
    return {'audio': base64.b64encode(pcm).decode('ascii'), 'rate': speaker.sample_rate}


for line in sys.stdin:
    try:
        result = reply(json.loads(line))
    except Exception:
        result = {'error': True}
    print(json.dumps(result), file=answers, flush=True)
