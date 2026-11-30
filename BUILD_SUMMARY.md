# CareBrief build summary

Sachin Budania and Karthik Patni, Indian Institute of Technology Bombay. Campus to Cloud Hackathon sponsored by AWS, Techfest 2026–27.

The formatted version of this summary is [docs/build-summary.pdf](docs/build-summary.pdf). The idea brief is [docs/idea-brief.pdf](docs/idea-brief.pdf).

CareBrief runs live on one Amazon EC2 instance in the AWS Free Tier, in `us-east-1`. Four apps are served over HTTPS from a single Node.js service, and the patient record is a SQLite database on an encrypted EBS volume. Amazon Polly reads medicines and results aloud in Hindi. Amazon Bedrock (Nova Lite) is wired in as the model for the doctor's record brief, through an IAM role that may call only that model. AWS has not yet enabled Bedrock on our new account, so the same brief runs on an open-source model, Qwen3 1.7B, inside the instance. It moves to Bedrock automatically once access opens. The whole stack is defined in one CloudFormation template and deployed through Systems Manager, so the server has no SSH port.

## Live apps

All four apps run on the same instance at <https://34.194.196.60>. Account IDs and the shared demo password are in `credentials.txt` in the submission folder, not in this repository. The server keeps only scrypt hashes of passwords.

| App | User | Address |
| --- | --- | --- |
| Field | ANM | <https://34.194.196.60/anm> |
| Clinic | Doctor | <https://34.194.196.60/doctor> |
| Lab | Lab technician | <https://34.194.196.60/lab> |
| Patient | Patient and family | <https://34.194.196.60/> |

The demo block holds fictional records: 24 patients in three villages, a PHC, a CHC lab, three sub-centres, and ten staff and family accounts.

## Architecture

```
Phones and PCs ──HTTPS 443──▶ Elastic IP, security group (80 and 443 only)
                               └─ EC2 m7i-flex.large, Docker
                                   ├─ Caddy: HTTPS, security headers
                                   ├─ App container: Node 24 API + four React apps ──▶ Amazon Bedrock (Nova Lite)
                                   │                                               ──▶ Amazon Polly (Kajal, Hindi)
                                   ├─ Model container: llama.cpp + Qwen3 1.7B (fallback, internal only)
                                   └─ Amazon EBS: encrypted gp3, SQLite record and backups
Deployment: CloudFormation provisions the stack; S3 holds the first-boot release; Systems Manager runs releases; IAM role grants only Bedrock model, Polly and the release object.
```

## AWS services and why

| Service | What it does in CareBrief | Why we chose it |
| --- | --- | --- |
| Amazon EC2 | Runs Caddy, the app and the fallback model in Docker on one `m7i-flex.large` (2 vCPU, 8 GiB), IMDSv2 required | Free Tier eligible; 8 GiB fits a small open-source model next to the app while Bedrock is unavailable |
| Amazon EBS | 16 GiB encrypted gp3 volume for the SQLite record, backups and HTTPS certificates | Data survives restarts and redeploys; encryption at rest with no code changes |
| Amazon Bedrock | Amazon Nova Lite writes the doctor's record brief from one patient's retrieved records | Managed model with no GPU to run; data stays in our AWS account; US$0.06 per million input tokens |
| Amazon Polly | Neural Hindi and Indian-English voice "Kajal" reads medicines, results and appointments | Natural Hindi speech for patients who find reading hard, with no voice model to host |
| AWS IAM | Instance role allowing one Bedrock model, Polly speech and one S3 object | No access keys on the server; a compromised app cannot reach other AWS resources |
| AWS Systems Manager | Runs release and maintenance commands on the instance | No SSH port or key to protect; every command is logged in AWS |
| Amazon S3 | Holds the private release archive the instance reads at launch | Simple, private first boot without opening the server |
| AWS CloudFormation | Defines the instance, volume, Elastic IP, security group and role in `deploy/aws.yaml` | The whole stack can be rebuilt in one step, in any region |

One instance is enough: a PHC area produces a few thousand records a month, which SQLite on EBS handles with room to spare, and one server is easier for a district team to run than a fleet of managed services.

## How we built it

We built CareBrief from 27 to 30 November 2026 in 15 commits. We started from the record: who may see and change each item, and how a patient moves from home visit to queue to lab and back. Then we built the four apps on one API, hardened security, deployed to AWS, and added languages, voice and the AI brief.

| Date | Work |
| --- | --- |
| 27 Nov | Record model, roles, booking, lab orders, home visits, first security pass |
| 28 Nov | EC2 deploy with CloudFormation; four apps and sign-ins; redesign; security hardening; five languages and Polly voice |
| 29 Nov | Bedrock fallback to Qwen3 1.7B on EC2; prepared briefs; larger Free Tier instance |
| 30 Nov | Renamed to CareBrief; brief quality and speed measured on the live server |

**Stack.** Node.js 24 with Express and the built-in `node:sqlite` driver in WAL mode. React apps built with Vite; the 3D look is SVG and CSS, so the first load is about 135 kB compressed and charts load only when opened. Fonts cover Latin, Devanagari, Bengali and Tamil, and all 448 screen texts are translated into Hindi, Marathi, Bengali and Tamil.

