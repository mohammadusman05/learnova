# Learnova

**An AI learning system that turns lecture files (PDF, Word, PowerPoint and Excel) into a personal, measurable learning path.**

Live portal: **https://mohammadusman05.github.io/learnova/**

Capstone project, AI/ML in Practice — Executive Post Graduate Diploma in AI & Data Science, IIT Bombay.
Team T21: Aditya, Ekta, Prashant, Pushkraj, Usman.

---

## What Learnova does

- **Reads a teacher's lectures** (PDF, Word, PowerPoint, Excel, text, images) and lists the concepts in them, using a fixed concept-size rule.
- **Builds a prerequisite graph** of which concept to learn before which, with a reason and lecture evidence for every link, a second AI check, and teacher corrections that are never overwritten.
- **Tracks mastery per concept** with Bayesian Knowledge Tracing (BKT); a concept counts as mastered at 95%.
- **Explains from the lecture itself**, with page citations, using hybrid search (keyword BM25 + meaning search with embeddings, merged by Reciprocal Rank Fusion). A lecture check hides any sentence the pages do not support.
- **Remembers each learner's mistakes** and aims later questions and "For you" notes at them.
- **Schedules revision** after 1, 3, 7, 14 and 30 days.
- **Measures learning** with the teacher's own pre-test and post-test (normalised learning gain).
- **Shows cost and speed** of every AI call, with a monthly budget.

### Three study modes

| Mode | What the learner gets |
|---|---|
| Adaptive (default) | Everything above: next topic from weak spots, personal notes, revision, memory of mistakes |
| Static | The same topics, explanations and quizzes, in the same order for everyone, with no personalisation |
| Plain AI chat | A chatbot with the lecture files attached and the same AI model (the "just use ChatGPT" baseline) |

---

## Run it on your computer

You need **Node.js 22.13 or newer** and an **Anthropic API key**.

```
git clone https://github.com/mohammadusman05/learnova.git
cd learnova
git checkout source
npm install
npm run dev          # opens at http://localhost:5173/learnova/
```

Other commands:

```
npm run build        # production build in dist/
npm run preview      # serve the build locally
npm run deploy       # build and publish to GitHub Pages (master branch)
```

**Branches:** source code is on `source`; the built site is on `master`.

### Optional: Docker

The app has no server logic, so Docker is not needed. The Dockerfile is a second, portable way to serve the same build:

```
docker build -t learnova .
docker run --rm -p 8080:80 learnova
# open http://localhost:8080/learnova/
```

---

## Your API key and your data

- Paste your Anthropic API key when the portal opens. It is kept **only in the open tab's memory**: never saved, forgotten on refresh or close, and after 30 minutes idle.
- Lectures, concepts, mastery, answers and logs stay **in your own browser**. Only what a request needs is sent to Anthropic: the relevant lecture passages, or in Plain AI chat the attached lecture files.
- No accounts and no names: each learner gets an anonymous code (for example `L-7F3K`) used in every download.
- The **Your data** page lets you download or delete everything.
- Text inside uploaded files is treated as lecture material, never as instructions to the AI.

AI model: Claude Haiku 4.5.

---

## Evaluation tools (`tools/`)

These scripts reuse the portal's own code, so they test exactly what learners use. Three of them call the AI and need an API key: `tutor-eval.mjs`, `extraction-prompt-test.mjs` and `load-test.mjs`; the last two also have a free `--dry-run` mode with pretend replies.

| File | What it does |
|---|---|
| `search-test.mjs` | Search test: is the right lecture page in the top 5 passages, for each search method |
| `tutor-eval.mjs` | Tutor test: answer-key accuracy, rubric judge, groundedness, human agreement; `--general` runs the general-knowledge tutor |
| `link-accuracy.mjs` | Prerequisite-link precision and recall against an answer key |
| `graph-compare.mjs` | Compares the graphs from separate uploads of the same files (repeatability) |
| `label-agreement.mjs` | Agreement between two labellers (Cohen's κ) |
| `concept-accuracy.mjs` | Concept list against a gold list |
| `extraction-prompt-test.mjs` | Mid-sem vs final concept-extraction method on the same files |
| `load-test.mjs` | 20 real AI calls, some at the same moment, through the portal's code |
| `mastery-check/` (Python) | BKT on public real-student data, simulated learners and a realism check — see its own README |
| `*-template.csv`, `gold-concepts-prompt.txt` | Templates for labels and questions, and the prompt used for the gold list |

To run a tool that calls the AI, set the key in **PowerShell** without showing it on screen:

```
$s = Read-Host "Paste your API key" -AsSecureString
$env:ANTHROPIC_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
node tools/search-test.mjs <labels.csv> <folder-with-the-PDFs>
```

Never put the key directly inside a command, and never save it in a file.

---

## Folder map

```
src/            the portal (React 18 + Vite 6)
tools/          evaluation scripts and templates
docker/         web-server settings for the Docker option
Dockerfile      second way to serve the built app
index.html      app shell
vite.config.js  build settings
```

The final report (Appendix D, Code Guide) describes every source file and the TA feedback point it serves.

---

## Report

Full design, evaluation and results: **Learnova Final Report — Team T21** (submitted with this code).
