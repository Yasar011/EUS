# Eos models

Three small models, each the size that tested best (not a fixed size). The
Python here trains the two that learn from public or written data; the app
trains the third itself from live scans.

| Model | Learns from | Size | How good (on data it never saw) | Where it shows |
|---|---|---|---|---|
| **Step time** (`src/ops/ml/steps.ts`) | Eos's own scans: who did which step, garment, rework, alterations | about 40 numbers | Demo data: 12% closer to real minutes than standard minutes (5-fold, grouped by order) | Models screen, late risk on the plan board and orders, worker pace |
| **Line bad-day risk** (`train_line.py`) | Public factory data, below | 210 numbers (5 averaged logistic models) | Ranks a bad day above a normal one 81% of the time (AUC 0.81); Brier 0.127 against 0.158 for always guessing the average | Models screen, per line for tomorrow |
| **Customer chat** (`train_chat.py`) | Questions written for Eudaemon (English and Hinglish, 23 kinds) plus CLINC150 | about 264,000 numbers, stored as 8-bit (356 KB) | Answers 92% of questions itself, 97% of those right; 97% of off-topic questions caught; 73% right on completely new wordings | Customer chat page, merchandiser's reply drafts, Models screen |

What did **not** work, kept here so nobody repeats it: predicting a line's
exact efficiency for tomorrow did not beat simply using the planned target on
future days (mean error 0.090 against 0.089), so the line model predicts the
*risk of a bad day* instead, which it does well.

## Data and licences

- `data/garments_worker_productivity.csv`: *Productivity Prediction of Garment Employees*, Imran, Rahim, Ahmed (2021), UCI Machine Learning Repository, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). 1,197 team-days from a Bangladesh garment factory, January to March 2015. Copied from a public GitHub mirror; two independent mirrors were byte-identical apart from line endings.
- `data/clinc150_subset.json`: *CLINC150*, Larson et al. (2019), [github.com/clinc/oos-eval](https://github.com/clinc/oos-eval), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Used for greetings, thanks and off-topic questions.
- `chat_intents.py`: the Eudaemon questions, written for Eos.
- Demo only: `src/ops/seed.ts` adds 240 archived scans from 48 earlier orders, made with each demo worker's pace, so the step-time model has history in the demo. A real Eos keeps every delivered order's scans, so the history builds up by itself.

## Train again

Needs Python 3 and numpy only. Runs on a laptop CPU in under a minute.

```bash
pip install numpy
```

```bash
python3 ml/train_line.py
```

```bash
python3 ml/train_chat.py
```

Both write to `public/ml/` (the app loads them from there) and print their
scores. `train_chat.py` also writes `src/ops/ml/chat-parity.json`, which the
unit tests use to check the app reads the model exactly as Python does.

The step-time model trains inside the app: **Models → Train now on this
computer**. It runs on the CPU of the computer that presses the button and the
result is saved for every device.

## Rules the models keep

- The chat model only decides *what* is asked. Every fact in a reply (stage,
  dates, fitting, balance, prices, fabrics, hours) comes from Eos's data.
  Rushing, changes, cancelling, complaints and anything it is unsure of go to
  the merchandiser, who sees the whole chat and replies from Orders.
- A customer's chat opens only with its long random link; the database rules
  let them read that chat and add messages, nothing else.
- A model that is missing or incomplete is ignored, never trusted.
