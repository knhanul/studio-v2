"""Serve the standalone app only on loopback. No microphone or media files are served."""
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import os, json, threading, webbrowser, traceback
from pathlib import Path
from asr import recognize

HTML=Path(__file__).resolve().parent.parent/'NUNI-Studio-v2-0.20.0.html'
PORT=18763
HOST=f'127.0.0.1:{PORT}'
lock=threading.Lock()

class Handler(BaseHTTPRequestHandler):
    def reply(self,status,data,mime='application/json'):
        self.send_response(status)
        self.send_header('Content-Type',mime+'; charset=utf-8')
        self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Frame-Options','DENY')
        self.end_headers()
        self.wfile.write(data)
    def do_GET(self):
        if self.headers.get('Host')!=HOST or self.path!='/':
            return self.send_error(404)
        self.reply(200,HTML.read_bytes(),'text/html')
    def do_POST(self):
        if (self.headers.get('Host')!=HOST or self.headers.get('Origin')!='http://'+HOST
            or self.headers.get('X-Nuni-Request')!='transcribe' or self.path!='/recognize'):
            return self.send_error(403)
        size=int(self.headers.get('Content-Length','0'))
        if not 0<size<=150*1024*1024:
            return self.send_error(413)
        if not lock.acquire(False):
            return self.send_error(409)
        try:
            result=recognize(self.rfile.read(size),self.headers.get('X-Nuni-Model'))
            self.reply(200,json.dumps(result).encode())
        except (BrokenPipeError,ConnectionResetError):
            pass
        except Exception:
            traceback.print_exc()
            self.send_error(500)
        finally:
            lock.release()

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',PORT),Handler) as server:
        print('NUNI Studio  http://'+HOST+'   |   Ctrl+C to stop',flush=True)
        if not os.environ.get('NUNI_NO_BROWSER'):
            webbrowser.open('http://'+HOST)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
