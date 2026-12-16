"""Customer chat intent model. Learns what a customer is asking; the app then
answers from Eos's live data (it never writes prices or dates itself).

Test set: a fifth of the written examples of every intent, with all their
variations, are held back, plus CLINC150's own test questions, so the score is
for wordings the model never saw.

    python3 ml/train_chat.py     # writes public/ml/chat-intents.json
"""
import datetime as dt
import json
import os
import random

import numpy as np

from chat_intents import CLINC_MAP, INTENTS, LEXICON
from common import HASH_DIM, MLP, concepts, export_mlp, save
from common import vectorise as _vec

LEX = concepts(LEXICON)


def vectorise(texts):
    return _vec(texts, LEX)

HERE = os.path.dirname(__file__)
CLINC = os.path.join(HERE, "data", "clinc150_subset.json")
PRE = ["", "", "", "hi ", "hello ", "sir ", "bhai ", "ji ", "ok ", "excuse me "]
POST = ["", "", "", "?", " please", " pls", " thanks", " ji", " asap", " ??"]
GARMENTS = ["shirt", "jacket", "trouser", "suit", "blazer", "pant", "order"]


def typo(s, rng):
    if len(s) < 6 or rng.random() > 0.35:
        return s
    i = rng.randrange(1, len(s) - 2)
    k = rng.random()
    if k < 0.4:
        return s[:i] + s[i + 1:]
    if k < 0.8:
        return s[:i] + s[i + 1] + s[i] + s[i + 2:]
    return s[:i] + s[i] + s[i:]


def vary(base, rng, n):
    out = {base}
    for _ in range(n * 3):
        s = base
        for g in GARMENTS:
            if g in s.split() and rng.random() < 0.4:
                s = s.replace(g, rng.choice(GARMENTS))
                break
        if rng.random() < 0.15:
            s += f" order EUD-26{rng.randrange(10, 13)}-{rng.randrange(1, 9999):04d}"
        s = rng.choice(PRE) + s + rng.choice(POST)
        s = typo(s, rng)
        if rng.random() < 0.3:
            s = s.capitalize()
        out.add(s)
        if len(out) >= n:
            break
    return list(out)


