# GaonPulse AWS build summary

GaonPulse connects clinic appointments, lab results, medicines and ANM home visits in one patient record for a rural primary care block. Each of the four apps has its own sign-in. The hackathon build uses fictional patient records.

## Live apps

The prototype runs in `us-east-1` on a Free Tier–eligible `t3.small` EC2 instance.

| App | Live entry point |
| --- | --- |
| GaonPulse Care (patient and family) | [Open Care](https://34.194.196.60) |
| GaonPulse Field (ANM) | [Open Field](https://34.194.196.60/anm) |
| GaonPulse Clinic (doctor) | [Open Clinic](https://34.194.196.60/doctor) |
| GaonPulse Lab | [Open Lab](https://34.194.196.60/lab) |

## AWS services and their purpose

| AWS service | Role in the build |
| --- | --- |
| Amazon EC2 | Runs the four apps, the shared API and the HTTPS reverse proxy on one Linux instance. IMDSv2 is required. |
| Amazon EBS | Keeps the SQLite record database, its backups and the HTTPS certificates on an encrypted 16 GiB `gp3` volume. |
| Amazon Bedrock | Amazon Nova Lite (`amazon.nova-lite-v1:0`) writes the doctor's record brief from one authorized patient's retrieved clinic notes, lab results, medicines and home visits. Every claim must cite those records, and daily requests are capped. When Bedrock is unavailable, the doctor still gets the matching records. |
| Amazon Polly | The neural Hindi and Indian-English voice "Kajal" reads each patient's medicines, results and next appointment aloud, for patients who find reading hard. The server writes the sentences from fixed templates using only that patient's record, caches audio and caps daily use. |
| AWS Systems Manager | Deploys new releases and runs maintenance commands without an inbound SSH port. |
| AWS IAM | The instance role can read only its release object, invoke only the selected Bedrock model, and synthesize speech with Polly. |
| Amazon S3 | Holds the private release archive used to initialize the instance at launch. |
| AWS CloudFormation | Defines the instance, encrypted disk, stable IP address, security group (ports 80 and 443 only) and instance role (`deploy/aws.yaml`). |

## Why this design

- **One small instance.** A block's PHC, CHC and sub-centres generate a few thousand records a month, which SQLite on EBS handles easily within the Free Tier.
- **Light pages for weak networks.** The 3D art is SVG and CSS, not a 3D library, so the apps load quickly on low-cost phones.
- **Built for India's languages.** The whole interface works in five languages, and Polly speaks Hindi for patients who cannot read comfortably.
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
| Doctor's record brief with Bedrock | The integration and instance permissions are in place. Bedrock currently returns `Operation not allowed` for every model because the new AWS account is awaiting Bedrock enablement, which AWS Support enables through a free Account and billing request. Until then, the doctor gets the matching cited records. [AWS Bedrock troubleshooting](https://repost.aws/knowledge-center/bedrock-invokemodel-api-error) |

Techfest requires the live AWS prototype URL to remain accessible through Demo Day. [Campus to Cloud Hackathon rules](https://techfest.org/competitions/aws)
