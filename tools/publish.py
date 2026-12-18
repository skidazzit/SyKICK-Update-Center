"""Build only public, verified firmware. Never execute code from a release."""
import hashlib, html, json, re, shutil, subprocess, tempfile, zipfile
from pathlib import Path

site=Path('_site')
parts={'app':('SyKICK-Chatbot-app.bin',0x20000,0x3f0000),
       'assets':('SyKICK-Chatbot-assets.bin',0x800000,0x800000),
       'boot':('SyKICK-Chatbot-boot-selection.bin',0xd000,8192),
       'table':('partition-table.bin',0x8000,3072),
       'full':('SyKICK-Chatbot-full.bin',0,0x1000000)}
def check(data,tag):
    m=json.loads(data['firmware/release.json'])
    version='1.0.0-chat.'+tag.split('-')[0][1:]
    if m['version']!=version or ('-rc' in tag and m['candidate']!=tag):
        raise ValueError('Tag and release manifest disagree')
    full=data['firmware/SyKICK-Chatbot-full.bin']
    for key,(file,offset,limit) in parts.items():
        b=data['firmware/'+file]
        if not 0<len(b)<=limit or m['files'][key]!={'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}:
            raise ValueError(file+' failed size or hash verification')
        if full[offset:offset+len(b)]!=b: raise ValueError('Full image mismatch: '+file)
    app=data['firmware/SyKICK-Chatbot-app.bin']
    if app[48:80].split(b'\0')[0]!=version.encode() or app[12:14]!=b'\x09\x00' or app[0]!=233:
        raise ValueError('Wrong app version or chip')
    if data['firmware/partition-table.bin']!=Path('firmware/partition-table.bin').read_bytes():
        raise ValueError('Unsupported partition layout')
    if data['firmware/SyKICK-Chatbot-boot-selection.bin']!=bytes([255])*8192:
        raise ValueError('Invalid boot selection')
    return version

def build(releases,download):
    records={}
    for r in releases:
        tag=r['tag_name']
        if r['draft'] or not re.fullmatch(r'v[1-9][0-9]{0,3}(-rc[1-9][0-9]{0,2})?',tag):continue
        if r['prerelease']!=('-rc' in tag):raise ValueError('Mark RC tags as pre-releases')
        records[tag]=r
    records.setdefault('v29-rc1',{'body':'Three face styles and smoother transitions.'})
    def order(t):
        v,_,rc=t[1:].partition('-rc')
        return int(v),int(rc or 1000)
    tags=sorted(records,key=order,reverse=True)
    for tag in tags:
        ver=tag.split('-')[0]
        manual='SyKICK-Chatbot-'+ver+'-User-and-Setup-Manual.pdf'
        files=['firmware/'+v[0] for v in parts.values()]+['firmware/release.json',manual]
        if tag=='v29-rc1':
            data={f:Path(f).read_bytes() for f in files}
        else:
            with tempfile.TemporaryDirectory() as tmp:
                z=Path(tmp)/'release.zip'
                download(tag,z)
                with zipfile.ZipFile(z) as archive:
                    if any(archive.getinfo(f).file_size>16777216 for f in files):raise ValueError('Unexpected size')
                    data={f:archive.read(f) for f in files}
        version=check(data,tag)
        if not data[manual].startswith(b'%PDF-'):raise ValueError('Missing guide')
        dest=site/tag
        (dest/'firmware').mkdir(parents=True,exist_ok=True)
        for f,b in data.items():(dest/f).write_bytes(b)
        for f in ['app.mjs','policy.mjs','restart.mjs','style.css']:
            (dest/f).write_text(Path(f).read_text().replace('policy.mjs?v=2','policy.mjs?v='+tag+'-4').replace('1.0.0-chat.29',version).replace('v29',ver))
        shutil.copytree('vendor',dest/'vendor',dirs_exist_ok=True)
        shutil.copy('sykick-bot-hd.png',dest)
        h=Path('index.html').read_text()
        h=h.replace('app.mjs?v=3','app.mjs?v='+tag+'-4').replace('v29 · RC 1',tag.replace('-rc',' · RC ')).replace('1.0.0-chat.29',version).replace('v29',ver)
        if '-rc' not in tag:h=h.replace('RELEASE CANDIDATE','STABLE').replace('This release candidate is awaiting hardware testing.','')
        notes=html.escape((records[tag].get('body') or '').strip().split('\n\n')[0].split('\r\n\r\n')[0][:1200])
        h=h.replace('Swipe down after startup and choose Face style for Classic, Playful or Futuristic.',notes)
        opts=''.join('<option value="'+t+'" '+('selected' if t==tag else '')+'>'+t+(' • Candidate' if '-rc' in t else ' • Stable')+'</option>' for t in tags)
        nav='<label>Firmware release <select id="versions" style="font:inherit;padding:8px;background:#142238;color:#ecf7ff;border:1px solid #52718b;border-radius:8px;margin:0 0 12px 6px" onchange="location.href=this.value+&quot;/&quot;">'+opts+'</select></label>'
        h=h.replace('<section aria-labelledby',nav+'<section aria-labelledby',1)
        (dest/'index.html').write_text(h.replace('location.href=this.value','location.href=\'../\'+this.value'))
        if tag==tags[0]:
            shutil.copytree(dest,site,dirs_exist_ok=True)
            (site/'index.html').write_text(h)
    print('Verified:',tags)

if __name__=='__main__':
    def download(tag,dest):
        subprocess.run(['gh','release','download',tag,'-p','SyKICK-Web.zip','-O',str(dest)],check=True)
    releases=json.loads(subprocess.check_output(['gh','api','--paginate','--slurp','repos/{owner}/{repo}/releases?per_page=100']))
    build([r for page in releases for r in page],download)
