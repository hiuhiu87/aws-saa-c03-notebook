# AWS SAA-C03 Notebook

A bilingual study guide for the AWS Certified Solutions Architect – Associate
(SAA-C03) exam, with 22 sections and 124 topics. The website includes concise
study notes, service comparisons, topic navigation, and content search.

The Vietnamese edition preserves the supplied study notes, comparison tables,
diagrams, and summaries. Simple flows are drawn as connected blocks. The English
edition retains its existing content.

## Languages

- [English](https://aws.trongle.tech/en/)
- [Vietnamese](https://aws.trongle.tech/)

Switch between English and Vietnamese while keeping the current study section.

## Study and review

The handbook doubles as a study tool. Everything runs in the browser and is saved
in `localStorage` (shared between the Vietnamese and English editions):

- **Learning path for beginners** – the 124 topics are numbered lessons in six stages
  (Foundations → Scalable apps → Storage & delivery → Networking & security → Modern
  architectures → Operations & exam readiness). The home page shows one clear next
  step ("Start lesson 1", later "Study lesson N"), a 4-step how-to, a daily goal of
  three lessons and the stage roadmap. Each section opens with its stage, length and a
  start/continue button; each lesson ends with a 5-question quick check and
  "Got it — next lesson", which marks it learned and opens the next lesson.
- **Track learning** – lessons can also be marked "review later"; progress shows on
  the roadmap, every service card and each section intro. Quizzes and new flashcards
  default to learned lessons so beginners are not tested on unread material.
- **Hide answers** – a section toggle masks the descriptive cells of comparison
  tables so you can recall them before revealing each cell.
- **Flashcards** – about 1,000 cards generated from comparison tables and section
  summaries, scheduled with spaced repetition (Again / Hard / Good / Easy).
- **Quizzes** – about 800 multiple-choice questions generated from the tables. Each
  table is classified first: "requirement → choice" tables and "use when" columns
  become exam-style scenario questions (drawn most often), comparison tables ask which
  option a trait belongs to (only with ≥3 options), and other tables ask for the
  matching service. After answering, a "Why?" panel describes every option shown.
  Scope: everything, a domain, a section, a topic, bookmarked topics or past mistakes.
- **Hand-written scenarios** – 80 bilingual exam-style questions (at least 3 per
  section, tagged with the four SAA-C03 domains), each with an explanation. They are
  mixed into quizzes with the highest weight (`scenarios-a.mjs`, `scenarios-b.mjs`).
- **Practice exam** – 65 questions in 130 minutes, chosen by the exam's domain weights
  (Secure 30%, Resilient 26%, High-performing 24%, Cost-optimized 20%), with flags, a
  question grid and a countdown. The result shows an estimated 100–1000 score (pass at
  720, linear estimate), per-domain results, sections to re-read and every wrong answer
  with its explanation. Scores are kept in the exam history.
- **Glossary tooltips** – about 90 terms (AZ, RPO, NACL, IOPS…) are underlined on first
  use in each lesson; hover, focus or tap shows a short explanation. In hide-answers
  mode, hidden cells do not show tooltips.
- **Scheduled re-reading** – learned lessons come back on the home page after
  1, 3, 7, 21 and 60 days.
- **Notes** – each lesson has a personal note box. Notes are listed on the review page
  and included in the JSON export.
- **Review page** (`#/review`) – stats, practice exam, notes, 12-week activity heatmap,
  per-section mastery, weak topics, and JSON export/import of progress.
- **Dark theme** – follows the system setting until toggled in the top bar (`t`).
- **Offline / install** – `sw.js` caches pages and versioned assets after the first
  visit, and `manifest.webmanifest` lets the site be installed on a phone.

Keyboard: `j` / `k` next / previous lesson, `n` mark the lesson understood and go to
the next one, `/` search, `r` review page, `t` theme, `?` show all shortcuts. In
sessions: `Space` flips a card, `1`–`4` grades a card or picks an answer, `Enter` moves
to the next question. In the exam: `1`–`4` answer, `←` / `→` move, `f` flag.

## Tests

Pure modules (scheduling, deck generation, session selection, state, i18n, glossary,
scenario bank and exam scoring) have
unit tests using Node's built-in runner (Node 20+):

```sh
node --test tests/*.test.mjs
```

## Cache busting

Assets are plain ES modules with no build step, so after any change to
`public/assets/*.mjs` or `*.css` run:

```sh
node scripts/stamp-assets.mjs
```

It writes an import map with a content hash for every module (and versions the
stylesheets) in both HTML pages, so browsers never combine a stale cached module with
a new one. `node --test` fails if this step was forgotten.

## Static files

`public/` contains the HTML pages, local CSS, JavaScript, SVG/PNG assets, the web
manifest and the service worker (`public/sw.js`, which must be served from the site root).
Serve `public/` as the website root. For a local preview, run
`python -m http.server 8000 --directory public` and open `http://localhost:8000`.
No build step, API credentials, or database is required for this published copy.
Source tools, local backups, and deployment configuration are excluded by `.gitignore`.

## AWS services and topics

- Identity and access: IAM, advanced IAM, and AWS Organizations.
- Compute: EC2, Auto Scaling, Elastic Load Balancing, and Elastic Beanstalk.
- Storage: S3, EBS, EFS, and additional AWS storage services.
- Databases: RDS, Aurora, ElastiCache, and purpose-built databases.
- DNS and content delivery: Route 53, CloudFront, and Global Accelerator.
- Messaging and streaming: SQS, SNS, Kinesis, and Amazon MQ.
- Containers: ECS, Fargate, ECR, and EKS.
- Serverless: Lambda and serverless architecture.
- Data analytics and machine learning.
- Monitoring and auditing: CloudWatch and related services.
- Security and encryption: AWS KMS and related security concepts.
- Networking: VPC and hybrid connectivity.
- Disaster recovery and migrations.
- Architecture: AWS Well-Architected and Trusted Advisor.
- Governance, cost management, and other AWS services.
