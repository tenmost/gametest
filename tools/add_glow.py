"""Add an emissive (glow) map to a static Meshy prop GLB from its own bright violet/magenta base colours.
usage: add_glow.py in.glb out.glb [--smin .45 --vmin .55 --gain 1.0] ; prints glow vertex centroid (fraction of bbox)."""
import sys, io, json, struct, argparse, numpy as np
from PIL import Image
sys.path.insert(0, '/home/claude/gametest/tools')
from optimize_glb import load, acc_array, view_bytes
ap = argparse.ArgumentParser(); ap.add_argument('inp'); ap.add_argument('out')
ap.add_argument('--smin', type=float, default=.45); ap.add_argument('--vmin', type=float, default=.55)
ap.add_argument('--hlo', type=float, default=.70); ap.add_argument('--hhi', type=float, default=.90)
ap.add_argument('--gain', type=float, default=1.0); ap.add_argument('--preview', default='')
a = ap.parse_args()
j, b = load(a.inp)
mat = j['materials'][0]; ti = mat['pbrMetallicRoughness']['baseColorTexture']['index']
img = Image.open(io.BytesIO(view_bytes(j, b, j['images'][j['textures'][ti]['source']]['bufferView']))).convert('RGB')
hsv = np.asarray(img.convert('HSV')).astype(np.float32) / 255
h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
hm = np.clip(1 - np.maximum(a.hlo - h, h - a.hhi) / .04, 0, 1)
m = hm * np.clip((s - a.smin) / .15, 0, 1) * np.clip((v - a.vmin) / .15, 0, 1)
from PIL import ImageFilter
mi = Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))
m = np.asarray(mi).astype(np.float32) / 255
rgb = np.asarray(img).astype(np.float32) / 255
em = np.clip(rgb * m[..., None] * a.gain * 1.25, 0, 1)
eimg = Image.fromarray((em * 255).astype(np.uint8))
if a.preview: eimg.save(a.preview)
buf = io.BytesIO(); eimg.save(buf, 'JPEG', quality=88); data = buf.getvalue()
binb = bytearray(b)
while len(binb) % 4: binb.append(0)
off = len(binb); binb += data
while len(binb) % 4: binb.append(0)
j['bufferViews'].append({'buffer': 0, 'byteOffset': off, 'byteLength': len(data)})
j['images'].append({'mimeType': 'image/jpeg', 'bufferView': len(j['bufferViews']) - 1})
j['textures'].append({'sampler': 0, 'source': len(j['images']) - 1})
for M in j['materials']:
    M['emissiveTexture'] = {'index': len(j['textures']) - 1, 'texCoord': 0}; M['emissiveFactor'] = [1, 1, 1]
j['buffers'][0]['byteLength'] = len(binb)
js = json.dumps(j, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
tot = 12 + 8 + len(js) + 8 + len(binb)
with open(a.out, 'wb') as f:
    f.write(struct.pack('<III', 0x46546C67, 2, tot)); f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
    f.write(struct.pack('<II', len(binb), 0x004E4942)); f.write(binb)
# centroid of glowing vertices
P = []; W = []
for me in j['meshes']:
    for pr in me['primitives']:
        pos = acc_array(j, bytes(binb), pr['attributes']['POSITION']); uv = acc_array(j, bytes(binb), pr['attributes']['TEXCOORD_0'])
        tu = (uv[:, 0] % 1 * (m.shape[1] - 1)).astype(int); tv = (uv[:, 1] % 1 * (m.shape[0] - 1)).astype(int)
        P.append(pos); W.append(m[tv, tu])
P = np.concatenate(P); W = np.concatenate(W); mn, mx = P.min(0), P.max(0)
print(a.out, 'glow px %.3f' % m.mean(), 'glow verts', int((W > .5).sum()))
if W.sum() > 0:
    sel = W > .5
    for side, cond in (('x<0', P[:, 0] < 0), ('x>0', P[:, 0] >= 0)):
        k = sel & cond
        if k.sum() > 20: print('  centroid', side, ((P[k].mean(0) - mn) / (mx - mn)).round(3), 'n', int(k.sum()))
