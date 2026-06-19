<div align="center">

#  dechaosbox

### AI-Powered, Self-Healing & Self-Learning DevOps Platform

*An autonomous platform that detects anomalies, heals itself, and learns from every action — built on Kubernetes with a full CI/CD + GitOps pipeline.*

*Now extended with a **novel hybrid LLM-augmented deterministic remediation framework** — evidence fusion, grounded LLM root-cause analysis, risk-gated autonomy, and dual-domain evaluation.*

[![CI/CD](https://img.shields.io/badge/CI%2FCD-GitHub%20Actions-2088FF?logo=githubactions&logoColor=white)]()
[![GitOps](https://img.shields.io/badge/GitOps-ArgoCD-EF7B4D?logo=argo&logoColor=white)]()
[![Kubernetes](https://img.shields.io/badge/Orchestration-Kubernetes-326CE5?logo=kubernetes&logoColor=white)]()
[![Observability](https://img.shields.io/badge/Observability-Prometheus%20%2B%20Loki-E6522C?logo=prometheus&logoColor=white)]()
[![License](https://img.shields.io/badge/License-MIT-green.svg)]()
[![Version](https://img.shields.io/badge/version-1.0.0-blue.svg)]()
[![Research](https://img.shields.io/badge/Research-Hybrid%20LLM%20Remediation-8A2BE2)]()
[![Grounding](https://img.shields.io/badge/Novelty-Dual--Verification%20Grounding-FF6B6B)]()
[![Dual Domain](https://img.shields.io/badge/Evaluation-Dual--Domain-00B8A9)]()

</div>

---

# 🧠 Research Layer — Hybrid LLM Remediation Framework

## Two layers in one system

dechaosbox has grown from a self-healing platform into a **research framework** with two cooperating layers:

**Layer 1 — Production platform (the original system).** Detects anomalies from live metrics, heals by scaling / restarting, and learns outcomes in AI Memory. This is the platform described throughout the original README sections below.

**Layer 2 — Hybrid LLM remediation framework (the research contribution).** A safety-gated pipeline that turns raw telemetry into *verified, risk-assessed* remediation decisions. Its three novel contributions are:

| # | Contribution | What it does |
|---|---|---|
| 1 | **Dual-Verification Grounding Check** (primary novelty) | Every numeric claim the LLM makes (e.g. "error rate is 35%") is re-verified against raw Prometheus via canonical PromQL. If a claim deviates beyond ε = ±10%, the report is rejected and escalated — turning subjective "is the LLM hallucinating?" into a deterministic, measurable check. |
| 2 | **Risk Scoring + Blast-Radius Gate** | A four-term, interpretable risk score `R = α(1−C) + βB + γ(1−H) + δ(1−A)` over confidence (C), BFS-computed blast radius (B), historical success (H) and self-consistency agreement (A). Auto-execute only when `R ≤ θ`; a HARD_BLOCK set (ROLLBACK_DEPLOY, DELETE_USER_DATA, RBAC_CHANGE) never auto-executes regardless of confidence. |
| 3 | **Adaptive θ (threshold self-tuning)** | The system earns autonomy: θ rises when the rolling false-positive rate stays low and falls otherwise, clamped to [0.15, 0.50]. Frozen for controlled experiments via a kill switch. |

A **SHADOW_MODE** runs the full pipeline and proposes actions without executing them, for safe validation before granting autonomy.

---

## The remediation pipeline

```
anomaly
   │
   ▼
Evidence Fusion ──► merges metrics (Prometheus) + logs (Loki) + traces (Tempo)
   │                 into one EvidenceBundle
   ▼
LLM Root-Cause Analysis ──► k=5 self-consistency over an LLM (Cloudflare Llama-3.3-70B),
   │                         majority-vote category + aggregated confidence + numeric claims
   ▼
Grounding Check ──► re-verify each numeric claim against canonical PromQL (ε = ±10%)
   │                 ungrounded → escalate
   ▼
Risk Assessment ──► R = α(1−C) + βB + γ(1−H) + δ(1−A); BFS blast radius; HARD_BLOCK
   │                 R ≤ θ and grounded and not shadow → auto-execute, else escalate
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
| `rca/` | LLM client (Cloudflare/GigaChat/OpenRouter/Ollama failover) + k=5 self-consistency RCA |
| `grounding/` | Dual-verification grounding check (PromQL re-verification of numeric claims) |
| `risk/` | Dependency graph + BFS blast radius, historical success, four-term risk scorer, HARD_BLOCK |
| `safety/` | Adaptive θ, the remediation orchestrator, SHADOW_MODE, the two baselines, and the experiment controller |

---

## Evaluation framework

The research is evaluated by comparing **three pipelines** under identical fault conditions, switchable by `PIPELINE_MODE`:

| Pipeline | Decision logic |
|---|---|
| `rulebased` | Classic Alertmanager-style fixed thresholds → fixed action. No LLM. |
| `pure_llm` | Same LLM RCA, executes whatever the LLM says — no grounding, no risk gate. |
| `dechaosbox` | Full hybrid: grounding + risk gate + adaptive θ. |

All three share the same anomaly detector, k8s executor, and 90s recovery probe — they differ only in decision logic, for a fair comparison. An `ExperimentController` exposes `POST /experiment/trigger` so an experiment harness can drive runs and thread a `runId` into every audit row.

### Two evaluation domains (generalization)

| Domain | System | Metric convention |
|---|---|---|
| 1 | dechaosbox platform (6 services, DevOps/control-plane) | `http_requests_total` |
| 2 | Weaveworks Sock Shop (e-commerce benchmark) | `request_duration_seconds` |

The fusion layer adapts its PromQL per domain, so one pipeline covers both. DeathStarBench is deferred to future work (requires 32 GB+ RAM); a complete deployment + fault-injection guide is released for reproducibility on adequate hardware.

### LLM provider stack

Run-level failover across free providers (model fixed per experiment to avoid a confounded variable):

| Provider | Role |
|---|---|
| Cloudflare Workers AI (Llama-3.3-70B) | primary |
| GigaChat | secondary |
| OpenRouter (gpt-oss-120b) | fallback |
| Ollama (qwen2.5) | local fallback |

### Responsible deployment

- **Comprehensive audit trails** — every decision records R, C, B, H, A, θ, agreement, and grounding results.
- **Hard-blocked permissions** — sensitive actions never auto-execute regardless of confidence.
- **Built-in recovery** — 90s post-action Prometheus probe; failed outcomes lower H (self-correcting).
- **Risk-stratified oversight** — adaptive θ routes low-risk grounded incidents to autonomy, escalates the rest; SHADOW_MODE recommended for initial rollout.

---


> The sections below document **Layer 1**, the production self-healing platform. The research layer above (**Layer 2**) builds on top of it.


##  What is dechaosbox?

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

##  Key Features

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

##  Architecture

```
                              ┌──────────────────────────┐
   Browser / CLI / curl  ───► │  Traefik Ingress (TLS)   │  https://dechaosbox.local
                              └───────────┬──────────────┘
                                          ▼
                              ┌──────────────────────────┐
                              │   API Gateway (:3000)     │  auth, rate-limit, routing, versioning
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
     │  PostgreSQL (RLS)   │   NATS JetStream   │   Redis   │   (Vault*)      │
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

##  Tech Stack

| Layer | Technology |
|---|---|
| **Backend** | NestJS 10, TypeScript, Fastify (gateway), Express (services) |
| **Database** | PostgreSQL 16, Prisma 7 ORM (`@prisma/adapter-pg`), Row-Level Security |
| **Messaging / Cache** | NATS JetStream, Redis 7 |
| **Auth** | JWT (access + refresh), bcrypt, rate limiting (`@nestjs/throttler`) |
| **AI Engine** | `@nestjs/schedule` (cron), `@kubernetes/client-node`, Prometheus query API |
| **Orchestration** | Kubernetes (k3s locally), HPA v2 |
| **Ingress / TLS** | Traefik (k3s built-in), cert-manager |
| **CI/CD** | GitHub Actions, GHCR, Trivy |
| **GitOps** | ArgoCD |
| **Observability** | Prometheus, `@willsoto/nestjs-prometheus` + `prom-client`, Loki, Promtail, Grafana, Tempo (Day 61+) |
| **Testing / Chaos** | k6 (load), `kubectl delete pod` / Chaos Mesh (chaos) |
| **Docs** | `@nestjs/swagger` (OpenAPI) |

---

##  Repository Layout

```
dechaosbox/
├── .github/
│   └── workflows/
│       └── deploy.yml                  # CI/CD: test → Trivy → build → GHCR push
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

##  Prerequisites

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

##  Configuration & Secrets

>  **Never commit real secrets.** All sensitive values live in a `.env` file (gitignored), a Kubernetes `Secret` (`dechaosbox-secrets`), or HashiCorp Vault. The repository only contains **placeholders**.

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

# Observability
GF_SECURITY_ADMIN_PASSWORD=<grafana-admin-password>   # Grafana admin login

# Secrets manager (if using Vault)
VAULT_TOKEN=<vault-root-token>
VAULT_ADDR=http://vault:8200
```

### Kubernetes Secret

The cluster reads secrets from a `Secret` named `dechaosbox-secrets`. Create it once (values are examples — use your own):

```bash
kubectl create secret generic dechaosbox-secrets -n production \
  --from-literal=DATABASE_URL='postgresql://USER:PASSWORD@postgres:5432/dechaosbox' \
  --from-literal=JWT_SECRET='...' \
  --from-literal=JWT_REFRESH_SECRET='...'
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

##  Quick Start (Local Docker)

For local development without Kubernetes:

```bash
# 1. Clone
git clone git@github.com:<your-username>/dechaosbox.git
cd dechaosbox

# 2. Configure
cp .env.example .env        # then fill in real values

# 3. Bring up the full stack
docker compose up -d

# 4. Run database migrations
cd services/auth-service && npx prisma migrate deploy && cd ../..

# 5. Health check
curl http://localhost:3000/api/v1/health
# → {"status":"ok","service":"dechaosbox-api-gateway","version":"1.0.0",...}
```

**Service endpoints (local):**

| Service | URL | Notes |
|---|---|---|
| API Gateway | `http://localhost:3000` | prefix `/api`, URI versioning `v1` |
| Auth | `http://localhost:3001` | `/api/v1` (login/register **only** here) |
| Project | `http://localhost:3002` | `/api/v1` |
| Deploy | `http://localhost:3003` | `/api/v1` |
| Worker | `http://localhost:3004` | `/api/v1` |
| AI Engine | `http://localhost:3006` | `/` |
| Metrics (any service) | `…/metrics` | Prometheus format |
| Swagger (any service) | `…/api/docs` | OpenAPI UI |

---

##  Kubernetes Deployment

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

Let **ArgoCD** deploy everything from Git (see the [GitOps section](#-gitops-with-argocd)). After ArgoCD is configured, you simply `git push` and the cluster converges automatically.

> **Images:** all six services use `ghcr.io/<owner-lowercase>/dechaosbox-<service>:latest` with `imagePullPolicy: Always` and `imagePullSecrets: [ghcr-secret]`. GHCR image names **must be lowercase**.

---

##  CI/CD Pipeline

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

>  **Tip:** run `cd services/<svc> && npx tsc --noEmit` locally before pushing to catch TypeScript errors early. **Note:** `tsc` does **not** validate NestJS dependency injection — a missing provider compiles fine but crashes at runtime, so still check pod logs after deploy.

---

##  GitOps with ArgoCD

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

##  TLS / SSL

TLS is handled by **cert-manager** + **Traefik** (k3s built-in).

### Install cert-manager

```bash
kubectl apply -f https://github.com/cert-manager/cert-manager/releases/download/v1.16.2/cert-manager.yaml
kubectl wait --for=condition=Ready pods --all -n cert-manager --timeout=120s
```

### Two ClusterIssuers

| Issuer | Use | Status |
|---|---|---|
| `selfsigned-issuer` | **local** (no domain needed) | ✅ Ready, active now |
| `letsencrypt-prod` | **production** (needs a real public domain) | created, activates on Day 61 |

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

> **Day 61 migration to real HTTPS** is a 2-line change: swap `selfsigned-issuer` → `letsencrypt-prod` in the `Certificate`, and `dechaosbox.local` → your real domain in the `Ingress`. Everything else stays the same.

---

##  Observability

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

**Grafana** is the single pane of glass that visualizes everything: metrics from Prometheus, logs from Loki, and traces from Tempo. It runs in the local **Docker Compose** observability stack.

#### Access

| Item | Value |
|---|---|
| URL | `http://localhost:3100` |
| Login | `admin` / `<GRAFANA_ADMIN_PASSWORD>` |

>  Set the admin password via the `GF_SECURITY_ADMIN_PASSWORD` env var (in `.env` / compose), never hard-code it. After first login, manage additional users under **Administration → Users** (each gets their own user ID and role: Admin / Editor / Viewer).

#### Data sources

After logging in, connect the backends under **Connections → Data sources**:

| Data source | URL | Purpose |
|---|---|---|
| **Prometheus** | `http://prometheus:9090` | metrics (request rate, latency, errors, CPU/mem) |
| **Loki** | `http://loki:3100` | logs (searchable by service / level) |
| **Tempo** | `http://tempo:3200` | distributed traces (Day 61+) |

Click **Save & Test** on each — a green check means it's wired up.

#### Import dashboards

**Dashboards → New → Import**, then enter a dashboard ID and select the Prometheus data source:

| Dashboard | Grafana.com ID | Shows |
|---|---|---|
| **NestJS / Node.js app metrics** | `14244` | per-service HTTP request rate, p95/p99 latency, error rate, event-loop lag |
| **Node Exporter Full** | `1860` | host/node CPU, memory, disk, network |

> These IDs are imported directly from [grafana.com/dashboards](https://grafana.com/grafana/dashboards/). You can also build custom panels on top of the platform's own metrics — e.g. `http_requests_total`, `http_request_duration_seconds_bucket` (exposed by every service at `/metrics`).

#### Suggested custom panels

Because every service exports its own metrics, you can build panels such as:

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

> The auth panel above tracks login/register traffic and per-route status codes — handy for spotting failed-login spikes (potential brute-force) at a glance.

#### Bringing up the observability stack

The Grafana + Prometheus + Loki + Tempo stack lives in Docker Compose:

```bash
cd ~/Desktop/dechaosbox
docker compose up -d
sleep 10
docker compose ps        # confirm grafana, prometheus, loki are Up

# then open http://localhost:3100
```

> **Note on the current architecture:** the application services run on **Kubernetes**, while this Grafana stack runs in **Docker Compose** (from the Day 36–40 build). In-cluster, **Prometheus + Loki + Promtail** already run on Kubernetes (see above). For a fully unified view you can either point this Docker Grafana at the in-cluster Prometheus/Loki, or add a Grafana Deployment to the cluster — planned for the Day 61 migration.

---

##  The AI Engine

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

##  Database Backup & Restore

**Script:** `infra/scripts/backup-db.sh`

```bash
bash infra/scripts/backup-db.sh
```

What it does:
1. Finds the running `postgres` pod.
2. Runs `pg_dump` of the `dechaosbox` database.
3. Saves a gzipped dump to `~/dechaosbox-backups/dechaosbox_<timestamp>.sql.gz`.
4. Deletes backups older than **7 days**.

Verify a backup contains your tables:

```bash
zcat ~/dechaosbox-backups/dechaosbox_*.sql.gz | grep "CREATE TABLE"
# → ai_memory, audit_logs, chat_messages, deployments, organizations,
#   project_envs, projects, users
```

Restore (into a fresh DB):

```bash
POD=$(kubectl get pods -n production -l app=postgres -o jsonpath='{.items[0].metadata.name}')
zcat ~/dechaosbox-backups/dechaosbox_<timestamp>.sql.gz | \
  kubectl exec -i -n production "$POD" -- psql -U <DB_USER> -d dechaosbox
```

> **Automate it:** add `infra/scripts/backup-db.sh` to a daily cron (host crontab or a Kubernetes `CronJob`).

---

##  API Documentation (Swagger)

Every service serves interactive OpenAPI docs at **`/api/docs`**.

```bash
# port-forward a service, then open the docs
kubectl port-forward svc/auth-service 3001:80 -n production
# open http://localhost:3001/api/docs
```

| Service | Docs URL (after port-forward) |
|---|---|
| API Gateway | `http://localhost:3000/api/docs` |
| Auth | `http://localhost:3001/api/docs` |
| Project | `http://localhost:3002/api/docs` |
| Deploy | `http://localhost:3003/api/docs` |
| Worker | `http://localhost:3004/api/docs` |

> The path is `/api/docs` (not `/api/v1/api/docs`).

---

##  Testing — The Complete Playbook

This is the section to run end-to-end and confirm **every** capability works.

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

**Install k6 (binary method — most reliable on Kali/Debian):**

```bash
cd /tmp
VER=$(curl -s https://api.github.com/repos/grafana/k6/releases/latest | grep '"tag_name"' | cut -d'"' -f4)
curl -sSL "https://github.com/grafana/k6/releases/download/$VER/k6-$VER-linux-amd64.tar.gz" -o k6.tar.gz
tar xzf k6.tar.gz
sudo install k6-*/k6 /usr/local/bin/k6
k6 version
```

**Test script — `tests/load/health-load.js`:**

```javascript
import http from 'k6/http';
import { check } from 'k6';

export const options = {
  insecureSkipTLSVerify: true,         // accept the self-signed cert (global option)
  stages: [
    { duration: '30s', target: 50 },
    { duration: '1m',  target: 100 },
    { duration: '30s', target: 0 },
  ],
};

export default function () {
  const res = http.get('https://dechaosbox.local/api/v1/health');
  check(res, { 'status 200': (r) => r.status === 200 });
}
```

**Run it, and watch HPA scale in a second terminal:**

```bash
# terminal 1 — watch autoscaling live
watch -n 3 'kubectl get hpa -n production; echo ---; kubectl get pods -l app=api-gateway --no-headers | wc -l'

# terminal 2 — generate load
k6 run --insecure-skip-tls-verify tests/load/health-load.js
```

 **Expected:** `api-gateway` HPA scales replicas **up** under load (2 → up to 10) and **down** after.

>  **k6 + HTTP/2 quirk:** k6's `check` may report failures even when the server returns `200` (an HTTP/2 timing artifact). Confirm with `--http-debug=full` — you'll see real `HTTP/2 200 OK` responses. The HPA scaling is the real proof the test worked.

### 3. Chaos test — proves Kubernetes self-healing

```bash
# Kill a pod and watch Kubernetes recreate it
kubectl get pods -l app=worker-service -n production
VICTIM=$(kubectl get pods -l app=worker-service -n production -o jsonpath='{.items[0].metadata.name}')
kubectl delete pod "$VICTIM" -n production --grace-period=0 --force

# within ~8-15s a replacement pod appears and reaches Running
kubectl get pods -l app=worker-service -n production
```

 **Expected:** the deployment controller immediately creates a fresh pod to restore the desired replica count.

### 4. AI self-healing test — proves anomaly → scale + learning

The AI Engine has a **test-only** environment override, `FORCE_ANOMALY`, to trigger a controlled anomaly.

```bash
# 1. Force an anomaly on a service
kubectl set env deployment/ai-engine FORCE_ANOMALY=project-service -n production

# 2. Wait ~50s, then watch the AI react
sleep 50
POD=$(kubectl get pods -n production -l app=ai-engine --field-selector=status.phase=Running -o jsonpath='{.items[0].metadata.name}')
kubectl logs "$POD" -n production | grep -iE "anomaly|scaling|memory|learned" | tail -8
```

 **Expected log sequence:**

```
 FORCE_ANOMALY active for project-service (test mode)
 Anomaly: project-service [HIGH] errorRate=50.0% confidence=0.90
 Auto-healing: scaling project-service 2 → 3
 Memory learned: project-service:scale_up -> scale_up (new)
```

**Confirm the AI wrote to its memory:**

```bash
PG=$(kubectl get pods -n production -l app=postgres -o jsonpath='{.items[0].metadata.name}')
kubectl exec -n production "$PG" -- \
  psql -U <DB_USER> -d dechaosbox \
  -c 'SELECT pattern, resolution, "successRate", "usageCount" FROM ai_memory;'
```

 **Expected row:** `project-service:scale_up | scale_up | 1 | 1`

**Always clean up after the test:**

```bash
kubectl set env deployment/ai-engine FORCE_ANOMALY- -n production
kubectl scale deployment project-service --replicas=2 -n production
```

### 5. Exception filter test — proves consistent error format

```bash
kubectl port-forward svc/auth-service 3001:80 -n production
curl -s -X POST http://localhost:3001/api/v1/auth/login \
  -H "Content-Type: application/json" -d '{"bad":"data"}'
```

 **Expected:** a clean JSON error, no stack trace leaked:

```json
{"statusCode":400,"message":["property bad should not exist","email must be an email","password must be a string"],"timestamp":"...","path":"/api/v1/auth/login"}
```

### 6. Prisma connection pool — proves DB pooling

```bash
kubectl logs -l app=auth-service -n production --tail=20 | grep -i prisma
# → "Prisma connected (pool: max=10)"
```

### 7. Backup test

```bash
bash infra/scripts/backup-db.sh
ls -lh ~/dechaosbox-backups/
```

### 8. Full GitOps round-trip

```bash
# make a trivial change, commit, push
git commit -am "test: gitops round trip" && git push origin main
# watch GitHub Actions go green, then:
argocd app sync dechaosbox-production
argocd app get dechaosbox-production    # Synced + Healthy
```

### 9. Grafana dashboards — visual verification

```bash
# bring up the observability stack, then open Grafana
cd ~/Desktop/dechaosbox && docker compose up -d
# open http://localhost:3100  (admin / <GRAFANA_ADMIN_PASSWORD>)
```

 **Expected — in the imported NestJS dashboard (ID 14244):**
- request-rate panels move when you send traffic (`curl`/k6)
- latency (p95/p99) panels populate
- error-rate panels stay low when healthy, spike during a chaos/anomaly test

> Run the **k6 load test (§2)** and watch the request-rate + latency panels react live — a great visual companion to the HPA scaling you see in `kubectl`. During the **AI self-healing test (§4)** you'll see the error-rate panel spike, then recover as the AI scales the service.

---

##  Operations Cheat-Sheet

### Web interfaces (local stack)

| # | Interface | URL | Login |
|---|---|---|---|
| 1 | Frontend (Next.js) | `http://localhost:3005` | — |
| 2 | API Gateway — Swagger | `http://localhost:3000/api/docs` | — |
| 3 | **Grafana** (dashboards) | `http://localhost:3100` | `admin` / `<GRAFANA_ADMIN_PASSWORD>` |
| 4 | Prometheus (targets/metrics) | `http://localhost:9090` | — |
| 5 | Vault UI (secrets) | `http://localhost:8200/ui` | `<VAULT_TOKEN>` |
| 6 | Prisma Studio (database) | `http://localhost:5555` | — |
| 7 | cAdvisor (container metrics) | `http://localhost:8080` | — |

### Restart the full local stack (after a reboot)

```bash
cd ~/Desktop/dechaosbox
docker compose up -d
sleep 10
bash infra/scripts/unseal-vault.sh          # if using Vault
docker compose ps --format "table {{.Name}}\t{{.Status}}"
```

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

# --- Scale manually (e.g. to relieve memory pressure) ---
kubectl scale deployment <service> --replicas=2 -n production

# --- Restart a service (pull latest image) ---
kubectl rollout restart deployment <service> -n production

# --- Confirm which image a pod runs ---
kubectl get pods -l app=<service> -n production \
  -o jsonpath='{.items[0].spec.containers[0].image}'

# --- ArgoCD ---
kubectl port-forward svc/argocd-server -n argocd 8443:443 &
argocd app sync dechaosbox-production
argocd app get dechaosbox-production

# --- Backup ---
bash infra/scripts/backup-db.sh
```

---

##  Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `ImagePullBackOff` | wrong/missing GHCR pull secret, or image name has uppercase | recreate `ghcr-secret`; ensure image is `ghcr.io/<owner-lowercase>/...` |
| GHCR push fails: *"repository name must be lowercase"* | GitHub username has capitals | lowercase the owner in CI (the "Lowercase owner" step) |
| Pod `CrashLoopBackOff` right after adding a feature | NestJS **DI** error (provider not registered in `app.module.ts`) — `tsc` does **not** catch this | add the missing `providers: [...]` entry; check `kubectl logs <pod>` for `UnknownDependenciesException` |
| CI build fails: *"Property 'X' does not exist"* | a whole-file rewrite deleted a custom method (e.g. `withRLS`) | restore from `git show HEAD~1:<path>` and merge; **always `grep` for custom methods before rewriting a file** |
| Prisma client missing at runtime | Dockerfile didn't run `npx prisma generate` / didn't copy `.prisma` | add `RUN npx prisma generate` in the builder stage and copy `@prisma` + `.prisma` to the production stage |
| `letsencrypt-prod` issuer `READY: False` | no public domain (expected locally) | use `selfsigned-issuer` locally; switch on Day 61 with a real domain |
| Promtail running but Loki has no logs | wrong `__path__` / missing CRI parse stage | use `static_configs` with `__path__: /var/log/pods/*/*/*.log` and a `pipeline_stages: [{cri: {}}]` |
| k6 reports ~98% failed but server is fine | HTTP/2 + self-signed check-timing quirk | verify with `--http-debug=full`; trust the real `200 OK` responses |
| HPA over-scales to 10 pods on a small node | limited local RAM | `kubectl scale deployment api-gateway --replicas=2 -n production`, or lower HPA max |
| No internet inside the VM after reboot | VMware NAT service stopped | restart "VMware NAT Service" on the host / power-cycle the VM; check `resolv.conf` |
| `apt` install of k6 fails (keyring parse) | k6 apt repo key format issue on Kali | remove the repo and use the **binary** install method (see Testing §2) |

> **Editing tip:** prefer Python `str.replace()` over `sed` for editing YAML/TS — `sed` can fail silently on these files. And never paste multi-line heredocs into `zsh` with non-ASCII characters; write a `/tmp/*.py` file instead.

---

##  Production Hardening Checklist

- [x] **Prisma connection pool** (`max=10`, idle + connect timeouts)
- [x] **Centralized logging** (Promtail → Loki)
- [x] **Dashboards** (Grafana — metrics + logs + traces, imported NestJS/Node dashboards)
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

---

##  Roadmap

These require a **real domain** (~$10–15/yr) and a **public cloud VM**:

- [ ] Point a real domain's DNS at the cloud cluster
- [ ] Switch `Certificate`/`Ingress` from `selfsigned-issuer` → `letsencrypt-prod` (real, browser-trusted HTTPS)
- [ ] **Cloudflare** in front: WAF, DDoS protection, CDN, rate limiting
- [ ] OpenTelemetry distributed tracing (Tempo) for full multi-modal observability
- [ ] Chaos Mesh for scheduled, automated fault-injection experiments
- [ ] Kubecost for per-namespace cloud cost monitoring
- [ ] Multi-region disaster recovery

> **Why migration is easy:** every service already uses GHCR images and ArgoCD GitOps, so the cloud cluster just syncs the same repo. The platform is **migration-ready by design**.

---

##  License

MIT — see [LICENSE](LICENSE).

---

<div align="center">

**dechaosbox** — *it detects, it heals, it learns.* 

Built with NestJS · Kubernetes · ArgoCD · Prometheus · Loki

</div>
