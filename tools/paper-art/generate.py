"""Regenerates the paper cut-out art. Needs: pip install playwright && playwright install chromium.

  python tools/paper-art/generate.py            # writes tools/paper-art/out/
  python tools/paper-art/generate.py --install  # also copies into public/assets/

Pages: animals.html (13 animal heads), characters.html (4 players x idle/walk),
sprites.html (cars, tanks, balls, tokens, chips, dice, props, ships, cards).
"""
import base64, os, shutil, sys
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(HERE, 'out')
ANIMALS = ['bear', 'panda', 'rabbit', 'penguin', 'duck', 'chicken', 'owl', 'frog', 'monkey', 'parrot', 'snake', 'crocodile', 'narwhal']


def save(data_url, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, 'wb').write(base64.b64decode(data_url.split(',')[1]))


with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 400, 'height': 400})
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))

    pg.goto('file://' + HERE + '/animals.html')
    for n in ANIMALS:
        save(pg.evaluate(f"draw('{n}')"), f'{OUT}/animals/{n}.png')

    pg.goto('file://' + HERE + '/characters.html')
    for col in ['red', 'blue', 'green', 'yellow']:
        for kind, n in (('idle', 4), ('walk', 8)):
            for i in range(n):
                save(pg.evaluate(f"frame('{col}','{kind}',{i})"), f'{OUT}/characters/{col}-{kind}{i}.png')
        save(pg.evaluate(f"frame('{col}','idle',0)"), f'{OUT}/characters/{col}.png')

    pg.goto('file://' + HERE + '/sprites.html')
    for n in pg.evaluate('names'):
        save(pg.evaluate(f"render('{n}')"), f'{OUT}/{n}.png')
    b.close()

print('errors:', errs)
if '--install' in sys.argv:
    for sub in os.listdir(OUT):
        shutil.copytree(os.path.join(OUT, sub), os.path.join(ROOT, 'public', 'assets', sub), dirs_exist_ok=True)
    print('installed into public/assets')
