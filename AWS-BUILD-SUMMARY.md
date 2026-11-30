# CareBrief AWS build summary

CareBrief connects clinic appointments, lab results, medicines and ANM home visits in one patient record for a rural primary care block. Each of the four apps has its own sign-in. The hackathon build uses fictional patient records.

## Live apps

The prototype runs in `us-east-1` on a Free Tier–eligible `m7i-flex.large` EC2 instance (2 vCPU, 8 GiB).

| App | Live entry point |
| --- | --- |
| CareBrief Patient (patient and family) | [Open Patient](https://34.194.196.60) |
| CareBrief Field (ANM) | [Open Field](https://34.194.196.60/anm) |
| CareBrief Clinic (doctor) | [Open Clinic](https://34.194.196.60/doctor) |
| CareBrief Lab | [Open Lab](https://34.194.196.60/lab) |

## AWS services and their purpose

| AWS service | Role in the build |
| --- | --- |
| Amazon EC2 | Runs the four apps, the shared API, the HTTPS reverse proxy and the fallback language model (Qwen3 1.7B served by llama.cpp, reachable only inside the instance) on one Linux instance. IMDSv2 is required. |
| Amazon EBS | Keeps the SQLite record database, its backups and the HTTPS certificates on an encrypted 16 GiB `gp3` volume. |
| Amazon Bedrock | Primary model for the doctor's record brief: Amazon Nova Lite (`amazon.nova-lite-v1:0`) summarizes one authorized patient's retrieved clinic notes, lab results, medicines and home visits. Every claim must cite those records, and daily requests are capped. If Bedrock refuses a request, the brief falls back to the open-source model on EC2 and retries Bedrock every 10 minutes. |
| Amazon Polly | The neural Hindi and Indian-English voice "Kajal" reads each patient's medicines, results and next appointment aloud, for patients who find reading hard. The server writes the sentences from fixed templates using only that patient's record, caches audio and caps daily use. |
| AWS Systems Manager | Deploys new releases and runs maintenance commands without an inbound SSH port. |
| AWS IAM | The instance role can read only its release object, invoke only the selected Bedrock model, and synthesize speech with Polly. |
| Amazon S3 | Holds the private release archive used to initialize the instance at launch. |
| AWS CloudFormation | Defines the instance, encrypted disk, stable IP address, security group (ports 80 and 443 only) and instance role (`deploy/aws.yaml`). |

## Why this design

- **One small instance.** A block's PHC, CHC and sub-centres generate a few thousand records a month, which SQLite on EBS handles easily within the Free Tier.
- **Light pages for weak networks.** The 3D art is SVG and CSS, not a 3D library, so the apps load quickly on low-cost phones.
- **Built for India's languages.** The whole interface works in five languages, and Polly speaks Hindi for patients who cannot read comfortably.
- **A model fallback, not a dead end.** Bedrock is the production path. Because AWS holds Bedrock on new accounts, the same cited-brief feature runs on a small open-source model inside the instance until access is granted, and the same citation check applies to both.
- **Bedrock only where it saves time.** The model summarizes one patient's record for a busy doctor. It never sees other patients and cannot add facts the records don't contain.

## Security

Passwords are scrypt hashes, and the demo password was hashed off the server, so it never reached AWS or GitHub. Sessions use `HttpOnly`, `Secure`, `SameSite=Strict` cookies that expire after 8 hours. Forged cross-site requests are refused, every response carries a strict Content-Security-Policy and HSTS, queries are scoped to each role, and patients can see every staff access to their record. Database backups are kept on the encrypted disk before each release.

## Deployment verification

| Check | Status |
| --- | --- |
| Four apps over public HTTPS | Passed. Trusted certificate, HTTP redirect and health endpoint verified on 28 Nov 2026. |
| Security headers and cross-site protection | Passed on the live site: CSP without inline code, HSTS, `X-Frame-Options: DENY`, `no-referrer`; a state-changing request without the app header returns 403. |
| Full journey (registration, family booking, OPD, prescription, lab sample and critical result, results review, home visit danger sign, record brief, access log) | Passed in automated browser tests at laptop and phone sizes, and in 14 API tests. |
| Dependency audit | `npm audit`: 0 vulnerabilities. |
| Doctor's record brief | Works on the live site with the open-source fallback (Qwen3 1.7B on EC2): a new question takes about 20–30 seconds; briefs for today's patients are prepared in the background and appear instantly. Bedrock is integrated with IAM in place, but AWS has not yet enabled it on this new account ("Operation not allowed"; access request auto-declined citing account history). The app switches to Nova Lite automatically once AWS enables it. |

Techfest requires the live AWS prototype URL to remain accessible through Demo Day. [Campus to Cloud Hackathon rules](https://techfest.org/competitions/aws)
