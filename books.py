"""Import EPUB, HTML and UTF-8 text, sanitizing active content."""
import base64, hashlib, io, json, mimetypes, posixpath, zipfile
from urllib.parse import unquote, urlsplit
from lxml import etree, html

ALLOWED=set('div section article p h1 h2 h3 h4 h5 h6 span em strong b i u s small sub sup blockquote pre code ul ol li a img table thead tbody tr th td caption br hr details summary figure figcaption dl dt dd'.split())
DROP=set('script style iframe object embed form input button textarea select link meta base svg math'.split())
def clean(node, assets=None, path='', prefix=''):
    for el in list(node.iter()):
        if not isinstance(el.tag,str): continue
        tag=etree.QName(el).localname.lower() if el.tag.startswith('{') else el.tag.lower()
        el.tag=tag
        if tag in DROP:
            if el.getparent() is not None: el.drop_tree()
            continue
        if tag not in ALLOWED and el is not node:
            el.drop_tag();continue
        attrs=dict(el.attrib);el.attrib.clear()
        for key in ('id','data-translation-id','data-source-id','data-source-file','colspan','rowspan','alt','title'):
            if key in attrs: el.set(key, prefix+attrs[key] if key=='id' else attrs[key])
        if tag=='details': el.set('class','original')
        if 'english-text' in attrs.get('class',''):el.set('class','english-text')
        if tag=='a':
            href=attrs.get('href','');u=urlsplit(href)
            if href.startswith('#'):el.set('href','#'+prefix+href[1:])
            elif u.scheme in ('http','https','mailto'):el.set('href',href);el.set('target','_blank');el.set('rel','noopener noreferrer')
            elif assets is not None and not u.scheme and not u.netloc:
                dest=posixpath.normpath(posixpath.join(posixpath.dirname(path),unquote(u.path)))
                el.set('href','#'+hashlib.sha1(dest.encode()).hexdigest()[:10]+'-'+unquote(u.fragment))
        if tag=='img':
            src=attrs.get('src','');u=urlsplit(src)
            if src.startswith(('data:image/png;base64,','data:image/jpeg;base64,','data:image/gif;base64,','data:image/webp;base64,')):el.set('src',src)
            elif assets is not None and not u.scheme and not u.netloc:
                name=posixpath.normpath(posixpath.join(posixpath.dirname(path),unquote(u.path)))
                mime=mimetypes.guess_type(name)[0]
                if name in assets and mime in ('image/png','image/jpeg','image/gif','image/webp'):
                    el.set('src','data:'+mime+';base64,'+base64.b64encode(assets[name]).decode())
            el.set('loading','lazy')
    return etree.tostring(node,method='html',encoding='unicode')

def parse(raw,name):
    chapters=[];title=name.rsplit('.',1)[0]
    if name.lower().endswith('.epub'):
        z=zipfile.ZipFile(io.BytesIO(raw))
        if len(z.infolist())>12000 or sum(x.file_size for x in z.infolist())>150*1024*1024:raise ValueError('EPUB 解压后过大（上限150MB）')
        assets={n:z.read(n) for n in z.namelist()}
        parser=etree.XMLParser(resolve_entities=False,no_network=True)
        container=etree.fromstring(assets['META-INF/container.xml'],parser)
        opath=container.xpath('//*[local-name()="rootfile"]/@full-path')[0]
        opf=etree.fromstring(assets[opath],parser)
        titles=opf.xpath('//*[local-name()="title"]/text()');title=titles[0] if titles else title
        manifest={e.get('id'):posixpath.normpath(posixpath.join(posixpath.dirname(opath),unquote(e.get('href')))) for e in opf.xpath('//*[local-name()="manifest"]/*')}
        for item in opf.xpath('//*[local-name()="spine"]/*'):
            path=manifest[item.get('idref')];doc=html.fromstring(assets[path]);body=doc.find('body');body=body if body is not None else doc
            heads=body.xpath('.//h1|.//h2|.//h3|.//title');label=heads[0].text_content().strip() if heads else '第 '+str(len(chapters)+1)+' 节'
            prefix=hashlib.sha1(path.encode()).hexdigest()[:10]+'-'
            body.set('id','');chapters.append({'title':label[:160],'html':clean(body,assets,path,prefix)})
    elif name.lower().endswith(('.html','.htm')):
        doc=html.fromstring(raw.decode('utf-8-sig'));titles=doc.xpath('//title/text()');title=titles[0] if titles else title
        sections=doc.xpath('//*[contains(concat(" ",normalize-space(@class)," ")," book-section ")]')
        bilingual=bool(sections) and bool(doc.xpath('//*[@data-translation-id]'))
        if not sections:sections=doc.xpath('//body') or [doc]
        for sec in sections:
            heads=sec.xpath('.//h1|.//h2|.//h3');label=heads[0].text_content().strip() if heads else '正文'
            chapters.append({'title':label[:160],'html':clean(sec,prefix='' if bilingual else 'html-')})
    elif name.lower().endswith('.txt'):
        text=raw.decode('utf-8-sig');sec=html.Element('section')
        for line in text.splitlines():
            if line.strip():html.etree.SubElement(sec,'p').text=line
        chapters=[{'title':'正文','html':clean(sec)}]
    else:raise ValueError('请选择 EPUB、HTML 或 UTF-8 TXT 文件')
    if not chapters:raise ValueError('未发现可阅读正文，暂不支持加密书籍')
    # Stable roots for annotations, preserving existing bilingual paragraph IDs.
    for ci,ch in enumerate(chapters):
        doc=html.fromstring(ch['html'])
        for j,e in enumerate(doc.xpath('.//p|.//h1|.//h2|.//h3|.//li|.//blockquote|.//td|.//pre')):
            if not e.get('id'):e.set('id',f'c{ci}-p{j}')
        ch['html']=etree.tostring(doc,method='html',encoding='unicode')
    return {'id':hashlib.sha256(raw).hexdigest()[:20],'title':title,'chapters':chapters}
