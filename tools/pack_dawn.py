"""Bundle the existing game for a local single-player preview, without CDN or relay."""
from pathlib import Path
from base64 import b64encode
from argparse import ArgumentParser

source = Path(__file__).resolve().parent.parent / 'game2'


def data(name, mime='text/javascript'):
    return 'data:' + mime + ';base64,' + b64encode((source / name).read_bytes()).decode('ascii')


def replace(text, token, new):
    if token not in text:
        raise ValueError('missing template token ' + token)
    return text.replace(token, new)


def bundle():
    html = (source / 'game.html').read_text('utf8')
    css = (source / 'dawn.css').read_text('utf8')
    css = replace(css, './dawn.webp', data('dawn.webp', 'image/webp'))
    html = replace(html, '<link rel="stylesheet" href="./dawn.css">', '<style>' + css + '\n</style>')
    html = replace(html, './cover.svg', 'data:,')
    # The offline preview has no real Telegram session or shop parent.
    css_offline = '''
    body #mainMenu.subpage #worldPanel .world-online,body #mainMenu #menuBack,
    body #mainMenu #pausePanel #hostCurrentWorld,body #chatToggle{display:none!important}
    body #mainMenu.subpage #worldPanel .world-columns{grid-template-columns:1fr!important}
    body #mainMenu.subpage .menuBrand:has(#worldPanel.open){width:min(100%,560px)!important}
    '''
    html = replace(html, '</head>', '<style>'+css_offline+'</style></head>')
    html = replace(html, 'Скин виден друзьям в комнате.', 'До 256 КБ.')
    html = replace(html, 'src="headline.svg"', 'src="' + data('headline.svg', 'image/svg+xml') + '"')
    html = replace(html, 'Block World — Stars Shop', 'Block World 72 · Северный тракт')
    # Never send Telegram session data or invitations from a downloaded build.
    a = html.index('  const initData=parent===')
    b = html.index(' sendPacket(packet){', a)
    html = (html[:a] + "  queueMicrotask(()=>this.emit('error',{type:'auth',"
            "message:'Сетевая игра доступна в Telegram'}));\n }\n" + html[b:])
    # Keep the same controls, metadata, offline save schema and engine.
    html = replace(html, "const engineSources="+html.split('const engineSources=')[1].split('];')[0]+'];',
                   "const engineSources=['" + data('three.module.js') + "'];")
    for module in ['minecraft-utilities.js', 'resource-pack.js?v=4', 'low-spec.js', 'dawn.js', 'frontier.mjs']:
        html = replace(html, "import('./" + module + "')", "import('" + data(module.split('?')[0]) + "')")
    notices = '\n\n'.join((source / n).read_text('utf8') for n in ['LICENSE-MOJANG.txt', 'LICENSE-THREE.txt'])
    html = replace(html, '</head>', '<!--\n' + notices + '\n--></head>')
    assert 'cdn.jsdelivr' not in html and 'starsshopbot27.onrender.com' not in html
    assert "import('./" not in html and "?qa=" not in html
    return html


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    with args.out.open('x', encoding='utf-8') as file:
        file.write(bundle())
