"""Shared pieces for Eos's models: the text features (must match src/ops/ml/text.ts),
a small neural network trained with Adam, and the JSON export the app reads.
Only numpy is needed."""
import base64
import json
import re
import unicodedata

import numpy as np

HASH_DIM = 4096


def fnv1a(s: str) -> int:
    h = 0x811C9DC5
    for b in s.encode("utf-8"):
        h ^= b
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h


def normalise(text: str) -> str:
    t = unicodedata.normalize("NFKD", text.lower())
    t = "".join(c for c in t if not unicodedata.combining(c))
    t = re.sub(r"[0-9]", "0", t)
    t = re.sub(r"[^a-z0 ]+", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def concepts(lexicon):
    """{concept: [prefixes]} from the lexicon text."""
    return {k: v.split() for k, v in (lexicon or {}).items()}


def features(text: str, lex=None) -> dict:
    """Word, word-pair and letter n-gram features, plus lexicon concepts, hashed into HASH_DIM slots."""
    words = normalise(text).split(" ")
    words = [w for w in words if w]
    feats = []
    for c, prefixes in (lex or {}).items():
        for w in words:
            if any(w.startswith(p) for p in prefixes):
                feats += ["k:" + c, "k:" + c]
                break
    for i, w in enumerate(words):
        feats.append("w:" + w)
        if i + 1 < len(words):
            feats.append("b:" + w + "_" + words[i + 1])
        p = " " + w + " "
        for n in (3, 4):
            for j in range(len(p) - n + 1):
                feats.append("c:" + p[j:j + n])
    out = {}
    for f in feats:
        k = fnv1a(f) % HASH_DIM
        out[k] = out.get(k, 0.0) + 1.0
    norm = np.sqrt(sum(v * v for v in out.values())) or 1.0
    return {k: v / norm for k, v in out.items()}


def vectorise(texts, lex=None):
    X = np.zeros((len(texts), HASH_DIM), dtype=np.float32)
    for i, t in enumerate(texts):
        for k, v in features(t, lex).items():
            X[i, k] = v
    return X


class MLP:
    """Dense layers with ReLU between them; softmax or linear output."""

    def __init__(self, sizes, task="softmax", seed=0, l2=1e-4, l1_loss=False):
        rng = np.random.default_rng(seed)
        self.W = [rng.normal(0, np.sqrt(2.0 / a), (a, b)).astype(np.float32) for a, b in zip(sizes[:-1], sizes[1:])]
        self.b = [np.zeros(b, dtype=np.float32) for b in sizes[1:]]
        self.task, self.l2, self.l1_loss = task, l2, l1_loss

    @property
    def params(self):
        return int(sum(w.size for w in self.W) + sum(b.size for b in self.b))

    def forward(self, X, train=False, drop=0.0, rng=None):
        hs = [X]
        h = X
        for i, (W, b) in enumerate(zip(self.W, self.b)):
            h = h @ W + b
            if i < len(self.W) - 1:
                h = np.maximum(h, 0)
                if train and drop > 0:
                    m = (rng.random(h.shape) > drop).astype(np.float32) / (1 - drop)
                    h = h * m
            hs.append(h)
        if self.task == "softmax":
            z = h - h.max(1, keepdims=True)
            e = np.exp(z)
            hs[-1] = e / e.sum(1, keepdims=True)
        return hs

    def predict(self, X):
        return self.forward(X)[-1]

    def fit(self, X, y, Xv=None, yv=None, epochs=200, lr=3e-3, batch=64, drop=0.0, patience=20, seed=0, verbose=False):
        rng = np.random.default_rng(seed)
        m = [np.zeros_like(w) for w in self.W] + [np.zeros_like(b) for b in self.b]
        v = [np.zeros_like(w) for w in self.W] + [np.zeros_like(b) for b in self.b]
        t = 0
        best, best_state, bad = np.inf, None, 0
        n = len(X)
        for ep in range(epochs):
            idx = rng.permutation(n)
            for s in range(0, n, batch):
                bi = idx[s:s + batch]
                hs = self.forward(X[bi], train=True, drop=drop, rng=rng)
                out = hs[-1]
                if self.task == "softmax":
                    g = out.copy()
                    g[np.arange(len(bi)), y[bi]] -= 1
                else:
                    g = (out - y[bi].reshape(out.shape))
                    if self.l1_loss:
                        g = np.sign(g)
                g /= len(bi)
                grads_W, grads_b = [None] * len(self.W), [None] * len(self.W)
                for i in reversed(range(len(self.W))):
                    grads_W[i] = hs[i].T @ g + self.l2 * self.W[i]
                    grads_b[i] = g.sum(0)
                    if i > 0:
                        g = (g @ self.W[i].T) * (hs[i] > 0)
                t += 1
                for k, (p, gr) in enumerate(zip(self.W + self.b, grads_W + grads_b)):
                    m[k] = 0.9 * m[k] + 0.1 * gr
                    v[k] = 0.999 * v[k] + 0.001 * gr * gr
                    mh, vh = m[k] / (1 - 0.9 ** t), v[k] / (1 - 0.999 ** t)
                    p -= lr * mh / (np.sqrt(vh) + 1e-8)
            if Xv is not None:
                loss = self.loss(Xv, yv)
                if loss < best - 1e-5:
                    best, bad = loss, 0
                    best_state = ([w.copy() for w in self.W], [b.copy() for b in self.b])
                else:
                    bad += 1
                    if bad >= patience:
                        break
                if verbose and ep % 10 == 0:
                    print(ep, round(float(loss), 4))
        if best_state:
            self.W, self.b = best_state
        return self

    def loss(self, X, y):
        out = self.predict(X)
        if self.task == "softmax":
            return float(-np.log(out[np.arange(len(y)), y] + 1e-9).mean())
        return float(np.mean(np.abs(out.ravel() - y)))


def pack(arr: np.ndarray, quant=False) -> dict:
    """Weights as base64; int8 with one scale per column when quant is set."""
    a = np.asarray(arr, dtype=np.float32)
    if not quant:
        return {"shape": list(a.shape), "f32": base64.b64encode(a.tobytes()).decode()}
    scale = np.maximum(np.abs(a).max(axis=0), 1e-8) / 127.0
    q = np.clip(np.round(a / scale), -127, 127).astype(np.int8)
    return {"shape": list(a.shape), "i8": base64.b64encode(q.tobytes()).decode(), "scale": base64.b64encode(scale.astype(np.float32).tobytes()).decode()}


def export_mlp(net: MLP, quant=False) -> dict:
    return {"layers": [{"W": pack(W, quant), "b": pack(b)} for W, b in zip(net.W, net.b)], "task": net.task, "params": net.params}


def save(path, obj):
    with open(path, "w") as f:
        json.dump(obj, f, separators=(",", ":"))
