"""Offline Chromium fixture. No Gemini account or network required."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
base=Path('integrations/connector/extension/gemini')
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv("CHROME","/usr/bin/chromium"),args=["--no-sandbox"])
 def run(mode):
  p=b.new_page()
  p.set_content('''<div class="input-area"><input type="file"><div role="textbox" contenteditable="true"></div><button aria-label="Send message">send</button></div>''')
  for f in ('gemini-selectors.js','gemini-dom.js'):p.add_script_tag(path=str(base/f))
  result=p.evaluate("""async mode=>{
   const dom=GomoGeminiDom.createGeminiDom({doc:document,timing:{pollMs:8,attachWaitMs:40,audioWaitMs:450,audioQuietMs:35,sendConfirmTimeoutMs:100,sendEnableWaitMs:150}})
   const area=document.querySelector('.input-area'),input=area.querySelector('input'),btn=area.querySelector('button')
   const name='nuni-cc0d7fb7.wav',calls=[]
   let sent=0
   function chip(text){const x=document.createElement('div');x.className='file-preview';x.innerHTML='<span>WAV</span><span></span>';x.lastChild.textContent=text;area.append(x)}
   if(mode==='paste')input.remove()
   if(mode==='existing')chip('nuni-3db86eba')
   btn.onclick=()=>{sent++;btn.setAttribute('aria-label','Stop response')}
   for(const type of ['change','paste','drop'])area.addEventListener(type,e=>{
    const files=(e.clipboardData||e.dataTransfer||input).files
    if(!files.length)return
    calls.push([type,files[0].name])
    if(mode==='none')return
    setTimeout(()=>{chip(mode==='full'?name:name.slice(0,-4));if(mode==='double')chip('nuni-cc0d7fb7 (1)')},mode==='slow'?120:0)
   })
   const a={name,mimeType:'audio/wav',dataUrl:'data:audio/wav;base64,QUJD'}
   const out=await dom.submit({prompt:'test',stage:'analysis',attachments:[a]})
   return {calls,sent,error:out.errorCode}
  }""",mode)
  p.close()
  return result
 for mode in ['stem','full','slow','paste','none','existing','double']:
  r=run(mode)
  print(mode,r,flush=True)
  assert len(r['calls'])==(0 if mode=='existing' else 1)
  assert r['sent']==int(mode in ['stem','full','slow','paste'])
 b.close()
