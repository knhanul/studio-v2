"""Korean transcription. The input audio stays on this computer."""
import json, os, sys, io
from pathlib import Path

def recognize(audio, model_name):
    from faster_whisper import WhisperModel
    if model_name not in ('tiny','base','small'):
        raise ValueError('Unknown model')
    local = os.environ.get('NUNI_WHISPER_DIR') or model_name
    model=WhisperModel(local,device='cpu',compute_type='int8',cpu_threads=min(6,os.cpu_count() or 2))
    segments,info=model.transcribe(io.BytesIO(audio),language='ko',task='transcribe',
        word_timestamps=True,beam_size=5,condition_on_previous_text=False,
        vad_filter=True,vad_parameters=dict(min_silence_duration_ms=550,speech_pad_ms=180))
    words=[dict(word=w.word,start=round(w.start,3),end=round(w.end,3),probability=round(w.probability,4))
        for seg in segments for w in (seg.words or []) if w.word.strip() and w.end>w.start]
    return dict(language='ko',duration=info.duration,words=words)

if __name__=='__main__':
    src=sys.argv[1]
    result=recognize(sys.stdin.buffer.read() if src=='-' else Path(src).read_bytes(),sys.argv[2] if len(sys.argv)>2 else 'base')
    payload=json.dumps(result,ensure_ascii=False).encode('utf8')
    if src=='-':
        sys.stdout.buffer.write(b'\nNUNI_RESULT:'+payload+b'\n')
    else:
        Path(src+'.json').write_bytes(payload)