def main():
    rng = random.Random(7)
    labels = sorted(list(INTENTS) + ["out_of_scope"])
    # Whole phrases (with all their variations) go to one split only, so
    # validation and test are wordings the model never trained on.
    train, val, test, held, held_val = [], [], [], [], []
    for intent, block in INTENTS.items():
        lines = [l.strip() for l in block.strip().splitlines() if l.strip()]
        rng.shuffle(lines)
        k = max(1, len(lines) // 5)
        kv = max(1, len(lines) // 7)
        for i, l in enumerate(lines):
            dest = test if i < k else val if i < k + kv else train
            dest.extend((v, intent) for v in vary(l, rng, 12))
            if i < k:
                held.append((l, intent))
            elif i < k + kv:
                held_val.append((l, intent))
    clinc = json.load(open(CLINC))
    for split, dest in (("train", train), ("test", test)):
        for text, lab in clinc[split]:
            dest.append((text, CLINC_MAP.get(lab, "out_of_scope")))
    # Balance: off-topic examples are plentiful; keep enough to learn the edge.
    oos_train = [t for t in train if t[1] == "out_of_scope"]
    keep = set(map(id, rng.sample(oos_train, min(len(oos_train), 1200))))
    train = [t for t in train if t[1] != "out_of_scope" or id(t) in keep]
    rng.shuffle(train)
    oos_val = [t for t in train if t[1] == "out_of_scope"][:300]
    val += oos_val
    ids = set(map(id, oos_val))
    train = [t for t in train if id(t) not in ids]
    idx = {l: i for i, l in enumerate(labels)}
    Xtr, ytr = vectorise([t for t, _ in train]), np.array([idx[l] for _, l in train])
    Xva, yva = vectorise([t for t, _ in val]), np.array([idx[l] for _, l in val])
    Xte, yte = vectorise([t for t, _ in test]), np.array([idx[l] for _, l in test])

    def acc(net, X, y):
        return float((net.predict(X).argmax(1) == y).mean())

    results, nets = {}, {}
    for name, sizes, drop in [("linear", [HASH_DIM, len(labels)], 0.0), ("net 32", [HASH_DIM, 32, len(labels)], 0.2), ("net 64", [HASH_DIM, 64, len(labels)], 0.2), ("net 128", [HASH_DIM, 128, len(labels)], 0.3)]:
        net = MLP(sizes, task="softmax", seed=1, l2=1e-5).fit(Xtr, ytr, Xva, yva, epochs=60, lr=2e-3, batch=64, drop=drop, patience=6, seed=1)
        results[name] = round(acc(net, Xva, yva), 4)
        nets[name] = net
        print(name, "params", net.params, "validation accuracy", results[name])
    pick = max(nets, key=lambda k: results[k])
    net = nets[pick]
    # A customer on an order page is nearly always asking about Eudaemon, so the
    # off-topic class is down-weighted by a factor chosen on validation.
    oi = idx["out_of_scope"]

    def adjust(P, f):
        Q = P.copy()
        Q[:, oi] *= f
        return Q / Q.sum(1, keepdims=True)

    Pv0 = net.predict(Xva)
    oos_factor = max([1.0, 0.5, 0.3, 0.2, 0.1, 0.05], key=lambda f: float((adjust(Pv0, f).argmax(1) == yva).mean()))
    P = adjust(net.predict(Xte), oos_factor)
    pred = P.argmax(1)
    ours = yte != idx["out_of_scope"]
    per = {l: round(float((pred[yte == i] == i).mean()), 3) for l, i in idx.items() if (yte == i).any()}
    # Confidence below this goes to a person (chosen on validation: 92% of answered questions right on new wordings).
    Pv = adjust(Pv0, oos_factor)
    conf_v, ok_v = Pv.max(1), Pv.argmax(1) == yva
    thr = 0.5
    for t in np.linspace(0.3, 0.9, 25):
        m = conf_v >= t
        if m.any() and ok_v[m].mean() >= 0.92:
            thr = float(t)
            break
    # Final model: the chosen size, trained again on training + validation phrases.
    sizes = [w.shape[0] for w in net.W] + [net.W[-1].shape[1]]
    final = MLP(sizes, task="softmax", seed=1, l2=1e-5)
    Xall, yall = np.vstack([Xtr, Xva]), np.concatenate([ytr, yva])
    final.fit(Xall, yall, Xte[:0] if False else None, None, epochs=12, lr=2e-3, batch=64, drop=0.2, seed=1)
    P = adjust(final.predict(Xte), oos_factor)
    pred = P.argmax(1)
    net = final
    answered = P.max(1) >= thr
    per = {l: round(float((pred[yte == i] == i).mean()), 3) for l, i in idx.items() if (yte == i).any()}
    test_res = {
        "accuracy": round(float((pred == yte).mean()), 4),
        "accuracy_on_eudaemon_questions": round(float((pred[ours] == yte[ours]).mean()), 4),
        "off_topic_caught": round(float((pred[~ours] == idx["out_of_scope"]).mean()), 4),
        "answered_share": round(float(answered.mean()), 4),
        "accuracy_when_answered": round(float((pred[answered] == yte[answered]).mean()), 4),
        "examples": int(len(yte)),
        "unseen_wordings": round(float((adjust(net.predict(vectorise([t for t, _ in held])), oos_factor).argmax(1) == np.array([idx[l] for _, l in held])).mean()), 4),
        "unseen_wordings_n": len(held),
    }
    print("chosen", pick, "off-topic factor", oos_factor, "threshold", round(thr, 3), json.dumps(test_res))
    worst = sorted(per.items(), key=lambda kv: kv[1])[:5]
    print("weakest intents:", worst)
    # Sentences with the scores Python gives, so the app's tests can check it reads the model the same way.
    probe = ["where is my order EUD-2612-0007", "mera shirt kab ready hoga?", "the waist is too tight", "what is the weather in paris", "how much do I still owe", "Talk to a person please"]
    PP = adjust(net.predict(vectorise(probe)), oos_factor)
    save(os.path.join(HERE, "..", "src", "ops", "ml", "chat-parity.json"), [{"text": t, "label": labels[int(p.argmax())], "p": round(float(p.max()), 4)} for t, p in zip(probe, PP)])
    save(os.path.join(HERE, "..", "public", "ml", "chat-intents.json"), {
        "name": "Customer chat intents", "labels": labels, "hashDim": HASH_DIM, "lexicon": LEX, "threshold": round(thr, 3), "oosFactor": oos_factor,
        "model": export_mlp(net, quant=True), "chosen": pick, "params": net.params,
        "validation": results, "test": test_res, "perIntent": per,
        "trainedOn": "Eudaemon customer questions written for Eos (English and Hinglish, with variations) and CLINC150 (CC BY 3.0) for greetings, thanks and off-topic questions",
        "rows": {"train": len(train), "validation": len(val), "test": len(test)},
        "trainedAt": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
    })


if __name__ == "__main__":
    main()
