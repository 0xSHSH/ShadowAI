# ShadowAI V3 — Security workspace

A privacy-first final-year engineering prototype for multi-channel digital fraud screening.

## Features
- SMS and experimental email classifiers, with independent rule evidence.
- URL lexical screening without visiting submitted links.
- Static file screening with SHA-256, headers and entropy.
- PCM WAV metadata and recording quality analysis, plus optional transcript screening.
- Local scan history and private workspace support.

## Validation
The packaged V3 source passes 28 automated tests and its build validation. SMS internal held-out accuracy: 93.86% across 3,599 examples. Email evaluation uses only 10 held-out examples. These results are not independent real-world benchmarks.

## Running the packaged source
Use Node.js 24.x, extract the project archive, and run `npm start`, `npm test`, and `npm run build` from the folder containing package.json. Local server: http://127.0.0.1:8765.

## Deployment
The V3 package supports a Vercel static frontend and serverless workspace API backed by Neon Postgres. Configure DATABASE_URL and RATE_SECRET as hosting environment variables; never commit credentials. The full source upload and Vercel deployment are pending.

## Limitations and attribution
This is an academic prototype, not an antivirus or deepfake detector. Inherited project components and datasets require appropriate attribution and licensing review. Raw training datasets are not redistributed.
