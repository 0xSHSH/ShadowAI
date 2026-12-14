# ShadowAI 3.0 — Security workspace

A privacy-first final-year engineering project for screening potentially suspicious digital content. This is a redesigned working prototype, not a commercial antivirus, fraud guarantee or deepfake detector.

## Run on Windows / macOS / Linux

Install Node.js 24.x, clone this repository, and open a terminal in the folder containing package.json.

```bash
npm start
```
Open **http://127.0.0.1:8765** in Chrome or Edge. Local scanning and the SQLite workspace work without external credentials, an internet connection, or npm install. The SQLite database is created inside .shadowai/ (ignored by Git). Use a private workspace if you want access-key recovery; the guest history uses browser local storage. Do not share recovery keys. This server listens on loopback only.

```bash
npm test
npm run build
```

## Recommended demonstration
1. Overview: animated radar and actual scan counts (start at zero).
2. Open Scan center, load an SMS sample and Analyze now. Show the independent classifier score and rule indicators; export JSON.
3. Try email and URL. Explain that URL screening is lexical only, with no request to the address.
4. Try a harmless sample file and a sample generated tone in WAV. Show SHA-256 and recording metadata/waveform.
5. Activity: filter or export CSV. Settings: motion, storage, clearing history.
6. Model lab: metrics and confusion matrix for the actual retrained models.
7. Private workspace: create an access key, save a summary, sign out, restore and verify persistence. Cloud-hosted Sites uses the host's account identity instead of recovery keys.

## Architecture
- Responsive static HTML/CSS and JavaScript; no external UI dependencies. Animated Canvas visuals, local bundled fonts, light-weight workflow. The site is dark by design and supports reduced motion.
- Browser-side screening in public/engine.js. Input data is never transmitted by the scanner. Only the channel, identifier, time, rule score, model score and finding count are saved. A downloaded detailed report is explicit user action.
- Feature hashing (8,192 binary unigram/bigram buckets) and logistic regression, trained weights in public/models.json. Inference is client-side. Rule evidence is independent of model output; neither output is a calibrated fraud probability.
- Local Node server / api/workspace.js / SQLite. Workspace access-key hashes, expiring hashed sessions, scoped records, origin checks, input bounds and rate limits.
- Sites adapter in sites/worker.js with native authenticated identity and D1 storage. The site build embeds assets in a Cloudflare Worker via sites/build.mjs. sites/schema.sql is the corresponding migration. Use Sites hosting to register a new site and configure logical D1 binding DB before packaging.
- Optional Vercel deployment: install npm dependencies (`npm install`), use public as output directory and api/workspace.js as serverless API. Create a dedicated Neon Postgres database, apply lib/schema.sql, set DATABASE_URL and a high-entropy RATE_SECRET environment variable via hosting settings (never commit secrets). Run build and deploy. The Vercel integration requires separately authorized project access and has not been end-to-end verified in the connected account.

## Scope and validation

| Channel | Implemented | Not claimed |
|---|---|---|
| SMS | trained model + rules | real-world detection guarantee |
| Email | exploratory separate model + rules | sender authentication, broad validation |
| URL | syntax and lexical indicators | network reputation, redirects, page content |
| File | SHA-256, header, extension, sample entropy | antivirus, live malware classification |
| Voice | uncompressed PCM WAV analysis and optional pasted transcript | speaker identity, audio authenticity/deepfake classification |

Actual SMS internal held-out test: 3,599 examples, 93.8594% accuracy, 94.2313% F1. There are 14,393 usable normalized unique templates from 16,662 supplied rows, split into 10,794 train and 3,599 test. Exact normalized/template duplicates grouped before split; data provenance, licensing, near-duplicate leakage and real-world generalization require independent review. Email model: only 40 supplied examples; 30 training, 10 test, 10/10 correct on the internal holdout. Too small for a reliable estimate. The feature-hashed models do not use the missing original transformer weights. Voice transcript model is an unvalidated transfer from SMS. The original audio and malware models are unavailable, and their behavior has not been reproduced.

To retrain (optional), install Python dependencies numpy, scipy, scikit-learn, and give the trainer the inherited packages folder with sms_analyzer/merged_sms_dataset.csv and email_analyzer/new_data.json:
```bash
python scripts/train.py --source /path/to/packages
```
Raw source datasets are not redistributed. See NOTICE.md for attribution and unresolved licensing questions; do not treat public availability as permission to reuse every component. Inherited source components were the starting point, and this version independently redesigns the application, replaces unavailable model weights, and adds a tested workspace. Do not present inherited work or data as newly collected or authored by the team.

Original Stage-I report describes the earlier proposal/build. Update the technical implementation section and evaluation results to reflect this V3 before final submission. Confirm the actual scope in the viva.