**Release process.** Each release is a Git commit. Through Systems Manager the instance downloads that commit, builds a new image, copies the database to a dated backup, swaps the app container and checks the health endpoint. If the check fails, the old container is restored.

| Part | Lines |
| --- | ---: |
| API, roles, access log (`server/app.js`) | 790 |
| Data model and demo block (`store.js`, `seed.js`) | 437 |
| Record brief and model fallback (`brief.js`) | 200 |
| Hindi and English voice (`speech.js`) | 110 |
| Clinical thresholds (`shared/clinical.js`) | 73 |
| Field and Patient apps (`people.jsx`) | 581 |
| Clinic and Lab apps (`clinician.jsx`) | 506 |
| Shared screens, sign-in, 3D art | 611 |
| Tests (API, clinical, brief, browser) | 774 |
| AWS template (`deploy/aws.yaml`) | 160 |

## The record brief

The doctor asks a question, by default "What changed since the last clinic visit?". The server collects only this patient's clinic notes, published lab results, submitted home visits and medicines, ranks them against the question and keeps the top ten. The model receives those excerpts as untrusted data and must answer in JSON: at most five claims, each with the IDs of the records it came from. For the on-server model the allowed IDs are fixed in a JSON schema. The server drops any claim without a valid ID and shows every cited record beside the brief.

Briefs are cached until the patient's records change, and those for today's queue and new home visits are prepared every 30 minutes. Bedrock is always tried first; if AWS refuses, the app uses the on-server model and tries Bedrock again after ten minutes. If neither model answers, the doctor still sees the ranked records.

Measured on the live instance on 30 November 2026, default question, every demo patient with records:

| Measure | Value |
| --- | ---: |
| Patients with records, brief written | 14 of 14 |
| Facts (claims) written | 65 |
| Facts citing only this patient's records | 65 of 65 |
| Numbers found in the cited record | 35 of 36 |
| Facts matching the cited record, checked by hand | 59 of 65 (91%) |
| …and also right about timing | 50 of 65 (77%) |
| First answer (Qwen3 1.7B): median, slowest | 21 s, 48 s |
| Repeated or prepared answer | under 1 ms |
| Hindi sentence from Amazon Polly, median of five | 0.2 s |

Of the six wrong facts, one took a value from a different record than the one it cited, two named the wrong kind of visit, one stated a "likely" diagnosis as certain, one moved a plan to the wrong visit, and one said nothing. The small model also often called a fact new when it came from the last visit itself. Each line shows its record and date beside it, and we will repeat the check on Nova Lite as soon as Bedrock opens.

## Security

| Risk | Control |
| --- | --- |
| Password theft | scrypt hashes; demo password never on GitHub or AWS |
| Guessing | 8 tries per account, 30 per address, per 15 minutes |
| Session theft | 256-bit tokens stored as hashes; `HttpOnly`, `Secure`, `SameSite=Strict`; 8-hour expiry |
| Forged requests | App header required; cross-site requests refused |
| Injected scripts | Strict CSP with no inline code, HSTS, `X-Frame-Options: DENY` |
| Over-sharing | Every query scoped to the role, village or clinic |
| Silent access | Staff views logged and shown to the patient |
| Server access | No SSH; IMDSv2; least-privilege role; encrypted disk |
| Prompt injection | Records passed as data; only cited claims shown |

## Testing and results

Checked on 30 November 2026:

| Check | Result |
| --- | --- |
| API and workflow tests (`node --test`) | 16 of 16 pass |
| Browser journey for all five roles, laptop and phone, English, Hindi and Tamil | Pass |
| `npm audit` on production packages | 0 vulnerabilities |
| Live site: trusted HTTPS, HTTP redirect, security headers, 403 on a forged request | Pass |
| Health check after deploy | Pass |

## Cost

Monthly cost for one PHC area at `us-east-1` list prices, assuming 3,000 briefs and 500 spoken summaries. Free Tier credits cover this during a pilot. With Bedrock enabled, the model container goes away and a `t3.small` is enough.

| Item | Today (US$) | With Bedrock (US$) |
| --- | ---: | ---: |
| EC2 (`m7i-flex.large` / `t3.small`) | 69.90 | 15.18 |
| EBS, 16 GiB gp3 | 1.28 | 1.28 |
| Public IPv4 address | 3.65 | 3.65 |
| Polly, 100,000 characters | 1.60 | 1.60 |
| Bedrock Nova Lite, 3,000 briefs | – | 0.67 |
| **Total** | **76.43** | **22.38** |

## Limitations and next steps

All records are fictional, and the brief was checked on our demo block, not on real clinical notes. The on-server model gets about one fact in ten wrong and takes about 21 seconds for a new question, which is why briefs are prepared ahead and always shown with their sources. One instance has no standby, so a pilot would add automated EBS snapshots and a load balancer health check. Next we will enable Bedrock as soon as AWS allows it, add an offline mode for ANM phones, and link records to ABHA health IDs.

Techfest requires the live prototype URL to stay accessible through Demo Day.
