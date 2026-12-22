# Key art

Everything under `apps/web/public/art` and `apps/web/public/icons` is rendered from these scripts with Blender 4.5. No outside assets, except the
letter shapes of Chakra Petch (SIL OFL), which the app already ships.

Work in an empty folder outside the repo, called `OUT` below. `blender` is the Blender executable.

1. Export the game's guns: start the web dev server, then `python tools/key-art/export_guns.py` (see its header).
2. Build the four players: `blender -b --python tools/key-art/build.py -- tiger OUT/guns OUT/figs`, then `falcon`, `dragon`, `buffalo`.
3. Unpack the font: `python -c "from fontTools.ttLib import TTFont as T; f=T('apps/web/node_modules/@fontsource/chakra-petch/files/chakra-petch-latin-700-italic.woff2'); f.flavor=None; f.save('OUT/chakra.ttf')"`
4. Render (no more than two or three at once: each needs a lot of GPU memory):
   - `blender -b --python tools/key-art/squad.py -- OUT/figs OUT/squad.png 1160 160`
   - `blender -b --python tools/key-art/squad.py -- OUT/figs OUT/heat.png 1160 64 heat`
   - `blender -b --python tools/key-art/wordmark.py -- OUT/chakra.ttf OUT/word.png 1100 96`
   - `blender -b --python tools/key-art/wordmark.py -- OUT/chakra.ttf OUT/wordheat.png 1100 48 heat`
   - `blender -b --python tools/key-art/busts.py -- OUT/figs OUT/busts 560 96 tiger buffalo falcon dragon icon`
5. Pack for the app: `python tools/key-art/pack.py OUT`.

Where things are: `sdf.py` is the modelling kit (plates cut from distance fields, blades, horns), `helmets.py` the four helmets, `figure.py` the
jacket, pose and gun. Set `VOX=0.002` when building for a quick look; the default is finer and about five times slower.
