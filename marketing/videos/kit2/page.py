"""Crée la page HTML de chaque vidéo kit2 à partir de sa spec.
Usage : python3 kit2/page.py semaine-NN nom1 nom2 …   (« yt » = format paysage)"""
import sys
for n in sys.argv[2:]:
  land = n == 'yt'
  open(f'{sys.argv[1]}/{n}.html', 'w').write(f'''<!doctype html><html lang="fr"{' data-format="paysage"' if land else ''}><head><meta charset="utf-8"><link rel="stylesheet" href="../kit2/kit2.css">
<script type="importmap">{{"imports":{{"three":"../lib/three.module.min.js"}}}}</script></head><body>
<script src="{n}.data.js"></script><script src="{n}.spec.js"></script><script type="module" src="../kit2/engine.js"></script>
</body></html>
''')
