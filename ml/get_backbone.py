"""Download ConvNeXt-Tiny pretrained on ImageNet-22k (from the public ONNX model zoo) and save it as PyTorch weights.

usage: python get_backbone.py convnext_tiny.pt
"""
import sys, urllib.request, numpy as np, onnx, timm, torch, onnxruntime as ort
from onnx import numpy_helper
URL = "https://media.githubusercontent.com/media/onnx/models/main/Computer_Vision/convnext_tiny_in22k_Opset16_timm/convnext_tiny_in22k_Opset16.onnx"
urllib.request.urlretrieve(URL, 'backbone.onnx'); g = onnx.load('backbone.onnx').graph
I = {i.name: numpy_helper.to_array(i) for i in g.initializer}; made_by = {o: n for n in g.node for o in n.output}
net = timm.create_model('convnext_tiny', num_classes=21841); sd = net.state_dict(); new = {}
gammas = iter([I[x] for n in g.node if n.op_type == 'Mul' for x in n.input if x in I and I[x].ndim == 4 and I[x].shape[0] == 1 and I[x].shape[2:] == (1, 1)])
for k, v in sd.items():
    a = I.get(k)
    if k.endswith('gamma'): a = next(gammas)
    elif a is None:                                 # the export renamed and transposed linear layers: find them through their bias
        add = next(n for n in g.node if n.op_type == 'Add' and k[:-6] + 'bias' in n.input)
        mm = next(made_by[x] for x in add.input if x in made_by); a = next(I[x] for x in mm.input if x in I).T
    new[k] = torch.from_numpy(np.array(a)).reshape(v.shape).float()
net.load_state_dict(new); net.eval(); x = torch.randn(1, 3, 224, 224); s = ort.InferenceSession('backbone.onnx')
assert abs(s.run(None, {s.get_inputs()[0].name: x.numpy()})[0] - net(x).detach().numpy()).max() < 1e-3, 'weights do not match'
torch.save({k: v for k, v in new.items() if not k.startswith('head.fc')}, sys.argv[1]); print('ok')
