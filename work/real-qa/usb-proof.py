"""PTY test fixture. It is intentionally outside the release archive."""
import argparse, csv, io, json, os, pty, select, shutil, socket, subprocess, sys, tempfile, threading, time, urllib.request, urllib.error, base64, re, secrets
from pathlib import Path
src=Path(__file__).resolve().parents[1]/'real-pot'
here=Path(__file__).resolve().parent
class Fixture(threading.Thread):
  def __init__(self):
    super().__init__(daemon=True)
    self.m,self.s=pty.openpty(); self.path=os.ttyname(self.s)
    self.end=threading.Event(); self.ready=False; self.zero=False; self.cal=False; self.running=False; self.logs=[]; self.token='1111222233334444';self.boot='AAAABBBB11112222';self.last=None;self.rid=None;self.target=0;self.actual=0;self.reject_next=False;self.clock=time.monotonic();self.base=240;self.heartbeat=0;self.stop_ok=True
    os.set_blocking(self.m,False)
  def write(self,d): os.write(self.m,(json.dumps(d)+'\n').encode())
  def status(self):
    return {'type':'status','protocol':1,'boot':self.boot,'startToken':self.token,'state':'running' if self.running else 'idle','calibrated':self.cal,'zeroed':self.zero,'stable':True,'scaleOk':True,'waterOk':True,'stopOk':self.stop_ok,'massG':self.base+self.actual if self.cal else None,'runId':self.rid if self.running else None,'targetMl':self.target if self.running else None,'deliveredG':self.actual if self.running else None,'lastResult':self.last}
  def finish(self,reason,valid):
    self.running=False;self.last={'runId':self.rid,'actualG':self.actual if valid else None,'lastReliableG':self.actual,'valid':valid,'reason':reason}
    self.write({'type':'result','boot':self.boot,**self.last})
  def run(self):
    b=b''; self.next=0
    while not self.end.is_set():
      try:
        if select.select([self.m],[],[],.025)[0]: b+=os.read(self.m,10000)
        while b'\n' in b:
          s,b=b.split(b'\n',1)
          try: d=json.loads(s)
          except (ValueError,TypeError):continue
          op=d.get('op')
          if not op:continue
          if op=='heartbeat': self.heartbeat=time.monotonic();continue
          self.logs.append(d);ok=True;reason='ok'
          if op=='zero': self.zero=True;self.cal=False
          if op=='calibrate': self.cal=True
          if op=='start':
            if self.reject_next or not self.stop_ok:ok=False;reason='stop_button'
            elif d['token']!=self.token:ok=False;reason='stale_token'
            else:
              self.running=True;self.rid=d['id'];self.target=d['ml'];self.actual=0.;self.token=secrets.token_hex(8)
          if op=='stop' and self.running:self.finish('operator_stop',True)
          self.write({'type':'ack','ok':ok,'id':d['id'],'boot':self.boot,'reason':reason})
        now=time.monotonic()
        if now>=self.next:
          self.next=now+.2
          if self.running:
            self.actual=min(self.target,round(self.actual+.4,1))
            if self.actual>=self.target:self.finish('complete',True)
          self.write(self.status())
      except (OSError,ValueError):
        self.end.wait(.05)
  def close(self):
    self.end.set();self.join(1); os.close(self.m);os.close(self.s)
def main():
  with tempfile.TemporaryDirectory() as tmp:
    copy=Path(tmp)/'station';shutil.copytree(src,copy,ignore=shutil.ignore_patterns('data','.venv','__pycache__','firmware'))
    with socket.socket() as sock: sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
    fixture=Fixture()
    proc=subprocess.Popen([sys.executable,'-u','app.py','--port',str(port),'--usb',fixture.path],cwd=copy,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
    try:
      lines=''.join(proc.stdout.readline() for _ in range(5));pw=re.search(r'Пароль: (\S+)',lines)[1];url=f'http://127.0.0.1:{port}'; creds='Basic '+base64.b64encode(('kaplya:'+pw).encode()).decode();fixture.start()
      def api(path,obj=None,auth=True,origin=None):
        req=urllib.request.Request(url+path,data=None if obj is None else json.dumps(obj).encode(),headers={'Authorization':creds if auth else '', 'Origin':origin or url,'Content-Type':'application/json'})
        try:
          with urllib.request.urlopen(req,timeout=4) as response:
            content=response.read()
            return response.status, json.loads(content) if not path.endswith('csv') else content
        except urllib.error.HTTPError as e:return e.code,e.read().decode()
      state=lambda:api('/api/state')[1]
      def wait(test,maxsecs=4):
        t=time.monotonic()
        while not test():
          if time.monotonic()-t>maxsecs: raise AssertionError('timeout')
          time.sleep(.08)
      wait(lambda:state()['online'])
      assert api('/api/state',auth=False)[0]==401
      assert api('/api/action',{},origin='http://elsewhere')[0]==403
      def act(op,**extra):return api('/api/action',{'op':op,'id':secrets.token_hex(12),'session':state()['session'],**extra})
      assert act('zero')[0]==200;assert act('calibrate',grams=100)[0]==200;wait(lambda:state()['board']['calibrated'])
      run={'op':'start','id':secrets.token_hex(12),'session':state()['session'],'ml':10,'token':state()['board']['startToken']}
      assert api('/api/action',run)[0]==200;assert api('/api/action',run)[0]==200
      assert len([r for r in fixture.logs if r['op']=='start'])==1
      wait(lambda:state()['board']['state']=='running');assert act('stop')[0]==200
      wait(lambda:state()['history'][0]['ended'] is not None)
      record=state()['history'][0];assert record['valid']==1 and record['reason']=='operator_stop' and record['actual']==fixture.last['actualG']
      fixture.reject_next=True
      assert act('start',ml=50,token=fixture.token)[0]==409
      assert len(state()['history'])==1
      fixture.reject_next=False
      assert act('start',ml=30,token=fixture.token)[0]==200
      wait(lambda:state()['board']['state']=='running')
      fixture.finish('weight_jump',False)
      wait(lambda:state()['history'][0]['ended'] is not None)
      assert state()['history'][0]['valid']==0 and state()['history'][0]['actual'] is None
      csv_data=api('/api/history.csv')[1];assert csv_data.startswith(b'\xef\xbb\xbf') and 'operator_stop' in csv_data.decode('utf-8-sig')
      env={**os.environ,'REAL_PROOF_URL':url,'REAL_PROOF_PASSWORD':pw}
      subprocess.run(['node',str(here/'browser.cjs')],env=env,check=True)
      old=state()['session'];fixture.close();wait(lambda:not state()['online'])
      assert act('start',ml=30,token='nolink')[0]==409
      assert state()['board'] is None
      print('passed: 401/auth, origin, calibration, at-most-once USB command, partial valid stop, rejected start, invalid final, exported CSV, UI, disconnect blocks starts.')
    finally:
      if fixture.is_alive():fixture.close()
      proc.terminate();proc.wait(timeout=5)
if __name__=='__main__':main()
