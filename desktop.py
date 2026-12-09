"""Windows desktop entry point, bundled with Python and WebView2 host libraries."""
import ctypes, json, os, pathlib, sys, threading, time, traceback

APP=pathlib.Path(sys.executable).resolve().parent if getattr(sys,'frozen',False) else pathlib.Path(__file__).resolve().parent
DATA=APP/'data'
os.environ['MODU_DATA']=str(DATA)
TITLE='墨读 · 双语阅读器'

def main():
    DATA.mkdir(exist_ok=True)
    # A per-install mutex keeps multiple instances from writing the same book.
    import hashlib
    kernel=ctypes.WinDLL('kernel32',use_last_error=True)
    kernel.CreateMutexW.argtypes=[ctypes.c_void_p,ctypes.c_bool,ctypes.c_wchar_p];kernel.CreateMutexW.restype=ctypes.c_void_p
    mutex=kernel.CreateMutexW(None,False,'Local\\ModuReader-'+hashlib.sha256(str(APP).encode()).hexdigest()[:20])
    if ctypes.get_last_error()==183:
        user=ctypes.windll.user32;user.FindWindowW.restype=ctypes.c_void_p
        hwnd=user.FindWindowW(None,TITLE)
        if hwnd:user.ShowWindow(ctypes.c_void_p(hwnd),9);user.SetForegroundWindow(ctypes.c_void_p(hwnd))
        return
    import server
    server.init();server.backup()
    try:http=server.ThreadingHTTPServer(('127.0.0.1',18766),server.Handler)
    except OSError:http=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
    server.PORT=http.server_port
    serving=threading.Event()
    def serve():
        try:http.serve_forever()
        finally:serving.set()
    thread=threading.Thread(target=serve,daemon=True);thread.start()
    threading.Thread(target=server.ticker,daemon=True).start()
    if '--self-test' in sys.argv:
        from urllib.request import urlopen
        url=f'http://127.0.0.1:{server.PORT}'
        health=json.load(urlopen(url+'/api/health'));books=json.load(urlopen(url+'/api/books'))
        english=json.load(urlopen(url+'/api/dictionary?q=luck'))
        chinese=json.load(urlopen(url+'/api/dictionary?q=%E6%9C%BA%E4%BC%9A'))
        from codex_bridge import executable
        report={'health':health,'books':len(books),'english':bool(english['entries']),'chinese':bool(chinese['entries']),'codexFound':bool(executable()),'pythonBundled':getattr(sys,'frozen',False)}
        (DATA/'desktop-self-test.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
        http.shutdown();http.server_close();return
    import webview
    settings={}
    config=DATA/'window.json'
    if config.exists():
        try:settings=json.loads(config.read_text('utf-8'))
        except ValueError:pass
    webview.settings['ALLOW_DOWNLOADS']=True
    webview.settings['ALLOW_FILE_URLS']=False
    window=webview.create_window(TITLE,f'http://127.0.0.1:{server.PORT}',width=max(960,min(1900,settings.get('width',1440))),height=max(640,min(1200,settings.get('height',920))),min_size=(960,640),text_select=True,background_color='#f5f5f7')
    closing_state={'pending':False,'ready':False}
    def flush_and_close():
        try:
            snapshot=window.evaluate_js('window.moduDesktopSnapshot ? window.moduDesktopSnapshot() : null')
            if snapshot:server.save(snapshot['id'],snapshot['state'],snapshot.get('closeClient'))
            config.write_text(json.dumps({'width':window.width,'height':window.height}),encoding='utf-8')
            server.backup()
        except Exception:
            with (DATA/'desktop.log').open('a',encoding='utf-8') as log:traceback.print_exc(file=log)
        finally:
            closing_state['ready']=True
            window.destroy()
    def closing():
        # Never wait on WebView JavaScript from the UI close event: it deadlocks.
        if closing_state['ready']:return True
        if not closing_state['pending']:
            closing_state['pending']=True
            threading.Thread(target=flush_and_close,daemon=True).start()
        return False
    window.events.closing+=closing
    def watch_exit():
        serving.wait()
        try:window.destroy()
        except Exception:pass
    threading.Thread(target=watch_exit,daemon=True).start()
    try:webview.start(gui='edgechromium',private_mode=False,storage_path=str(DATA/'webview-profile'),icon=str(pathlib.Path(__file__).parent/'modu.ico'))
    finally:
        for event in list(server.RUNS.values()):event.set()
        # Allow a running Codex child to terminate and flush its response.
        deadline=time.monotonic()+6
        while server.RUNS and time.monotonic()<deadline:time.sleep(.1)
        server.backup();http.shutdown();http.server_close()
        kernel.CloseHandle.argtypes=[ctypes.c_void_p];kernel.CloseHandle(mutex)

if __name__=='__main__':
    try:main()
    except Exception:
        try:
            DATA.mkdir(exist_ok=True)
            with (DATA/'desktop.log').open('a',encoding='utf-8') as log:traceback.print_exc(file=log)
        except Exception:pass
        ctypes.windll.user32.MessageBoxW(None,'墨读启动失败。错误详情已写入 data\\desktop.log。\n请确认 Microsoft Edge WebView2 Runtime 已安装。','墨读',16)
        sys.exit(1)
