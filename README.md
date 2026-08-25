<div align="center">

# dechaosbox

### AI-Powered, Self-Healing & Self-Learning DevOps Platform

*An autonomous platform that detects anomalies, heals itself, and learns from every action — built on Kubernetes with a full CI/CD + GitOps pipeline.*

*Extended with a **hybrid LLM-augmented deterministic remediation framework** whose defensible contribution is a **grounding check**: it verifies the LLM's numeric claims against live metrics before any action runs — the one safeguard that policy-based guardrails do not provide.*

[![CI/CD](https://img.shields.io/badge/CI%2FCD-GitHub%20Actions-2088FF?logo=githubactions&logoColor=white)]()
[![GitOps](https://img.shields.io/badge/GitOps-ArgoCD-EF7B4D?logo=argo&logoColor=white)]()
[![Kubernetes](https://img.shields.io/badge/Orchestration-Kubernetes-326CE5?logo=kubernetes&logoColor=white)]()
[![Observability](https://img.shields.io/badge/Observability-Prometheus%20%2B%20Loki-E6522C?logo=prometheus&logoColor=white)]()
[![License](https://img.shields.io/badge/License-MIT-green.svg)]()
[![Version](https://img.shields.io/badge/version-1.0.0-blue.svg)]()
[![Research](https://img.shields.io/badge/Research-Hybrid%20LLM%20Remediation-8A2BE2)]()
[![Grounding](https://img.shields.io/badge/Novelty-Dual--Verification%20Grounding-FF6B6B)]()

</div>

---

# Research Layer — Hybrid LLM Remediation Framework

## Two layers in one system

dechaosbox has two cooperating layers:

**Layer 1 — Production platform (the original system).** Detects anomalies from live metrics, heals by scaling / restarting, and learns outcomes in AI Memory. Documented in the sections below.

**Layer 2 — Hybrid LLM remediation framework (the research contribution).** A safety-gated pipeline that turns raw telemetry into *verified, risk-assessed* remediation decisions.

## What the research actually contributes (and what it does not)

The central, defensible contribution is **one thing**, and the honest evaluation
is framed around it.

### The grounding check (primary novelty)

Policy- and permission-based guardrails — RBAC, Kyverno, OPA admission control —
answer *"is this action allowed?"* They do **not** answer *"are the facts the
model used to justify it actually true?"* The grounding check does exactly that:
every numeric claim the LLM makes (e.g. "error rate is 35%") is re-verified
against raw Prometheus via canonical PromQL. If a claim deviates beyond
ε = ±10%, the report is rejected and escalated. This converts a subjective
"is the LLM hallucinating?" question into a deterministic, measurable check — and
it is the one safeguard the standard safety stack does not perform.

Around that novelty sits a deterministic **safety envelope**:

| Component | What it does |
|---|---|
| **Four-term risk gate** | Interpretable score `R = α(1−C) + βB + γ(1−H) + δ(1−A)` over confidence (C), BFS-computed blast radius (B), historical success (H) and self-consistency agreement (A). Auto-execute only when `R ≤ θ`. |
| **Hard-block set** | `ROLLBACK_DEPLOY`, `DELETE_USER_DATA`, `RBAC_CHANGE` never auto-execute regardless of confidence or risk. |
| **Human escalation (default)** | When grounding fails, risk exceeds θ, or the model declines to act, the incident goes to a human. |
| **Adaptive θ** (secondary mechanism) | θ can rise as the rolling false-positive rate stays low and fall otherwise, clamped to `[0.15, 0.50]`. **Frozen at 0.30 for all controlled experiments** via a kill switch; evaluated only in a separate longitudinal study. |

A **SHADOW_MODE** runs the full pipeline and proposes actions without executing
them, for safe validation before autonomy is granted.

### Honest results (what the evaluation found)

We report the findings candidly, including where the system is only *competitive*
rather than *superior* — a stance we consider a strength, not a weakness.

- **Grounding works in both directions.** On live evidence it rejects a fabricated
  claim (claimed 35% error rate, actual ~0%) and passes a truthful one,
  deterministically — no LLM judgement required.
- **The safety envelope, not diagnostic accuracy, is the contribution.**
  Root-cause *category* accuracy is modest (0.24 strict, 0.77 lenient) and does
  not improve with a larger model. The value is the gate that stops a confident
  hallucination from executing — not the diagnosis itself.
- **External benchmark — RCAEval RE2 (two systems, 180 injected failures).** For
  service localization, dechaosbox reaches Avg@5 = 0.987 (Sock Shop) / 0.982
  (Online Boutique), above the BARO baseline we reproduced with RCAEval's own code
  (0.765 / 0.743). But an honest ablation shows a **trivial deviation-ranking
  baseline with no LLM already reaches 0.973** on both systems, so the language
  model's genuine contribution is a modest **+1.4 / +0.9** points of Avg@5 —
  concentrated, as our analysis predicts, on propagating faults where symptom and
  cause diverge. We report this rather than a headline "beats SOTA" claim.
- **Escalation is dominated by the model declining to act**, not by the safety
  layers — the human-in-the-loop behaviour the design intends.

> These numbers come from the accompanying manuscript. The README intentionally
> avoids over-claiming beyond what the paper reports.

---

## The remediation pipeline

```
anomaly
   │
   ▼
Evidence Fusion ──► merges metrics (Prometheus) + logs (Loki) + traces (Tempo)
   │                 into one EvidenceBundle
   ▼
LLM Root-Cause Analysis ──► k=5 self-consistency over an LLM (Mistral small primary),
   │                         majority-vote category + aggregated confidence + numeric claims
   ▼
Grounding Check ──► re-verify each numeric claim against canonical PromQL (ε = ±10%)
   │                 ungrounded → escalate
   ▼
Risk Assessment ──► R = α(1−C) + βB + γ(1−H) + δ(1−A); BFS blast radius; HARD_BLOCK
   │                 R ≤ θ and grounded and actionable and not shadow → auto-execute, else escalate
   ▼
Execute / Escalate ──► k8s action + 90s Prometheus recovery probe
   │
   ▼
Feedback ──► AI Memory (updates H) + AuditLog (R,C,B,H,A,θ,grounded,agreement,latencies,tokens)
             feeds the adaptive-θ false-positive rate
```

### New AI-Engine modules (`services/ai-engine/src/`)

| Module | Purpose |
|---|---|
| `fusion/` | Evidence Fusion — Prometheus + Loki + Tempo into one bundle; domain-aware PromQL (dechaosbox vs Sock Shop metric names) |
| `rca/` | LLM client (Mistral primary; Cloudflare / GigaChat / OpenRouter / Ollama failover) + k=5 self-consistency RCA |
| `grounding/` | Dual-verification grounding check (PromQL re-verification of numeric claims) |
| `risk/` | Dependency graph + BFS blast radius, historical success, four-term risk scorer, HARD_BLOCK |
| `safety/` | Adaptive θ, the remediation orchestrator, SHADOW_MODE, the baselines, and the experiment controller |

---

## Evaluation framework

The research compares **pipelines** under identical fault conditions, switchable
by `PIPELINE_MODE`. All share the same anomaly detector, k8s executor, and 90s
recovery probe — they differ **only** in decision logic, for a fair comparison.

| Pipeline | Decision logic |
|---|---|
| `rulebased` | Classic Alertmanager-style fixed thresholds → fixed action. No LLM. |
| `pure_llm` | Same LLM RCA, executes whatever the LLM says — no grounding, no risk gate. |
| `dechaosbox` | Full hybrid: grounding + risk gate + escalation. |

An `ExperimentController` exposes `POST /experiment/trigger` so a harness can drive
runs and thread a `runId` into every audit row. The controlled campaign is a
**648-run fault-injection study** across six fault types.

### Live-cluster dual-domain evaluation (generalization)

| Domain | System | Metric convention |
|---|---|---|
| 1 | dechaosbox platform (6 services, DevOps/control-plane) | `http_requests_total` |
| 2 | Weaveworks Sock Shop (e-commerce benchmark) | `request_duration_seconds` |

The fusion layer adapts its PromQL per domain, so one pipeline covers both.

### External benchmark (RCAEval RE2)

A separate, offline evaluation on the public **RCAEval RE2** dataset — RCAEval's
own Sock Shop and Online Boutique systems (180 injected failures) — scored with
RCAEval's own AC@k / Avg@5 metrics against its own baselines (BARO, n-sigma). This
measures the *diagnostic component only* (grounding is not exercised on an offline
dataset, stated honestly). Results and the honest ablation are summarized above.

> DeathStarBench is deferred to future work (requires 32 GB+ RAM); a deployment +
> fault-injection guide is released for reproducibility on adequate hardware.

### LLM provider stack

Run-level failover across free providers (model fixed per experiment to avoid a
confounded variable):

| Provider | Role |
|---|---|
| **Mistral AI** (`mistral-small-latest`) | **primary** (Russia-reachable, ~1B free tokens/month) |
| Cloudflare Workers AI (Llama-3.3-70B) | alternative |
| GigaChat | secondary (Russia-reachable) |
| OpenRouter (gpt-oss-120b) | fallback |
| Ollama (qwen2.5) | local fallback |

### Responsible deployment

- **Comprehensive audit trails** — every decision records R, C, B, H, A, θ, agreement, and grounding results.
- **Hard-blocked permissions** — sensitive actions never auto-execute regardless of confidence.
- **Built-in recovery** — 90s post-action Prometheus probe; failed outcomes lower H (self-correcting).
- **Risk-stratified oversight** — the gate routes low-risk grounded incidents to autonomy and escalates the rest; SHADOW_MODE recommended for initial rollout.

---

> The sections below document **Layer 1**, the production self-healing platform. The research layer above (**Layer 2**) builds on top of it.

## What is dechaosbox?

**dechaosbox** is a microservices-based deployment platform that runs its own **autonomous SRE (Site Reliability Engineering) brain**. While a normal platform just runs your services, dechaosbox continuously watches them and acts on its own:

- **Detects** anomalies from live metrics (error rate **and** latency).
- **Heals** by scaling services up, restarting unhealthy pods, and scaling back down when calm.
- **Learns** from every action it takes, storing outcomes so future decisions improve.

It ships with everything a real production platform needs: a full **CI/CD pipeline**, **GitOps** delivery, **TLS**, centralized **metrics + logs**, automated **database backups**, and **API documentation**.

> **Three independent layers of self-healing run simultaneously:**
> 1. **AI Engine** — anomaly → scale / restart / scale-down + learning
> 2. **Kubernetes HPA** — CPU-based autoscaling under load
> 3. **Kubernetes controllers** — recreate any pod that dies

---

## Key Features

| Category | Capability |
|---|---|
| **Autonomy** | AI anomaly detection (error rate + p95 latency), auto scale-up, scale-down on recovery, rollout-restart escalation, pattern learning (AI Memory) |
| **CI/CD** | GitHub Actions → test → Trivy security scan → multi-service Docker build → GHCR push |
| **GitOps** | ArgoCD auto-sync, self-heal, auto-prune (Git = single source of truth) |
| **Security** | TLS via cert-manager, JWT auth, rate limiting, config validation, global exception filter, Row-Level Security (RLS) |
| **Observability** | Prometheus metrics, Loki log aggregation, Promtail DaemonSet |
| **Resilience** | HPA autoscaling, Kubernetes self-healing, chaos-tested |
| **DR** | Automated `pg_dump` backups with 7-day retention |
| **DX** | Swagger/OpenAPI docs on every service, Prisma ORM with connection pooling |

---

## Architecture

```
     ┌───────────────────────────┐
     │  Web Dashboard (:3005)    │  Next.js 16 + React 19 (App Router)
     │  live API status · reports │  React Query · Zustand · Tailwind 4
     └────────────┬──────────────┘
                  │  (calls the gateway API)
                  ▼
                              ┌──────────────────────────┐
   Browser / CLI / curl  ───► │  Traefik Ingress (TLS)   │  https://dechaosbox.local
                              └───────────┬──────────────┘
                                          ▼
                              ┌──────────────────────────┐
                              │   API Gateway (:3000)    │  auth, rate-limit, routing, versioning
                              └───────────┬──────────────┘
            ┌───────────────┬────────────┼─────────────┬────────────────┐
            ▼               ▼            ▼              ▼                ▼
     ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐
     │   Auth     │ │  Project   │ │   Deploy   │ │   Worker   │ │ AI Engine  │
     │  (:3001)   │ │  (:3002)   │ │  (:3003)   │ │  (:3004)   │ │  (:3006)   │
     └─────┬──────┘ └─────┬──────┘ └─────┬──────┘ └─────┬──────┘ └─────┬──────┘
           │              │              │              │              │
           ▼              ▼              ▼              ▼              ▼
     ┌──────────────────────────────────────────────────────────────────────┐
     │  PostgreSQL (RLS)   │   NATS JetStream   │   Redis   │   (Vault*)    │
     └──────────────────────────────────────────────────────────────────────┘

   Observability:  Prometheus (metrics)  •  Loki + Promtail (logs)
   Delivery:       GitHub Actions (CI) → GHCR → ArgoCD (CD) → Kubernetes
```

### Self-Healing & Deploy Flow

```
git push
   │
   ▼
GitHub Actions ──► test ──► Trivy scan ──► build 6 images ──► push to GHCR
   │
   ▼
ArgoCD (watches Git) ──► sync manifests ──► pull GHCR images ──► deploy to k8s
   │
   ▼
AI Engine (every 30s):
   scrape Prometheus  ──►  detect anomaly (error rate + p95 latency)
        │
        ├─► recall past resolution from AI Memory
        ├─► scale UP  (replica +1, up to MAX)
        │       └─► still unhealthy at MAX? ──► rollout restart (fresh pods)
        ├─► record outcome to AI Memory  (learn)
        └─► stable for a while? ──► scale DOWN (replica -1, down to MIN)
```

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, TanStack React Query (server state), Zustand (client state), react-markdown + remark-gfm + react-syntax-highlighter (report rendering), lucide-react (icons) |
| **Backend** | NestJS 10, TypeScript, Fastify (gateway), Express (services) |
| **Monorepo** | npm workspaces (`apps/*`, `services/*`, `packages/*`), `concurrently` for combined dev |
| **Database** | PostgreSQL 16, Prisma ORM (`@prisma/adapter-pg`), Row-Level Security — centralized in `packages/database` |
| **Messaging / Cache** | NATS JetStream, Redis 7 |
| **Auth** | JWT (access + refresh), bcrypt, rate limiting (`@nestjs/throttler`) |
| **AI Engine** | `@nestjs/schedule` (cron), `@kubernetes/client-node`, Prometheus query API |
| **Orchestration** | Kubernetes (k3s locally), HPA v2 |
| **Ingress / TLS** | Traefik (k3s built-in), cert-manager |
| **CI/CD** | GitHub Actions, GHCR, Trivy |
| **GitOps** | ArgoCD |
| **Observability** | Prometheus, `@willsoto/nestjs-prometheus` + `prom-client`, Loki, Promtail, Grafana, Tempo |
| **Testing / Chaos** | k6 (load), `kubectl delete pod` / Chaos Mesh (chaos) |
| **Docs** | `@nestjs/swagger` (OpenAPI) |

---

## Repository Layout

> **Monorepo (npm workspaces):** `apps/*` (frontend), `services/*` (backend microservices), `packages/*` (shared code). The root `package.json` orchestrates all three.

```
dechaosbox/
├── .github/
│   └── workflows/
│       └── deploy.yml                  # CI/CD: test → Trivy → build → GHCR push
├── apps/
│   └── web/                            # :3005 — Next.js 16 + React 19 web dashboard
│       └── src/
│           ├── app/
│           │   ├── layout.tsx          # root layout (App Router)
│           │   ├── page.tsx            # main page
│           │   └── providers.tsx       # React Query + client providers
│           ├── components/
│           │   └── ApiStatus.tsx       # live API-health indicator (polls every 30s)
│           └── lib/
│               └── api.ts              # typed API client (talks to the gateway)
├── packages/
│   └── database/                       # shared Prisma schema + client (db:push/generate/studio)
├── services/
│   ├── api-gateway/                    # :3000 — Fastify, routing, rate-limit, metrics
│   ├── auth-service/                   # :3001 — JWT login/register
│   ├── project-service/                # :3002 — projects (uses RLS via withRLS)
│   ├── deploy-service/                 # :3003 — deployments (RLS), rollback endpoint
│   ├── worker-service/                 # :3004 — async jobs over NATS
│   └── ai-engine/                      # :3006 — anomaly detection + self-healing + memory
│       └── src/
│           ├── detector/anomaly-detector.service.ts   # multi-metric detection
│           ├── healer/healer.service.ts               # scale up/down + rollback escalation
│           ├── healer/k8s.service.ts                  # k8s API (scale, rollout restart)
│           ├── memory/memory.service.ts               # AI Memory (pattern learning)
│           ├── fusion/  rca/  grounding/  risk/  safety/   # research layer (Layer 2)
│           └── prisma/prisma.service.ts               # DB access (pool)
├── infra/
│   ├── kubernetes/
│   │   ├── api-gateway/ auth-service/ ... ai-engine/   # deployments + services + HPA
│   │   ├── postgres/ redis/ nats/ prometheus/         # infra manifests
│   │   ├── observability/
│   │   │   ├── loki.yaml                              # Loki (single-binary)
│   │   │   └── promtail.yaml                          # Promtail DaemonSet (log shipper)
│   │   ├── cert-manager/ (ClusterIssuers)             # selfsigned + letsencrypt-prod
│   │   └── ingress/ (dechaosbox-ingress, Certificate)
│   └── scripts/
│       ├── backup-db.sh                # automated pg_dump + 7-day retention
│       ├── unseal-vault.sh             # (if using Vault)
│       └── ...
├── tests/
│   └── load/
│       └── health-load.js              # k6 load test
└── docker-compose.yml                  # local dev stack
```

---

## Prerequisites

Install the following before you start:

| Tool | Version | Purpose |
|---|---|---|
| **Node.js** | 20.x or 22.x LTS | building/running services |
| **Docker** + Docker Compose | latest | local dev stack, image builds |
| **kubectl** | latest | talking to the cluster |
| **k3s** (or any Kubernetes) | latest | local orchestration (ships with Traefik) |
| **Git** | latest | source control |
| **argocd** CLI | v3.x | GitOps control (optional but recommended) |
| **k6** | v2.x | load testing |

> **k3s note:** k3s ships with a built-in **Traefik** ingress controller — you do **not** need NGINX or Helm.

Verify:

```bash
node --version          # v20.x / v22.x
docker --version
kubectl get nodes        # cluster Ready
argocd version --client
k6 version
```

---

## Configuration & Secrets

> **Never commit real secrets.** All sensitive values live in a `.env` file (gitignored), a Kubernetes `Secret` (`dechaosbox-secrets`), or HashiCorp Vault. The repository only contains **placeholders**. This includes the LLM API key — the `dechaosbox-llm` secret holds `MISTRAL_API_KEY` and must never be committed.

### `.env.example`

```env
# Database
DATABASE_URL=postgresql://<DB_USER>:<DB_PASSWORD>@postgres:5432/dechaosbox

# Auth (generate with: openssl rand -base64 48)
JWT_SECRET=<your-access-secret>
JWT_REFRESH_SECRET=<your-refresh-secret>

# Messaging
NATS_URL=nats://nats:4222

# AI Engine
PROMETHEUS_URL=http://prometheus:9090
AI_HUMAN_APPROVAL=false          # true = require human approval for non-critical heals
# FORCE_ANOMALY=<service>         # TEST ONLY — forces an anomaly for a demo

# LLM (research layer) — stored as the dechaosbox-llm k8s Secret, never committed
LLM_PROVIDER=mistral
MISTRAL_API_KEY=<your-mistral-key>
MISTRAL_MODEL=mistral-small-latest

# Observability
GF_SECURITY_ADMIN_PASSWORD=<grafana-admin-password>   # Grafana admin login

# Secrets manager (if using Vault)
VAULT_TOKEN=<vault-root-token>
VAULT_ADDR=http://vault:8200
```

### Kubernetes Secret

The cluster reads secrets from a `Secret` named `dechaosbox-secrets` (and the LLM
key from `dechaosbox-llm`). Create them once (values are examples — use your own):

```bash
kubectl create secret generic dechaosbox-secrets -n production \
  --from-literal=DATABASE_URL='postgresql://USER:PASSWORD@postgres:5432/dechaosbox' \
  --from-literal=JWT_SECRET='...' \
  --from-literal=JWT_REFRESH_SECRET='...'

kubectl create secret generic dechaosbox-llm -n production \
  --from-literal=MISTRAL_API_KEY='...' \
  --from-literal=MISTRAL_MODEL='mistral-small-latest' \
  --from-literal=LLM_PROVIDER='mistral'
```

### GHCR pull secret (for private images)

```bash
# Paste the token securely (do NOT type it on the same line):
read -s GHTOKEN          # press Enter, then paste the PAT, then Enter
echo "Token length: ${#GHTOKEN}"   # sanity check (don't echo the token itself)

kubectl create secret docker-registry ghcr-secret \
  --docker-server=ghcr.io \
  --docker-username=<your-github-username> \
  --docker-password="$GHTOKEN" \
  -n production

unset GHTOKEN            # clear it from the shell
```

> The PAT needs scopes: `repo`, `write:packages` (and `read:packages`).

---

## Quick Start (Local Docker)

For local development without Kubernetes:

```bash
# 1. Clone
git clone git@github.com:<your-username>/dechaosbox.git
cd dechaosbox

# 2. Install all workspaces (apps + services + packages) from the root
npm install

# 3. Configure
cp .env.example .env        # then fill in real values

# 4. Bring up the infra + backend stack
docker compose up -d

# 5. Set up the database (shared package)
npm run db:generate          # generate the Prisma client
npm run db:push              # apply the schema

# 6. Run the web dashboard + gateway together (root dev script)
npm run dev                  # concurrently: apps/web (:3005) + api-gateway (:3000)

# 7. Health check
curl http://localhost:3000/api/v1/health
# → {"status":"ok","service":"dechaosbox-api-gateway","version":"1.0.0",...}
# then open the dashboard at http://localhost:3005
```

**Service endpoints (local):**

| Service | URL | Notes |
|---|---|---|
| **Web Dashboard** | `http://localhost:3005` | **Next.js frontend** (`npm run dev` in `apps/web`) |
| API Gateway | `http://localhost:3000` | prefix `/api`, URI versioning `v1` |
| Auth | `http://localhost:3001` | `/api/v1` (login/register **only** here) |
| Project | `http://localhost:3002` | `/api/v1` |
| Deploy | `http://localhost:3003` | `/api/v1` |
| Worker | `http://localhost:3004` | `/api/v1` |
| AI Engine | `http://localhost:3006` | `/` |
| Metrics (any service) | `…/metrics` | Prometheus format |
| Swagger (any service) | `…/api/docs` | OpenAPI UI |

---

## Kubernetes Deployment

### Option 1 — Manual (first-time bootstrap)

```bash
# 1. Namespace
kubectl create namespace production

# 2. Secrets (see Configuration section above)
kubectl create secret generic dechaosbox-secrets -n production --from-literal=...
kubectl create secret docker-registry ghcr-secret -n production --docker-server=ghcr.io ...

# 3. Apply infra (DB, cache, bus, metrics)
kubectl apply -f infra/kubernetes/postgres/
kubectl apply -f infra/kubernetes/redis/
kubectl apply -f infra/kubernetes/nats/
kubectl apply -f infra/kubernetes/prometheus/

# 4. Apply services
kubectl apply -f infra/kubernetes/api-gateway/
kubectl apply -f infra/kubernetes/auth-service/
kubectl apply -f infra/kubernetes/project-service/
kubectl apply -f infra/kubernetes/deploy-service/
kubectl apply -f infra/kubernetes/worker-service/
kubectl apply -f infra/kubernetes/ai-engine/

# 5. Observability + ingress + TLS
kubectl apply -f infra/kubernetes/observability/
kubectl apply -f infra/kubernetes/ingress/

# 6. Verify
kubectl get pods -n production
```

### Option 2 — GitOps (recommended)

Let **ArgoCD** deploy everything from Git (see the [GitOps section](#gitops-with-argocd)). After ArgoCD is configured, you simply `git push` and the cluster converges automatically.

> **Images:** all six services use `ghcr.io/<owner-lowercase>/dechaosbox-<service>:latest` with `imagePullPolicy: Always` and `imagePullSecrets: [ghcr-secret]`. GHCR image names **must be lowercase**.

---

## CI/CD Pipeline

**File:** `.github/workflows/deploy.yml`

```
push to main
   │
   ├─ Job 1: test       → npm install → lint (non-blocking) → test (non-blocking)
   ├─ Job 2: security   → Trivy filesystem scan (CRITICAL/HIGH, non-blocking report)
   └─ Job 3: build      → needs [test, security], only on main
                         → matrix over 6 services
                         → docker build (context ./services/<svc>/)
                         → push to GHCR: :latest and :<git-sha>
```

Key points:

- Uses **`GITHUB_TOKEN`** for GHCR auth (no separate PAT needed for push).
- A **"Lowercase owner"** step converts the GitHub username to lowercase for GHCR tags.
- `fail-fast: false` so one service failing doesn't cancel the others.
- Lint and tests are **non-blocking** (`|| true`) so style issues don't block delivery; the build itself (TypeScript compile) **is** blocking — a real compile error stops the bad image from ever reaching the cluster.

> **Tip:** run `cd services/<svc> && npx tsc --noEmit` locally before pushing to catch TypeScript errors early. **Note:** `tsc` does **not** validate NestJS dependency injection — a missing provider compiles fine but crashes at runtime, so still check pod logs after deploy.

---

## GitOps with ArgoCD

### Install

```bash
kubectl create namespace argocd
kubectl apply -n argocd -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml
kubectl wait --for=condition=Ready pods --all -n argocd --timeout=300s

# Access the UI/API
kubectl port-forward svc/argocd-server -n argocd 8443:443 &

# Initial admin password
kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath="{.data.password}" | base64 -d
```

### Login & connect repo

```bash
argocd login localhost:8443 --username admin --password <pwd> --insecure

# Private repo needs auth (use read -s for the token)
argocd repo add https://github.com/<owner>/dechaosbox.git \
  --username <github-username> --password "$GHTOKEN"
```

### Create the application

```bash
argocd app create dechaosbox-production \
  --repo https://github.com/<owner>/dechaosbox.git \
  --path infra/kubernetes \
  --directory-recurse \
  --dest-server https://kubernetes.default.svc \
  --dest-namespace production \
  --sync-policy automated --self-heal --auto-prune

argocd app sync dechaosbox-production
argocd app get dechaosbox-production      # Sync Status: Synced | Health: Healthy
```

> **`--auto-prune` is ON:** removing a manifest from Git **removes it from the cluster** on next sync. Git is the single source of truth.

**Full delivery chain:**

```
git push → CI builds & pushes images to GHCR → ArgoCD syncs manifests → k8s pulls new images → pods roll
```

To deploy new code after a green CI run:

```bash
argocd app sync dechaosbox-production
kubectl rollout restart deployment <service> -n production   # pull the new :latest image
```

---

## TLS / SSL

TLS is handled by **cert-manager** + **Traefik** (k3s built-in).

### Install cert-manager

```bash
kubectl apply -f https://github.com/cert-manager/cert-manager/releases/download/v1.16.2/cert-manager.yaml
kubectl wait --for=condition=Ready pods --all -n cert-manager --timeout=120s
```

### Two ClusterIssuers

| Issuer | Use | Status |
|---|---|---|
| `selfsigned-issuer` | **local** (no domain needed) | Ready, active now |
| `letsencrypt-prod` | **production** (needs a real public domain) | created, activates with a real domain |

```yaml
# selfsigned (local)
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata: { name: selfsigned-issuer }
spec: { selfSigned: {} }
---
# Let's Encrypt (production — ready for a real domain)
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata: { name: letsencrypt-prod }
spec:
  acme:
    server: https://acme-v02.api.letsencrypt.org/directory
    email: <you@example.com>
    privateKeySecretRef: { name: letsencrypt-prod-key }
    solvers:
      - http01: { ingress: { class: traefik } }
```

### Local hostname mapping

```bash
echo "<your-vm-ip> dechaosbox.local" | sudo tee -a /etc/hosts
```

### Verify

```bash
curl -k https://dechaosbox.local/api/v1/health
# → HTTP/2 200, TLS 1.3, self-signed cert CN=dechaosbox.local
```

> **Migration to real HTTPS** is a 2-line change: swap `selfsigned-issuer` → `letsencrypt-prod` in the `Certificate`, and `dechaosbox.local` → your real domain in the `Ingress`. Everything else stays the same.

---

## Observability

### Metrics — Prometheus

Every service exposes Prometheus metrics at `/metrics`:

- `http_requests_total{method,route,status}` — request counter
- `http_request_duration_seconds_bucket{...}` — latency histogram (used by the AI Engine for p95)

Prometheus runs in-cluster and scrapes all 5 app services every 5s.

```bash
kubectl port-forward svc/prometheus 9090:9090 -n production
# open http://localhost:9090
```

### Logs — Loki + Promtail

- **Loki** (single-binary) stores logs centrally.
- **Promtail** runs as a **DaemonSet** and tails every pod's logs from `/var/log/pods/*/*/*.log`, parses the containerd CRI format, labels by `namespace / pod / container`, and ships to Loki.

```bash
# Query logs from Loki
kubectl port-forward svc/loki 3100:3100 -n production

# available labels
curl -s "http://localhost:3100/loki/api/v1/labels"
# → ["container","filename","job","namespace","pod","stream"]

# recent logs from the production namespace
END=$(date +%s)000000000
START=$(date -d '10 minutes ago' +%s)000000000
curl -s -G "http://localhost:3100/loki/api/v1/query_range" \
  --data-urlencode 'query={namespace="production"}' \
  --data-urlencode "start=$START" \
  --data-urlencode "end=$END" \
  --data-urlencode 'limit=10'
```

### Dashboards — Grafana

**Grafana** visualizes everything: metrics from Prometheus, logs from Loki, and traces from Tempo. It runs in the local **Docker Compose** observability stack.

#### Access

| Item | Value |
|---|---|
| URL | `http://localhost:3100` |
| Login | `admin` / `<GRAFANA_ADMIN_PASSWORD>` |

> Set the admin password via the `GF_SECURITY_ADMIN_PASSWORD` env var (in `.env` / compose), never hard-code it. After first login, manage additional users under **Administration → Users**.

#### Data sources

Connect the backends under **Connections → Data sources**:

| Data source | URL | Purpose |
|---|---|---|
| **Prometheus** | `http://prometheus:9090` | metrics (request rate, latency, errors, CPU/mem) |
| **Loki** | `http://loki:3100` | logs (searchable by service / level) |
| **Tempo** | `http://tempo:3200` | distributed traces |

Click **Save & Test** on each — a green check means it's wired up.

#### Import dashboards

**Dashboards → New → Import**, then enter a dashboard ID and select the Prometheus data source:

| Dashboard | Grafana.com ID | Shows |
|---|---|---|
| **NestJS / Node.js app metrics** | `14244` | per-service HTTP request rate, p95/p99 latency, error rate, event-loop lag |
| **Node Exporter Full** | `1860` | host/node CPU, memory, disk, network |

#### Suggested custom panels

```promql
# Requests per second, per service
sum(rate(http_requests_total[1m])) by (job)

# p95 latency, per service
histogram_quantile(0.95, sum(rate(http_request_duration_seconds_bucket[5m])) by (le, job))

# Error rate (5xx), per service
sum(rate(http_requests_total{status=~"5.."}[5m])) by (job)
  / sum(rate(http_requests_total[5m])) by (job)

# Login / auth traffic (filter the auth-service route)
sum(rate(http_requests_total{job="auth-service", route=~"/api/v1/auth/.*"}[5m])) by (route, status)
```

#### Bringing up the observability stack

```bash
cd ~/Desktop/dechaosbox
docker compose up -d
sleep 10
docker compose ps        # confirm grafana, prometheus, loki are Up
# then open http://localhost:3100
```

> **Note on the current architecture:** the application services run on **Kubernetes**, while this Grafana stack runs in **Docker Compose**. In-cluster, **Prometheus + Loki + Promtail** already run on Kubernetes. For a fully unified view, point this Docker Grafana at the in-cluster Prometheus/Loki, or add a Grafana Deployment to the cluster.

---

## Frontend — Web Dashboard (`apps/web`)

A lightweight **Next.js 16 (App Router) + React 19** web dashboard, written in
TypeScript and styled with Tailwind CSS 4. It runs on port **3005** and talks to
the platform through the API Gateway.

### Stack

| Concern | Library |
|---|---|
| Framework | Next.js 16 (App Router), React 19 |
| Server state / data fetching | TanStack React Query (polling, caching) |
| Client state | Zustand |
| Report rendering | `react-markdown` + `remark-gfm` + `react-syntax-highlighter` |
| Icons | `lucide-react` |
| Styling | Tailwind CSS 4 |

### What it does

- **Typed API client.** `src/lib/api.ts` centralizes all backend calls through the
  gateway with a single typed client, attaching the JWT from local storage
  automatically. It covers `health`, `auth` (login, current-user), `projects`
  (list, create), and `deployments` (trigger, rollback, status) — so the UI has a
  complete, typed surface onto the platform's core operations.
- **Live platform status.** The `ApiStatus` component polls the gateway's health
  endpoint every 30 seconds via React Query and shows a live *Checking / Online /
  Offline* indicator — so the dashboard reflects the real state of the backend
  without a manual refresh.
- **AI report / chat rendering.** The Markdown + syntax-highlighting stack
  (`react-markdown`, `remark-gfm`, `react-syntax-highlighter`) renders AI/RCA
  output — incident summaries and code/metric snippets — as formatted, readable
  reports rather than raw text.
- **State.** React Query handles server state (caching, 30s polling); Zustand holds
  lightweight client state.

> **Scope, stated honestly:** the API client is complete (auth, projects,
> deployments, health), but the web app is intentionally a thin operator surface,
> not the core of the project — the platform's substance is the backend and the
> research layer, and the dashboard exists to drive and observe them. The
> confirmed live UI feature is the health indicator; the auth/projects/deployment
> operations are wired in the client and the Markdown stack is in place for
> rendering AI reports.

### Run it

```bash
# from the repo root (installs all workspaces)
npm install

# dev — dashboard + gateway together
npm run dev                       # apps/web on http://localhost:3005

# or just the web app
npm run dev --workspace=apps/web  # http://localhost:3005

# production build
npm run build --workspace=apps/web
npm run start --workspace=apps/web
```

---

## The AI Engine

The crown jewel. The AI Engine (`services/ai-engine`) runs a cron job **every 30 seconds** that scans all services and acts autonomously.

### 1. Detection — multi-metric (`anomaly-detector.service.ts`)

Pulls two signals from Prometheus and compares each against an **EWMA-smoothed baseline**:

| Signal | Query (per service) | Trigger |
|---|---|---|
| **Error rate** | `sum(rate(http_requests_total{status=~"5.."}[5m])) / sum(rate(http_requests_total[5m]))` | `> 3× baseline` **and** `> 5%` |
| **p95 latency** | `histogram_quantile(0.95, sum(rate(http_request_duration_seconds_bucket[5m])) by (le))` | `> 1s` **and** `> 2× baseline` |

Either signal raises an `Anomaly` (`HIGH_ERROR_RATE` or `HIGH_LATENCY`) with a severity and confidence.

### 2. Healing — escalation (`healer.service.ts`)

```
anomaly detected
   │
   ├─ recall best past resolution from AI Memory
   ├─ cooldown check (120s) + optional human-approval gate
   ├─ scale UP  (current + 1, capped at MAX_REPLICAS = 6)
   │     └─ already at MAX but still unhealthy?
   │           └─ escalate → rollout restart (fresh pods, 10-min cooldown)
   └─ record outcome to AI Memory

when a service is stable for ~2 min (4 healthy scans):
   └─ scale DOWN (current - 1, floored at MIN_REPLICAS = 2)
        with flapping safety: 5-min scale-down cooldown + no down-scale right after an up-scale
```

### 3. Kubernetes actions (`k8s.service.ts`)

- `scaleDeployment(name, replicas)` — patches the deployment scale subresource
- `getReplicas(name)` — reads current replica count
- `rolloutRestart(name)` — patches a template annotation to force fresh pods (equivalent to `kubectl rollout restart`)

### 4. AI Memory — learning (`memory.service.ts`)

Stores every action and its outcome in the `ai_memory` table and recalls the best past resolution.

| Column | Meaning |
|---|---|
| `pattern` | anomaly signature, e.g. `project-service:scale_up` |
| `resolution` | action taken, e.g. `scale_up` |
| `successRate` | rolling success ratio (0–1) |
| `usageCount` | times this pattern was acted on |

- **`record(pattern, resolution, success)`** — upserts; updates rolling `successRate` + `usageCount`.
- **`recall(pattern)`** — returns the highest-success resolution (only if `successRate > 0.5`).

> The AI Engine needs `DATABASE_URL` (from `dechaosbox-secrets`) and `serviceAccountName: ai-engine-sa` (RBAC to scale/patch deployments and read pods).

---

## Database Backup & Restore

**Script:** `infra/scripts/backup-db.sh`

```bash
bash infra/scripts/backup-db.sh
```

What it does:
1. Finds the running `postgres` pod.
2. Runs `pg_dump` of the `dechaosbox` database.
3. Saves a gzipped dump to `~/dechaosbox-backups/dechaosbox_<timestamp>.sql.gz`.
4. Deletes backups older than **7 days**.

Restore (into a fresh DB):

```bash
POD=$(kubectl get pods -n production -l app=postgres -o jsonpath='{.items[0].metadata.name}')
zcat ~/dechaosbox-backups/dechaosbox_<timestamp>.sql.gz | \
  kubectl exec -i -n production "$POD" -- psql -U <DB_USER> -d dechaosbox
```

> **Automate it:** add `infra/scripts/backup-db.sh` to a daily cron (host crontab or a Kubernetes `CronJob`).

---

## API Documentation (Swagger)

Every service serves interactive OpenAPI docs at **`/api/docs`**.

```bash
kubectl port-forward svc/auth-service 3001:80 -n production
# open http://localhost:3001/api/docs
```

> The path is `/api/docs` (not `/api/v1/api/docs`).

---

## Testing — The Complete Playbook

### 0. Health & sanity

```bash
kubectl get pods -n production                 # all Running
curl -k https://dechaosbox.local/api/v1/health # 200 OK over TLS
```

### 1. Unit / integration tests

```bash
cd services/<service>
npm test
```

### 2. Load test (k6) — proves HPA autoscaling

```bash
# terminal 1 — watch autoscaling live
watch -n 3 'kubectl get hpa -n production; echo ---; kubectl get pods -l app=api-gateway --no-headers | wc -l'

# terminal 2 — generate load
k6 run --insecure-skip-tls-verify tests/load/health-load.js
```

**Expected:** `api-gateway` HPA scales replicas **up** under load and **down** after.

> **k6 + HTTP/2 quirk:** k6's `check` may report failures even when the server returns `200` (an HTTP/2 timing artifact). Confirm with `--http-debug=full`. The HPA scaling is the real proof.

### 3. Chaos test — proves Kubernetes self-healing

```bash
VICTIM=$(kubectl get pods -l app=worker-service -n production -o jsonpath='{.items[0].metadata.name}')
kubectl delete pod "$VICTIM" -n production --grace-period=0 --force
kubectl get pods -l app=worker-service -n production
```

**Expected:** the deployment controller immediately creates a fresh pod.

### 4. AI self-healing test — proves anomaly → scale + learning

```bash
kubectl set env deployment/ai-engine FORCE_ANOMALY=project-service -n production
sleep 50
POD=$(kubectl get pods -n production -l app=ai-engine --field-selector=status.phase=Running -o jsonpath='{.items[0].metadata.name}')
kubectl logs "$POD" -n production | grep -iE "anomaly|scaling|memory|learned" | tail -8
kubectl set env deployment/ai-engine FORCE_ANOMALY- -n production   # cleanup
kubectl scale deployment project-service --replicas=2 -n production
```

### 5. Research-layer test — grounding catches a hallucination

```bash
POD=$(kubectl get pods -n production -l app=ai-engine --field-selector=status.phase=Running -o jsonpath='{.items[0].metadata.name}')
# A fabricated errorRate=99% claim on a healthy service is REJECTED by grounding:
kubectl exec -n production "$POD" -- node -e '
const { PrometheusClient } = require("./dist/fusion/prometheus.client");
const { GroundingService } = require("./dist/grounding/grounding.service");
(async () => {
  const g = new GroundingService(new PrometheusClient());
  const r = await g.verify({ numericClaims: [{ metric: "errorRate", claimedValue: 0.99, unit: "ratio" }] },
                           "auth-service", Math.floor(Date.now()/1000));
  console.log("grounded:", r.grounded, "(should be false — hallucination caught)");
})();
'
```

**Expected:** `grounded: false` — the fabricated claim is rejected against live metrics.

### 6. Full GitOps round-trip

```bash
git commit -am "test: gitops round trip" && git push origin main
argocd app sync dechaosbox-production
argocd app get dechaosbox-production    # Synced + Healthy
```

---

## Operations Cheat-Sheet

### Kubernetes operations

```bash
# --- Cluster status ---
kubectl get pods -n production
kubectl get pods -n production | grep -v Running        # show only problem pods
kubectl get hpa -n production
free -h                                                 # node memory

# --- Logs ---
kubectl logs -l app=<service> -n production --tail=50
kubectl logs <pod> -n production --previous             # crashed container's logs

# --- Scale manually ---
kubectl scale deployment <service> --replicas=2 -n production

# --- Restart a service (pull latest image) ---
kubectl rollout restart deployment <service> -n production

# --- Set research pipeline mode ---
kubectl set env deployment/ai-engine PIPELINE_MODE=dechaosbox -n production   # or rulebased | pure_llm

# --- ArgoCD ---
kubectl port-forward svc/argocd-server -n argocd 8443:443 &
argocd app sync dechaosbox-production

# --- Backup ---
bash infra/scripts/backup-db.sh
```

---

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `ImagePullBackOff` | wrong/missing GHCR pull secret, or image name has uppercase | recreate `ghcr-secret`; ensure image is `ghcr.io/<owner-lowercase>/...` |
| GHCR push fails: *"repository name must be lowercase"* | GitHub username has capitals | lowercase the owner in CI (the "Lowercase owner" step) |
| Pod `CrashLoopBackOff` right after adding a feature | NestJS **DI** error (provider not registered in a module) — `tsc` does **not** catch this | add the missing `providers: [...]` entry; check `kubectl logs <pod>` for `UnknownDependenciesException` |
| CI build fails: *"Property 'X' does not exist"* | a whole-file rewrite deleted a custom method (e.g. `withRLS`) | restore from `git show HEAD~1:<path>` and merge; **always `grep` for custom methods before rewriting a file** |
| Prisma client missing at runtime | Dockerfile didn't run `npx prisma generate` / didn't copy `.prisma` | add `RUN npx prisma generate` in the builder stage and copy `@prisma` + `.prisma` to the production stage |
| RCA returns empty `numericClaims` | provider field-name mismatch (`value` vs `claimedValue`) | normalize both in the RCA parser: `c.claimedValue ?? c.value` |
| Grounding rejects a *true* claim | ε too tight, or the metric is noisy | widen ε per-metric, or drop a structurally-noisy metric from grounding (see the false-positive discussion in the research notes) |
| `letsencrypt-prod` issuer `READY: False` | no public domain (expected locally) | use `selfsigned-issuer` locally; switch with a real domain |
| Promtail running but Loki has no logs | wrong `__path__` / missing CRI parse stage | use `static_configs` with `__path__: /var/log/pods/*/*/*.log` and a `pipeline_stages: [{cri: {}}]` |
| k6 reports ~98% failed but server is fine | HTTP/2 + self-signed check-timing quirk | verify with `--http-debug=full`; trust the real `200 OK` responses |
| Chaos Mesh controller CrashLoop, `AllInjected` stuck False | expiring webhook TLS cert on a long-lived cluster | `helm upgrade chaos-mesh chaos-mesh/chaos-mesh --version 2.6.3 --reuse-values` (re-runs the cert job) — do NOT delete the secret by hand |

> **Editing tip:** prefer Python `str.replace()` over `sed` for editing YAML/TS — `sed` can fail silently. Never paste multi-line heredocs into `zsh` with non-ASCII characters; write a `/tmp/*.py` file instead.

---

## Production Hardening Checklist

- [x] **Prisma connection pool** (`max=10`, idle + connect timeouts)
- [x] **Centralized logging** (Promtail → Loki)
- [x] **Dashboards** (Grafana — metrics + logs + traces)
- [x] **API documentation** (Swagger on all services)
- [x] **Config validation** (required env checked at startup; fail-fast)
- [x] **Global exception filter** (consistent JSON, no stack-trace leaks)
- [x] **Automated DB backup** (`pg_dump`, 7-day retention)
- [x] **AI scale-down** (recover replicas when calm, flapping-safe)
- [x] **Multi-metric detection** (error rate + p95 latency)
- [x] **Rollback escalation** (rollout restart when scale is exhausted)
- [x] **AI Memory** (pattern learning in `ai_memory`)
- [x] **TLS** (cert-manager + Traefik; self-signed local, Let's Encrypt-ready)
- [x] **Security scanning** (Trivy in CI)
- [x] **GitOps** (ArgoCD auto-sync + self-heal + auto-prune)
- [x] **Secrets** out of Git (k8s Secret / Vault / `.env`)
- [x] **RBAC** for the AI Engine (`ai-engine-sa`)
- [x] **Research layer** (grounding + risk gate + hard-block + escalation)

---

## Roadmap

These require a **real domain** (~$10–15/yr) and a **public cloud VM**:

- [ ] Point a real domain's DNS at the cloud cluster; switch to `letsencrypt-prod` (browser-trusted HTTPS)
- [ ] **Cloudflare** in front: WAF, DDoS protection, CDN, rate limiting
- [ ] OpenTelemetry distributed tracing (Tempo) for full multi-modal observability
- [ ] Chaos Mesh for scheduled, automated fault-injection experiments
- [ ] Kubecost for per-namespace cloud cost monitoring
- [ ] Multi-region disaster recovery
- [ ] **Research:** per-metric grounding tolerance + a false-positive audit harness; DeathStarBench as a third evaluation domain on 32 GB+ hardware

> **Why migration is easy:** every service already uses GHCR images and ArgoCD GitOps, so the cloud cluster just syncs the same repo. The platform is **migration-ready by design**.

---

## License

MIT — see [LICENSE](LICENSE).

---

<div align="center">

**dechaosbox** — *it detects, it heals, it learns — and it verifies before it acts.*

Built with NestJS · Kubernetes · ArgoCD · Prometheus · Loki

</div>
