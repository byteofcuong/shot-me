# Key art

The players: `apps/web/public/art` and `apps/web/public/icons` are made from these scripts with Blender 4.5.
No outside assets. Everyone wears the same black jumpsuit; the helmet and the pose tell players apart, and only the helmet has colour.

Work in an empty folder outside the repo, called `OUT` below. `blender` is the Blender executable.

1. Export the game's guns to `OUT/guns`: start the web dev server, then run `export_guns.py` (see its header).
2. Model (about half a minute; the two can run together):
   - `blender -b --python tools/key-art/body.py -- OUT`
   - `blender -b --python tools/key-art/parts.py -- OUT`
3. Pose the body and let the suit fall on it, about a minute each, two at a time at most:
   `blender -b --python tools/key-art/drape.py -- OUT cone plain slit lens`
4. Pictures, about a minute and a half each, all three at once:
   - `blender -b --python tools/key-art/render.py -- OUT cone plain`
   - `blender -b --python tools/key-art/render.py -- OUT slit lens`
   - `blender -b --python tools/key-art/render.py -- OUT home` (the layers of the home screen)
5. Pack for the app: `python tools/key-art/pack.py OUT`

Where things are: `cast.py` has the four poses, `parts.py` the helmets, boots and belt, `body.py` the mannequin and the cut of the suit, `member.py`
puts one player together, `stage.py` has the materials and lights, `sdf.py` is the modelling kit. The light on a
player comes from the colour of the page behind (`PAGE`), so new team colours need new pictures.

A new mask needs: a pose in `cast.py`, a helmet of the same name in `parts.py` (extra pieces are called `<name>-…`), an entry in `MASKS`
(`packages/shared/src/protocol.ts`), and a name in `vi.ts`.
