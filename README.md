# Learnova

**An AI learning system that turns a teacher's lecture files (PDF, Word, PowerPoint and Excel) into a personal, measurable learning path.**

Capstone project, AI/ML in Practice · ePGD in AI & DS, IIT Bombay  
Team T21: Aditya, Ekta, Prashant, Pushkraj, Usman

- **Live portal:** https://mohammadusman05.github.io/learnova/ (nothing to install; needs an Anthropic API key)
- **Source code:** https://github.com/mohammadusman05/learnova (branch `source`)
- **Report, slides, demo and test files:** in the submission package shared with the faculty

**Fastest way to try it:** open the live portal and follow [section 8](#8-use-the-app) (about 5 minutes).

### What this README covers

| The README needs to show | Where |
|---|---|
| Repository structure and key files | [3. Repository structure](#3-repository-structure), [4. Key files](#4-key-files) |
| Dependencies and environment setup | [5. Dependencies](#5-dependencies), [6. Environment setup](#6-environment-setup) |
| Instructions and commands to run | [7. Run the app](#7-run-the-app) |
| Instructions to use and test the application | [8. Use the app](#8-use-the-app), [9. Test the app](#9-test-the-app) |

Also: [2. What Learnova does](#2-what-learnova-does) · [10. Your API key and your data](#10-your-api-key-and-your-data) · [11. Report and team](#11-report-and-team)

---

## 2. What Learnova does

Learners today have plenty of content but little guidance. Learnova answers three questions for every learner: **What do I know? What should I study next? Did it work?**

- **Reads a teacher's lectures** (PDF, Word, PowerPoint, Excel, plain text and images) and lists the concepts in them, using a fixed rule for how big a concept is.
- **Builds a prerequisite graph** of which concept to learn before which, with a reason and lecture evidence for every link and a second AI check. Corrections made by people are never overwritten.
- **Tracks mastery per concept** with Bayesian Knowledge Tracing (BKT). A concept counts as mastered at 95%.
- **Explains from the lecture itself**, with page citations, using hybrid search (keyword search with BM25 plus meaning search with embeddings, merged by Reciprocal Rank Fusion). A lecture check hides any sentence the pages do not support.
- **Remembers each learner's mistakes** and aims later questions and "For you" notes at them.
- **Schedules revision** after 1, 3, 7, 14 and 30 days.
- **Measures learning** with the teacher's own pre-test and post-test (normalised learning gain).
- **Shows the cost and speed** of every AI call, with a monthly budget.
- **Keeps everything in the learner's browser**: no accounts, no server, no database.

### Three study modes

Each learner picks a mode per subject, so the same lectures can be studied three ways and compared.

| Mode | What the learner gets |
|---|---|
| Plain AI chat | A chatbot with the lecture files attached and the same AI model: the "just use ChatGPT" baseline |
| Static | The same topics, explanations and quizzes, in the same order for everyone, with no personalisation |
| Adaptive (default) | Every feature in the list above: next topic from weak spots, personal notes, revision reminders, memory of mistakes |

- **AI model:** Claude Haiku 4.5
- **Meaning search:** all-MiniLM-L6-v2, run in the browser

---

## 3. Repository structure

Learnova has **no server and no database**. It is a React web app that runs entirely in the learner's browser; the browser calls Claude directly with the learner's own API key, and everything the learner does is saved in the browser. So the repository has three parts: the app (`src/`), the evaluation tools (`tools/`), and the files that build and serve the app.

```
learnova/
├── README.md               this guide
├── package.json            app name, npm commands and the libraries the app needs
├── package-lock.json       the exact version of every library (keeps installs identical)
├── index.html              the page the app starts from
├── vite.config.js          build settings (the app is served under /learnova/)
├── Dockerfile              optional second way to run the app: build it, serve it with nginx
├── .gitignore              files Git must never upload (libraries, build output, logs)
├── .dockerignore           files Docker must never copy (PDFs, keys, logs, data)
├── docker/
│   └── nginx.conf          web-server settings for the Docker option
├── docs/
│   └── images/             screenshots used in this README
├── src/                    the portal: 20 screens (.jsx), 18 logic files (.js), styles
│   ├── main.jsx            starts the app
│   ├── App.jsx             menu, subjects and screens
│   └── …                   every file is described in section 4
└── tools/                  evaluation tools, run on a laptop (not part of the website)
    ├── *.mjs               8 Node.js test scripts (see section 4)
    ├── *-template.csv      blank sheets to fill in before running a tool
    ├── gold-concepts-prompt.txt   prompt given to ChatGPT, Gemini and Claude (gold list)
    └── mastery-check/      Python checks of the mastery model, with its own README
```

Size: about 7,400 lines in `src/`, 1,500 lines of Node.js tools and 500 lines of Python.

### How the parts fit together

```
Lecture file (PDF, Word, PowerPoint or Excel)
   │   pdfText.js, officeText.js       read the text in the browser, page by page
   ▼
Ingest Content   UploadScreen.jsx + conceptExtraction.js
   │   Claude lists the concepts in each part of the file, then merges the lists
   ▼
Prerequisite links   prereqLinks.js
   │   Claude proposes "A must come before B" with a reason; a second Claude call checks each link
   ▼
Knowledge Graph   GraphScreen.jsx + graphView.js
   ▼
Study   LearnScreen.jsx
   ├── retrieval.js       finds the right lecture passages and cites the pages
   ├── claudeApi.js       every Claude call: retries, monthly budget, cost and speed logs
   ├── faithfulness.js    checks each sentence, and each quiz answer key, against the lecture
   └── personalise.js     "For you" notes and questions aimed at the learner's own mistakes
   ▼
Every answer → utils.js (mastery) → learnerMemory.js (mistakes) → revision.js (reviews)
   ▼
Saved in the browser's localStorage (privacy.js). Nothing is stored on a server.
```

### Branches

| Branch | What it holds |
|---|---|
| `source` (default) | All the code and this README. Work here. |
| `master` | Only the built website for GitHub Pages. `npm run deploy` writes it; never edit it by hand. |

### Not in the repository

| Item | Why it is not here | Where it comes from |
|---|---|---|
| `node_modules/` | Downloaded libraries | `npm install` (section 7) |
| `dist/` | The built app | `npm run build` (section 7) |
| `tools/mastery-check/data/as.csv` | 80 MB public dataset | Download it (section 9) |
| Lecture PDFs | Course material | The submission package, `test-files\` folder |
| Result files behind the report's numbers | Contain pilot learners' answers and chats, so they stay private | The submission package, `evaluation\` folder |
| API keys | Never stored anywhere | Pasted by the user while the app is open |

---

## 4. Key files

### The 27 feedback points

The project was reviewed against 27 feedback points. Each one is listed here with where it is answered; the **Feedback point** column in the tables below uses the same numbers.

| No. | Point | Answered in |
|---|---|---|
| 1 | Milestones and owners | Report (no code) |
| 2 | Existing datasets | `tools/mastery-check/` (ASSISTments); report |
| 3 | Shared document as the test set | `test-files\` in the submission package |
| 4 | Dataset sizes | Report; `evaluation\` in the submission package |
| 5 | Annotation consistency | `label-agreement.mjs`; `--agreement` in `link-accuracy.mjs` and `tutor-eval.mjs` |
| 6 | Concept granularity | `conceptExtraction.js`, `pdfText.js`, `officeText.js`, `UploadScreen.jsx`; `extraction-prompt-test.mjs` |
| 7 | Gold concept lists | `concept-accuracy.mjs`, `gold-concepts-prompt.txt` |
| 8 | Mastery algorithm | `utils.js`, `EvalScreen.jsx` |
| 9 | Mastery reliability | `mastery-check/` tests A and B; answer log CSV |
| 10 | Synthetic learners | `mastery-check/realism_check.py` |
| 11 | Retrieval (RAG) | `retrieval.js`; `search-test.mjs` |
| 12 | Prerequisite mapping | `prereqLinks.js`, `GraphScreen.jsx`, `graphView.js`; `graph-compare.mjs` |
| 13 | Prerequisite accuracy | `link-accuracy.mjs` |
| 14 | Learner history | `learnerMemory.js`, `MemoryBox.jsx` |
| 15 | Memory update | `learnerMemory.js` |
| 16 | Personalisation | `personalise.js` |
| 17 | Targeted revision | `revision.js` |
| 18 | Data security | `privacy.js`, `DataScreen.jsx`, `KeyGate.jsx`; marking guardrail in `EvalScreen.jsx` |
| 19 | Tutor faithfulness | `faithfulness.js`, `FaithBadge.jsx`; `tutor-eval.mjs` |
| 20 | API cost plan | `claudeApi.js`, `UsageScreen.jsx`, `AiStatus.jsx`, `savedExplanations.js`, `subjectShare.js` |
| 21 | Non-adaptive baseline | `studyMode.js`, `Dashboard.jsx` |
| 22 | Plain LLM comparison | `plainChat.js`, `PlainChatScreen.jsx` |
| 23 | Measurable learning | `testSet.js`, `UploadedTest.jsx`, `learnova-test-template.xlsx` |
| 24 | Mastery vs real learning | `testSet.js`: learning is measured only by the pre/post test |
| 25 | Learner pilot | `testSet.js` and the CSV downloads in `LibraryScreen.jsx` |
| 26 | More than an LLM layer | The whole `src/` (see "How the parts fit together") |
| 27 | Differentiation | Report (hands-on comparison, no code) |

### Where to start reading (6 files)

1. `src/App.jsx`: the whole app on one page: menu, screens, and how a subject is stored
2. `src/claudeApi.js`: every AI call goes through here
3. `src/UploadScreen.jsx`: what happens when a lecture is uploaded
4. `src/LearnScreen.jsx`: the study page (the largest file)
5. `src/utils.js`: the mastery model (Bayesian Knowledge Tracing; 95% = Mastered)
6. `src/retrieval.js`: hybrid search over the lectures (RAG)

The **Feedback point** column gives the number of the feedback point each file answers (see the list of 27 points at the top of this section).

### The app (`src/`)

| Area | File | What it does | Feedback point |
|---|---|---|---|
| Start | `main.jsx`, `App.jsx`, `App.css` | Starts the app; menu, subjects, screens, key gate and consent; all styles | – |
| Key, privacy, cost | `KeyGate.jsx` | API key entry (never saved); checks the key; shows "AI paused" with the reason | 18, 20 |
| | `DataScreen.jsx`, `privacy.js` | Consent screen and "Your data" page; anonymous learner code; download and delete; 30-minute auto-lock; guard against instructions hidden in lecture text | 18 |
| | `claudeApi.js`, `AiStatus.jsx` | Every Claude call: retries, carrying on cut-off answers, monthly budget, usage and call logs; "AI paused" notices | 20 |
| | `UsageScreen.jsx` | Usage & cost page, with Speed & reliability | 20 |
| Subjects | `SubjectsHome.jsx`, `NewSubjectModal.jsx`, `Ring.jsx` | All subjects, new subject, import a shared subject; mastery ring | 20 |
| | `subjectShare.js`, `savedExplanations.js` | Share a subject as one file; save explanations so each is made only once | 20 |
| | `LibraryScreen.jsx` | Documents, subject export and import; CSV downloads of answers, test results, lecture checks and chats | 9, 20 |
| Reading lectures | `UploadScreen.jsx` | Ingest Content: reads files, extracts and merges concepts, builds and checks links | 6, 12 |
| | `pdfText.js` | Reads PDF text page by page with pdf.js | 6 |
| | `officeText.js` | Reads Word, PowerPoint and Excel files in the browser | 6 |
| | `conceptExtraction.js` | Concept size rule, extraction and merge prompts, page markers, footer removal | 6, 7 |
| Knowledge graph | `prereqLinks.js` | Makes, checks and fixes prerequisite links; Links CSV | 12, 13 |
| | `graphView.js`, `GraphScreen.jsx` | Knowledge Graph card view, "Ready to learn" order, editing links | 12 |
| Studying | `Dashboard.jsx`, `studyMode.js` | Overview; the Adaptive, Static and Plain AI chat modes and the log of mode changes | 21, 22 |
| | `LearnScreen.jsx` | Study page: explanations with page citations, chat, study and revision quizzes | 11, 16, 19 |
| | `retrieval.js` | Hybrid search: passages, keyword search (BM25), meaning search (embeddings), upload anchors, rank fusion | 11 |
| | `learnerMemory.js`, `MemoryBox.jsx` | Learner memory: questions, mistakes, fixing, grouping; the "What Learnova remembers" box | 14, 15 |
| | `personalise.js` | "For you" notes, recaps of weak prerequisites, questions aimed at open mistakes | 16 |
| | `revision.js` | Revision schedule (1, 3, 7, 14, 30 days) and due lists | 17 |
| | `faithfulness.js`, `FaithBadge.jsx` | Lecture check, answer-key check, Faithfulness CSV, the badge under each answer | 19 |
| | `Markdown.jsx` | Shows AI answers safely (headings, lists, tables), with no HTML, links or images | 22 |
| Measuring | `utils.js` | Graph engine, BKT mastery update, mastery levels, answer log CSV | 8 |
| | `EvalScreen.jsx` | Evaluation quizzes; plain-code guardrail on marking written answers | 8, 9, 18 |
| | `testSet.js`, `UploadedTest.jsx`, `learnova-test-template.xlsx` | The teacher's pre/post test: reads Excel or CSV, marks it, learning gain, Test results CSV; blank template | 23 |
| Plain AI chat | `plainChat.js`, `PlainChatScreen.jsx` | The Plain AI chat mode (a ChatGPT-like baseline) and its chat log | 22 |

### The build and serving files

| File | What it does |
|---|---|
| `package.json`, `package-lock.json` | npm commands and libraries, with exact versions locked |
| `index.html`, `vite.config.js` | App shell and build settings |
| `Dockerfile`, `docker/nginx.conf`, `.dockerignore` | Optional: build with Node 22, serve with nginx 1.27 |

### The evaluation tools (`tools/`)

How to run each one is in section 9.

| File | What it measures | Needs an API key? | Feedback point |
|---|---|---|---|
| `search-test.mjs` | Is the right lecture page in the top 5 passages, for 5 search methods | No | 11 |
| `tutor-eval.mjs` | Tutor accuracy, groundedness and rubric scores; human-vs-AI agreement; `--general` for the general-knowledge tutor | Yes | 19 |
| `link-accuracy.mjs` | Prerequisite-link precision and recall against an answer key; agreement between two people | No | 13 |
| `graph-compare.mjs` | Whether separate uploads of the same files give the same graph | No | 12 |
| `label-agreement.mjs` | Agreement between two labellers (Cohen's κ) | No | 5, 6, 7 |
| `concept-accuracy.mjs` | Merges the AI concept lists; scores Learnova's concepts against the gold list | No | 7 |
| `extraction-prompt-test.mjs` | Mid-semester vs final concept-extraction method on the same files | Yes (free `--dry-run`) | 6, 7 |
| `load-test.mjs` | 20 real AI calls through the portal's code: speed and reliability | Yes (free `--dry-run`) | – |
| `*-template.csv`, `gold-concepts-prompt.txt` | Blank sheets for labels, answer keys and questions; the gold-list prompt | – | 7, 11, 13, 19 |
| `mastery-check/learnova_mastery.py` | A Python copy of Learnova's mastery rule | No | 8, 9 |
| `mastery-check/bkt_fit.py` | Measures the 4 BKT settings from real students' answers | No | 9, 10 |
| `mastery-check/test_a_real_students.py` | Test A: does mastery predict real students' next answer? | No | 9 |
| `mastery-check/test_b_simulated_learners.py` | Test B: 500 simulated learners: does "Mastered" match who really learned? | No | 9 |
| `mastery-check/test_settings_variants.py` | Would settings measured on real students make Learnova better? | No | 9 |
| `mastery-check/realism_check.py` | Do the simulated learners answer like real students? | No | 10 |

---

## 5. Dependencies

### Libraries the app uses (installed by `npm install`)

`package-lock.json` locks the exact versions below, so every install gets the same ones.

**Needed to run the app:**

| Library | Version | Used for |
|---|---|---|
| `react`, `react-dom` | 18.3.1 | The user interface |
| `pdfjs-dist` (pdf.js) | 6.4.299 | Reading PDF text in the browser, page by page (also used by the test tools). Needs Node.js 22.13 or newer. |

**Needed only to build, check or publish the app:**

| Library | Version | Used for |
|---|---|---|
| `vite` | 6.4.4 | Development server and production build |
| `@vitejs/plugin-react` | 4.7.0 | React support for Vite |
| `gh-pages` | 6.3.0 | Publishing the build to GitHub Pages (`npm run deploy`) |
| `eslint`, `@eslint/js`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`, `globals` | 9.39.5, 9.39.5, 5.2.0, 0.4.26, 15.15.0 | Code checks (`npm run lint`) |
| `@types/react`, `@types/react-dom` | 18.3.31, 18.3.7 | Hints in the code editor only |

### What the browser loads while the app runs (nothing to install)

| What | Loaded from | Used for | If it cannot load |
|---|---|---|---|
| Claude Haiku 4.5 (`claude-haiku-4-5-20251001`) | Anthropic API, using the learner's own key | Concepts, links, explanations, chat, quizzes, marking and the lecture checks | AI features stop and an "AI paused" notice says why (no credit, budget used up, no internet or wrong key) |
| transformers.js 4.3.1 with the all-MiniLM-L6-v2 model (8-bit, about 23 MB, downloaded once) | jsDelivr and Hugging Face | Meaning search (embeddings), run inside the browser | Learnova falls back to keyword search only |
| Inter and JetBrains Mono fonts | Google Fonts | Appearance | The browser's default font is used |

### What the evaluation tools need

| Tools | Needs |
|---|---|
| All Node.js tools (`tools/*.mjs`) | Node.js 22.13 or newer, and `npm install` run once in the main folder (several tools reuse pdf.js and the app's own code from `src/`) |
| Meaning search inside `search-test.mjs` and `tutor-eval.mjs` | Optional: `npm install --no-save @huggingface/transformers`. Without it, these tools use keyword search only and say so. |
| `tutor-eval.mjs`, `extraction-prompt-test.mjs`, `load-test.mjs` | An Anthropic API key. Our runs cost about $0.28–0.33, $0.10 and $0.05. |
| `tools/mastery-check/*.py` | Python 3 with `numpy`, `pandas`, `scikit-learn`, `scipy` and `matplotlib` (listed in `requirements.txt`), plus the public ASSISTments 2009–2010 skill-builder data file (about 80 MB) |

### Accounts and services

| Service | Role | Cost |
|---|---|---|
| Anthropic API | The only AI provider | Paid per use by the key's owner. One study session cost $0.41–0.49 in our pilot. |
| GitHub Pages | Hosts the live portal | Free |
| Docker (optional) | A second way to serve the app | Free |

There is no Learnova server, database, login service or analytics.

---

## 6. Environment setup

**Only want to use the app?** You need just a browser, an internet connection and an Anthropic API key (step 6.2). Open the [live portal](https://mohammadusman05.github.io/learnova/) and skip to [section 8](#8-use-the-app).

**Want to run the code or the test tools on your computer?** Set up the items below once.

### 6.1 Install these

| Tool | Version | Needed for | Download | Check it works |
|---|---|---|---|---|
| A web browser | A recent version | Using the app | Google Chrome (used in all our testing); any recent browser should work | – |
| Git | Any recent version | Downloading the code | https://git-scm.com | `git --version` |
| Node.js (includes npm) | **22.13 or newer** (pdf.js needs it) | Running and building the app; the Node.js test tools | https://nodejs.org (the LTS version) | `node --version` shows v22.13.0 or higher |
| Python 3 | Optional | Only the mastery checks in `tools/mastery-check/` | https://www.python.org (on Windows, tick **"Add python.exe to PATH"** during setup) | Windows: `py --version`; Mac/Linux: `python3 --version` |
| Docker Desktop | Optional | Only the Docker option in section 7 | https://www.docker.com | `docker --version` |

You also need an **internet connection**: for `npm install`, for every AI call, and for the search model and fonts the browser downloads. About 130 MB of disk space is used by the installed libraries (`node_modules`).

On **Windows**, type the commands in this README into **PowerShell**. On **Mac or Linux**, use **Terminal**. The Windows examples assume the code is in `C:\learnova`, but any folder works.

### 6.2 Get an Anthropic API key

Learnova has no shared key: each person uses their own.

1. Sign up or sign in at https://console.anthropic.com.
2. Add some credit under Billing. Creating a key is free, but using it is paid per use; a full study session cost under $0.50 in our pilot.
3. Set a **monthly spend limit** in the Console's settings, so a lost key can never cost more than that.
4. Open **API Keys → Create Key** and copy the key. It is shown only once.

**In the app:** paste the key into the box on the first screen. It is kept only in that browser tab's memory and is never saved (details in [section 10](#10-your-api-key-and-your-data)).

**For the test tools** (only `tutor-eval.mjs`, `extraction-prompt-test.mjs` and `load-test.mjs` need it): set the key in the terminal window **without it showing on screen**. It stays only in that window and is forgotten when you close it.

Windows (PowerShell):

```powershell
$s = Read-Host "Paste your API key" -AsSecureString
$env:ANTHROPIC_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
```

Mac or Linux (Terminal):

```bash
printf "Paste your API key: "; read -s ANTHROPIC_API_KEY; echo; export ANTHROPIC_API_KEY
```

Never type the key inside a command (it would be saved in the command history), never save it in a file, and never show it on screen during a demo.

### 6.3 Python packages (only for the mastery checks)

Run once, from the main folder:

```powershell
# Windows
py -m pip install -r tools\mastery-check\requirements.txt
```

```bash
# Mac or Linux
python3 -m pip install -r tools/mastery-check/requirements.txt
```

This installs `numpy`, `pandas`, `scikit-learn`, `scipy` and `matplotlib`. The data file the checks need is downloaded separately ([section 9](#9-test-the-app)).

---

## 7. Run the app

Do [section 6.1](#61-install-these) first. Every command below is typed in the project's main folder.

### 7.1 Get the code

```bash
git clone https://github.com/mohammadusman05/learnova.git
cd learnova
```

The default branch is `source`, so no checkout is needed. If you have the submission package instead, open its `source-code` folder in the terminal and continue from 7.2.

### 7.2 Install the libraries (once)

```bash
npm install
```

It finishes in under a minute and ends with a line like `added 203 packages`. A warning about a deprecated `eslint` version, or a note about "2 vulnerabilities", is expected (see "If something goes wrong" below).

### 7.3 Start the app

```bash
npm run dev
```

Open **http://localhost:5173/learnova/** (note the `/learnova/` at the end). You should see the **Welcome** screen asking for your API key. The page reloads by itself when you change a file in `src/`. Stop the app with **Ctrl + C**.

### 7.4 Build and preview the production version

```bash
npm run build      # makes the dist/ folder: the same files the live site serves
npm run preview    # serves dist/ at http://localhost:4173/learnova/
```

### 7.5 Publish to GitHub Pages (project owners only)

```bash
npm run deploy
```

This builds the app and pushes `dist/` to the `master` branch, and the live portal updates in a minute or two. It needs write access to the repository.

### 7.6 Optional: run it with Docker

The app has no server logic, so Docker is not needed. The `Dockerfile` is a second, portable way to serve the same build: Node 22 builds the app, then nginx 1.27 serves it.

```bash
docker build -t learnova .
docker run --rm -p 8080:80 learnova
```

Open **http://localhost:8080/learnova/** and stop it with **Ctrl + C**. Docker is not used for the live site. Its two parts (a clean build, and nginx serving the built app) were each tested, but the full image was not built during the project.

### All commands at a glance

| Command | What it does | Then open |
|---|---|---|
| `npm install` | Installs the libraries into `node_modules/` | – |
| `npm run dev` | Starts the app for development | http://localhost:5173/learnova/ |
| `npm run build` | Builds the production files into `dist/` | – |
| `npm run preview` | Serves the production files | http://localhost:4173/learnova/ |
| `npm run deploy` | Builds and publishes to GitHub Pages (owners only) | https://mohammadusman05.github.io/learnova/ |
| `docker build -t learnova .` then `docker run --rm -p 8080:80 learnova` | Builds and serves the app with nginx | http://localhost:8080/learnova/ |

### If something goes wrong

| What you see | What to do |
|---|---|
| `node`, `npm` or `git` is "not recognised" | Install it (section 6.1), then open a **new** terminal window |
| Errors about the Node.js version, or pdf.js failing to load | Your Node.js is older than 22.13. Install the current LTS version. |
| "Port 5173 is in use" | Vite picks the next free port and prints the address: open the one it shows |
| `npm warn deprecated eslint…` or "2 vulnerabilities" after `npm install` | Safe to ignore for running the app. They concern developer tools on your own computer (cross-spawn, and Vite's development server), not the built site. Do not run `npm audit fix --force`: it changes the library versions the project was tested with. |
| `npm run lint` says it couldn't find `eslint.config.js` | Code-style checks were not set up in this project. The check run before every deploy was `npm run build`. |
| "⏸ AI paused" at the top of the app | The notice gives the reason: a wrong key, no credit, the monthly budget used up (raise it on **Usage & cost**), or no internet |
| Search seems weaker, and the browser console says "Meaning search unavailable" | The search model could not download (no internet or a blocked site). Learnova keeps working with keyword search. |

---

## 8. Use the app

Open the [live portal](https://mohammadusman05.github.io/learnova/), or your own copy at http://localhost:5173/learnova/ (section 7). The screenshots below come from our test subject, **TEST – AI/ML**, during the learner pilot.

### 8.1 Enter your key

1. Paste your Anthropic API key (section 6.2) and click **🚀 Launch Learnova**.
2. The first time, read **"Before you start: your data"**, tick **I understand how my data is used**, and click **Continue →**.

### 8.2 Get a subject (choose A or B)

**Test files in the submission package** (folder `test-files\`, not on GitHub because they are course material):

| File | What it is |
|---|---|
| `Session 1.pdf` | AI/ML in Practice lecture slides, Session 1 |
| `Session 2.pdf` | AI/ML in Practice lecture slides, Session 2 |
| `Session 3.pdf` | AI/ML in Practice lecture slides, Session 3 |
| `Session 4.pdf` | AI/ML in Practice lecture slides, Session 4 |
| `pilot-subject.json` | The same 4 documents already read by Learnova (the TEST – AI/ML subject), ready to import |

These 4 documents were used for every test in this project.

**A. Quick start: import our test subject.** This takes 1 minute, with no upload and no AI cost.

1. Click **All Subjects → Import subject**.
2. Choose `test-files\pilot-subject.json` from the submission package.
3. **TEST – AI/ML** opens, with the same 31 concepts and 28 checked prerequisite links our pilot learners used, plus the teacher's pre-test and post-test (Set A and Set B, 17 questions each).

In an imported subject the test is locked, so every learner gets the same questions.

**B. Your own lecture files.**

1. Click **+ New Subject**, type a name and click **Create Subject**.
2. Open **Ingest Content** and drop in a lecture file: PDF, Word, PowerPoint, Excel, text or an image. To use our test documents, upload `Session 1.pdf`, `Session 2.pdf`, `Session 3.pdf` and `Session 4.pdf` from `test-files\`, one at a time, in that order.
3. Click **⚡ Extract Concepts & Build Graph**. Learnova lists the concepts it found and the prerequisite links between them. Each file takes a short while and costs a few cents.

### 8.3 Dashboard: choose how to study

![Dashboard](docs/images/1-dashboard.jpg)

The Dashboard shows how many concepts there are, how many are mastered (95% or more), the average mastery, and what is **Ready to learn** next. Under **Learning mode**, pick:

- **Adaptive** (default): Learnova adapts to you.
- **Static**: the same content for everyone, with no personalisation.
- **Plain AI chat**: a chatbot with the lectures attached; the menu then shows **AI Chat** in place of Study and the Knowledge Graph.

To measure learning, take the pre-test (8.6) **before** you start studying.

### 8.4 Knowledge Graph: see the learning order

![Knowledge Graph](docs/images/2-knowledge-graph.jpg)

- Each card shows a concept's mastery, what it **needs** first and what it **unlocks**. **Study now** opens the next concept to learn.
- Tap a card to open its details. Each prerequisite link shows **why** it exists and where the lecture mentions it, with **✓ Confirm**, **⇄ Flip** and **✕ Remove** buttons. Use **+ Add a prerequisite…** to add one. Learnova never overwrites a person's decision.
- **Re-check links** asks the AI checker again. **Links CSV** downloads every link with its reason and evidence. **PDF-wise** shows the concepts file by file.

### 8.5 Study a concept

![Study page](docs/images/3-study.jpg)

1. Open **Study** and pick a concept (or click **Study now**).
2. Choose the source: **📄 From My Document** (only what the lecture says, with page citations such as `[S1] Session 3.pdf, p.11`), **🧠 From Knowledge Base** (general knowledge), or both.
3. Click **⚡ Generate Explanation**. If one was made before, **📌 Show saved explanation** opens it at no AI cost.
4. Read it:
   - In Adaptive mode, a **For you** note comes first, aimed at your own past mistakes.
   - A **Lecture check** badge shows that each sentence was checked against the cited pages.
   - **What Learnova remembers** lists your study history and open mistakes.
5. Ask anything in the chat box. Answers that go beyond the lecture are labelled **Beyond your lecture**.
6. Once you have read the explanation, click **Take Quiz**. Every answer updates your mastery, records any mistake, and sets the **Next revision** date.

### 8.6 Evaluation: pre-test, post-test and concept quizzes

![Evaluation](docs/images/4-evaluation.jpg)

- **Teacher's test.** Click **▶ Start pre-test** before studying, study for a while, then click **▶ Start post-test**. Learnova shows *Pre % → Post %* and the **normalised gain** (how much of the gap to 100% you closed).
- **Teachers** add their own test with **⬆ Upload pre-test questions (Set A)** and, optionally, Set B for the post-test. Use the **⬇ Excel template**: one row per question, with 4 options and the correct answer.
- **Concept quizzes.** Click any concept card to be tested on that concept.

### 8.7 Library, cost and your data

| Where | What you can do |
|---|---|
| **Library** | See the uploaded documents. **⬇ Export subject** saves the subject as one file to share with learners (no re-upload, no extra AI cost); **⬆ Import subject** opens one. Downloads: answer log (**⬇ Download CSV**), **⬇ Test results CSV**, **⬇ Faithfulness CSV**, **⬇ Chat log (CSV)**. |
| **User Management → Usage & cost** | Cost, tokens and speed of every AI call; the monthly budget (default $5); **⬇ Download my usage (CSV)** and **⬇ Download AI call log (CSV)**. |
| **User Management → Your data** | What is stored, where, and what is sent to Anthropic; **⬇ Download my data**; **🗑 Delete all my data**. |
| **🚪 Log out** (bottom left) | Forgets the key straight away. |

Every download uses an anonymous learner code (for example `L-7F3K`), never a name.

---

## 9. Test the app

### How Learnova was tested

| Kind of test | What it checks | Where |
|---|---|---|
| Build check | `npm run build` passed before every deploy | Section 7 |
| Quick manual check | The main screens work end to end | 9.1 |
| Measured tests | 8 Node.js tools score each AI part against answer keys written by people | 9.2 |
| Mastery checks | The mastery model on real-student data and simulated learners (Python) | 9.3 |
| Learner pilot | 3 learners, one per study mode, with the teacher's pre-test and post-test | The report |

There are **no automated unit tests** in the repository (`npm test` is not set up). Small code checks were run during development, for example 9 marking-guardrail cases and 13 Office-file cases, but they are not kept in the repository.

### 9.1 Quick manual check (about 10 minutes, a few cents)

Use the imported test subject (section 8.2 A).

| # | Do this | You should see |
|---|---|---|
| 1 | Open the app, paste your key, click **🚀 Launch Learnova** | The data notice, then **All Subjects** |
| 2 | **Import subject** → `test-files\pilot-subject.json` | **TEST – AI/ML** with 31 concepts |
| 3 | Open **Knowledge Graph** | "31 concepts · 28 prerequisite links"; cards with Needs / Unlocks |
| 4 | **Evaluation → ▶ Start pre-test**, answer all 17 questions | Your score only, with no answers shown (it is the pre-test) |
| 5 | **Study** → pick **Tokens** → **📄 From My Document** → **⚡ Generate Explanation** | An explanation with `[S1]` page citations and a **Lecture check** badge |
| 6 | Ask a question in the chat box | An answer from the lecture; anything beyond it is labelled **Beyond your lecture** |
| 7 | **Take Quiz** and answer it | Mastery for Tokens changes on the **Dashboard**; mistakes appear under **What Learnova remembers** |
| 8 | **Dashboard → Learning mode → Plain AI chat** | The menu shows **AI Chat**. Switch back to **Adaptive** afterwards. |
| 9 | **User Management → Usage & cost** | Every AI call so far, with its cost and response time |
| 10 | Refresh the page | The key is asked for again (it is never saved); the subject and progress are still there |

To clear everything afterwards, use **Your data → 🗑 Delete all my data**.

### 9.2 Measured tests (`tools/`)

Run these from the main folder after `npm install`. Three tools need an API key (section 6.2).

**Paths.** The commands below are written for the submission package. Run them from its `source-code` folder: `../test-files` holds the 4 Session PDFs, and `../evaluation` holds our input files. From a GitHub copy, use your own files instead. Forward slashes `/` work in PowerShell too.

**Keep our results safe.** Most tools save their results **next to the input file**, so running on a file inside `evaluation` would overwrite our original results. First copy the input files you need into a new folder, for example `../my-run`, and run on the copies.

| Tool | What it checks | Input | Our result | Cost |
|---|---|---|---|---|
| `search-test.mjs` | Is the right lecture page in the top 5 passages? | Search labels: concept, correct pages, a learner's question (`evaluation/team/search-labels.csv`, 42 rows) | Hybrid search 98% vs the old question-only search 79% (keyword 98%, meaning 95%). "First 8,000 characters" shows 100% only because these slides are short; it cannot cite pages. | Free |
| `tutor-eval.mjs` | Is the tutor correct and grounded in the lecture? | Questions with or without an answer key (`evaluation/team/tutor-questions.csv`, 35 rows) | Answer-key questions 100% correct; 92% of statements supported by the lecture (62% for the general-knowledge tutor) | About $0.30 per run |
| `link-accuracy.mjs` | Are the prerequisite links right? | Learnova's **Links CSV** and an answer key (`evaluation/links/answer-key.csv`, 46 links) | Precision 67%, recall 61%, F1 64%; the two people who wrote the key agreed with κ = 0.81 | Free |
| `graph-compare.mjs` | Same files, same graph every time? | 2 or more exported subjects made from the same PDFs | 3 separate uploads gave the same 31 concepts and 42 links | Free |
| `label-agreement.mjs` | Do two labellers agree? | Two label files (`evaluation/point6-concept-sizes/`) | Concept sizes: 14 of 31 agree, κ = 0.01; after a third person settled them, 24 of 31 (77%) "right size" | Free |
| `concept-accuracy.mjs` | Does Learnova find the right concepts? | The gold list (`evaluation/point7-gold-list/3-FINAL-gold-list-35.csv`) and an exported subject | 19 of 35 found: recall 54%, precision 61%, F1 58% | Free |
| `extraction-prompt-test.mjs` | Mid-semester vs final extraction method | A folder of PDFs | F1 38% (mid-semester) → 58.5% (final) | About $0.10, or free with `--dry-run` |
| `load-test.mjs` | Speed and reliability of AI calls | Nothing (it uses built-in prompts) | 20 of 20 calls worked; typical 4.8 s, 95% under 11.0 s; no slowdown with 10 at once | About $0.05, or free with `--dry-run` |

The commands:

```bash
# --- Search test (feedback point 11) ----------------------------
# optional first: adds meaning and hybrid search
npm install --no-save @huggingface/transformers
node tools/search-test.mjs ../my-run/search-labels.csv ../test-files
#   → search-test-results.csv (found / missed per concept and method)

# --- Tutor test (point 19), needs the API key ---------------------
# lecture-based tutor, then the general-knowledge tutor
node tools/tutor-eval.mjs ../my-run/tutor-questions.csv ../test-files
node tools/tutor-eval.mjs ../my-run/tutor-questions.csv ../test-files --general
# AI judge vs a person (after a person fills the human_check rows)
node tools/tutor-eval.mjs --agreement ../my-run/tutor-eval-results.csv
#   add --batch for half price (results can take minutes to hours)
#   → tutor-eval-results.csv / tutor-eval-results-general.csv

# --- Prerequisite links (points 12, 13) ---------------------------
# Links CSV: Knowledge Graph → "Links CSV"; answer key: prerequisite,concept
node tools/link-accuracy.mjs --agreement personA.csv personB.csv
node tools/link-accuracy.mjs links.csv ../my-run/answer-key.csv
#   → link-accuracy-results.csv
# same PDFs uploaded separately, each saved with Library → "⬇ Export subject"
node tools/graph-compare.mjs run1.json run2.json run3.json

# --- Concepts (points 5, 6, 7) ------------------------------------
node tools/label-agreement.mjs ../my-run/ekta-size.csv ../my-run/prashant-size.csv --labels "too broad,right size,too narrow"
# merge the AI concept lists into one review sheet
node tools/concept-accuracy.mjs --merge chatgpt.csv gemini.csv claude.csv
# score Learnova's concepts against the gold list
node tools/concept-accuracy.mjs ../my-run/3-FINAL-gold-list-35.csv ../test-files/pilot-subject.json
# mid-semester vs final extraction (drop --dry-run for the real run)
node tools/extraction-prompt-test.mjs ../test-files --dry-run

# --- Speed and reliability (system engineering) -------------------
# drop --dry-run for 20 real calls
node tools/load-test.mjs --dry-run
#   → load-test-summary.txt, load-test-results.csv, load-test-cutoff.txt
```

Run any tool except `load-test.mjs` with no inputs to see its usage notes. Each `.mjs` file also explains its inputs and outputs at the top. Blank templates for every input are in `tools/` (`*-template.csv`).

### 9.3 Mastery checks (Python, feedback points 8, 9 and 10)

These test Learnova's mastery rule outside the portal, on public real-student data. Nothing here changes the app.

1. Install the Python packages (section 6.3).
2. Download the **ASSISTments 2009–2010 skill builder** data: https://sites.google.com/site/assistmentsdata/home/2009-2010-assistment-data/skill-builder-data-2009-2010. Take the original skill-builder CSV (about 525,000 rows, about 80 MB), not the "corrected" or "collapsed" one.
3. Save it as `tools/mastery-check/data/as.csv` (create the `data` folder). Git ignores this folder.
4. Run the four checks in this order. Test A must run first, because it measures the settings the others use.

```powershell
# Windows
py tools\mastery-check\test_a_real_students.py
py tools\mastery-check\test_b_simulated_learners.py
py tools\mastery-check\test_settings_variants.py
py tools\mastery-check\realism_check.py
```

```bash
# Mac or Linux
python3 tools/mastery-check/test_a_real_students.py
python3 tools/mastery-check/test_b_simulated_learners.py
python3 tools/mastery-check/test_settings_variants.py
python3 tools/mastery-check/realism_check.py
```

Test A takes about a minute; the others take seconds. Results are saved in `tools/mastery-check/`. You should get these numbers (the same on two separate runs):

| Check | Result |
|---|---|
| Test A: 298,547 answers from 4,137 real students, 93 skills | Predicting the next answer (AUC): old rule 0.62 · Learnova's BKT 0.65 · BKT with settings measured on these students 0.71 |
| Test B: 500 simulated learners × 8 concepts | When Learnova says "Mastered" it is right 96% of the time; true learners it fails to mark Mastered fell from 22% (old rule) to 11% |
| Settings variants | Settings measured on maths students made Learnova worse in its own setup, so the app keeps its own settings |
| Realism check | Right answers overall: real students 66.5% vs simulated 68.4%; learning curves on average 1.8 points apart |

More detail is in `tools/mastery-check/README.md`.

---

## 10. Your API key and your data

### The API key

- Paste the key when the app opens. It is kept **only in the open tab's memory**. It is never written to browser storage, a file or a server, and it is forgotten on refresh, on close, on **🚪 Log out**, and after 30 minutes without activity.
- The app checks the key once. If it is wrong, has no credit or has hit a limit, an **"AI paused"** notice says so.
- Each browser has a **monthly budget** (default $5, changeable on **Usage & cost**). Learnova stops AI calls when it is used up. For full protection, also set a spend limit on the key in the Anthropic Console (section 6.2).
- For the test tools, the key is set only in the terminal window, without showing it on screen (section 6.2). Never type it inside a command or save it in a file.

### Where your data goes

| Data | Where it is kept | Sent to Anthropic? |
|---|---|---|
| Subjects, lecture text, concepts, links | This browser (localStorage) | Only the passages a request needs |
| Mastery, answers, mistakes, revision schedule | This browser | Notes about your mistakes, when the tutor uses them |
| Chat questions and answers | This browser | Yes, to answer them |
| Usage, cost and AI call log | This browser | No |
| API key | Tab memory only, never saved | Only with each request, as Anthropic requires |

- There is **no Learnova server, database or account**. Nothing is shared with other learners unless you export a subject or download a file yourself.
- Every download uses an **anonymous learner code** (for example `L-7F3K`), never a name.
- Text inside uploaded files is treated as lecture material, **never as instructions** to the AI.
- Data stays in this browser on this computer. Another browser or computer will not see it, and clearing the browser's site data deletes it. Use **Your data → ⬇ Download my data** for a backup, and **🗑 Delete all my data** to remove everything.

---

## 11. Report and team

**In the submission package:**

| File | What it is |
|---|---|
| `Learnova_Final_Report_T21.pdf` (and `.docx`) | The full report: problem, design, AI/ML methods, evaluation, pilot, results and limitations. Appendix B maps all 27 feedback points to where they are answered; Appendix H lists every evidence file. |
| `Learnova_T21_Slides.pptx` | The presentation |
| `Learnova_T21_Demo.mp4` | The demo recording |
| `test-files\` | The 4 Session PDFs and `pilot-subject.json` (not on GitHub: course material) |
| `evaluation\` | Every result file behind the numbers in the report |
| `source-code\` | This repository |

**Team T21:** Aditya, Ekta, Prashant, Pushkraj, Usman  
Capstone project, AI/ML in Practice · ePGD in AI & DS, IIT Bombay · December 2026

**Built with:** React, Vite, pdf.js (Mozilla), transformers.js and all-MiniLM-L6-v2 (Hugging Face, Sentence Transformers), and Claude Haiku 4.5 (Anthropic). Mastery checks use the public ASSISTments 2009–2010 dataset.
