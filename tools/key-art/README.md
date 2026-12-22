# Key art

The players: `apps/web/public/art`, `apps/web/public/icons` and `apps/web/src/assets/players` are made from these scripts with Blender 4.5.
No outside assets. Everyone wears the same black jumpsuit; the helmet and the pose tell players apart, and only the helmet has colour.

Work in an empty folder outside the repo, called `OUT` below. `blender` is the Blender executable.

1. Export the game's guns to `OUT/guns`: start the web dev server, then run `export_guns.py` (see its header).
2. Model (about half a minute; the two can run together):
   - `blender -b --python tools/key-art/body.py -- OUT`
   - `blender -b --python tools/key-art/parts.py -- OUT`
3. Pose the body and let the suit fall on it, about a minute each, two at a time at most:
   `blender -b --python tools/key-art/drape.py -- OUT cone plain slit lens`
4. Pictures, then models for the home screen:
   - `blender -b --python tools/key-art/render.py -- OUT cone plain slit lens`
   - `blender -b --python tools/key-art/export_glb.py -- OUT cone plain slit lens`
5. Pack for the app:
   - `python tools/key-art/pack.py OUT`
   - `node tools/key-art/pack_glb.mjs OUT`

Where things are: `cast.py` has the four poses, `parts.py` the helmets, boots and belt, `body.py` the mannequin and the cut of the suit, `member.py`
puts one player together, `stage.py` has the materials and lights, `sdf.py` is the modelling kit. The materials for the browser are in
`apps/web/src/fx/hero.ts`.

A new mask needs: a pose in `cast.py`, a helmet of the same name in `parts.py` (extra pieces are called `<name>-…`), an entry in `MASKS`
(`packages/shared/src/protocol.ts`), a name in `vi.ts` and a model in `hero.ts`.
