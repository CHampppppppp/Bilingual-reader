"""Build the portable app from any checkout path. User data is never bundled."""
from pathlib import Path
import os,sys,subprocess
root=Path(__file__).resolve().parents[1]
if os.name!='nt':raise SystemExit('Windows is required to build the Windows app.')
args=[sys.executable,'-m','PyInstaller','--noconfirm','--windowed','--name','墨读','--icon',str(root/'modu.ico'),'--distpath',str(root/'dist'),'--workpath',str(root/'build'),'--specpath',str(root/'build')]
for source,target in [(root/'web','web'),(root/'licenses','licenses'),(root/'modu.ico','.')]:args+=['--add-data',str(source)+os.pathsep+target]
dictionary=root/'data'/'dictionary'
if dictionary.exists():args+=['--add-data',str(dictionary)+os.pathsep+'data/dictionary']
else:print('Dictionary not built; offline lookup will ask for installation. Run scripts/build_dictionary.py first.')
args.append(str(root/'desktop.py'))
subprocess.run(args,cwd=root,check=True)
print('Portable app: '+str(root/'dist'/'墨读'/'墨读.exe'))
