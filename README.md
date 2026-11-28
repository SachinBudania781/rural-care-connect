# GaonPulse

GaonPulse connects clinic appointments, lab results, and home visits through four apps. Each app has its own sign-in and connects to the same patient records within the account's permissions.

| App | Entry point | Main tasks |
| --- | --- | --- |
| GaonPulse Care | `/` | Book visits and review appointments or results. Authorized family members can book on a patient's behalf. |
| GaonPulse Field | `/anm` | Book visits for patients, check in walk-ins, and record assigned home visits. |
| GaonPulse Clinic | `/doctor` | Manage the OPD queue, review records, and respond to ANM visits. |
| GaonPulse Lab | `/lab` | Publish ordered lab results to the patient record. |

Staff, villages, clinics, and the lab are configured in the database. Set `SEED_SAMPLE_DATA=true` to initialize a fictional block with a sub-centre, PHC, and CHC. Every account requires a password.

## Run locally

Use Node.js 24 or newer.

```sh
npm ci
npm test
npm run build
npm start
```

Copy `.env.example` to `.env` before starting the app. The default SQLite file is `data/rural-care.sqlite`. Set an initial password for each account you want to use. This PowerShell example reads the password without echoing it or saving it in shell history.

```powershell
$carePassword = Read-Host 'New account password' -AsSecureString
[Net.NetworkCredential]::new('', $carePassword).Password | npm run account:password -- doctor
```

Use distinct passwords for `patient`, `family`, `doctor`, `anm`, and `lab`. Family accounts sign in through the Patient option. The same command resets an account's password and signs out its current sessions.

Open [the local app](http://127.0.0.1:8787). For development, run `npm run dev:api` and `npm run dev` in separate terminals.

Run `npx playwright install chromium` once, then `npm run test:browser` to check the workflow at laptop and phone sizes. This uses a fresh in-memory database and does not call external services.

## Demo walkthrough

1. Open **ANM → Appointments**. Choose Shanti Devi and either book a future slot or check her in as a walk-in for the same-day demo.
2. Switch to **Doctor → Today’s OPD** and open Shanti's appointment. Save a clinic note, order an HbA1c test at the CHC lab, and assign a priority home visit. The home visit form also supports daily and twice-daily schedules.
3. Switch to **Lab → Worklist**, choose Shanti's test, and publish a fictional result. Check the **Patient → Records** trend or the doctor's history. The family workspace can book and see logistics, while clinical records stay in the patient workspace.
4. Return to **ANM → Home visits** and submit Shanti's observations. In **Doctor → Home reviews**, ask what has changed, open one of the dated source records, and send the ANM a next action.
5. Return to **ANM → Home visits** to acknowledge and complete the task.

An ANM can issue a one-time setup code after registering a patient. A signed-in patient can issue a separate family invitation or grant booking access to an existing family account. Both new account types use **Patient → Set up a patient or family account** to set their own password.

Use **Sign out** before switching accounts in one browser. Use separate browser profiles to keep multiple accounts open at the same time.

## Deploy on AWS

See the [AWS build summary](AWS-BUILD-SUMMARY.md) for the services and what each one does.

The demo runs on one Linux EC2 instance with Docker Engine and Compose v2. The instance serves HTTPS through Caddy. SQLite and the proxy's certificates persist in named Docker volumes on the instance's EBS disk.

For a new account without a hostname, `deploy/aws.yaml` provisions the EC2 instance and a stable IPv4 address. It expects a private S3 release archive containing a checkout and, optionally, an initialized `bootstrap/rural-care.sqlite`. Include the database only after setting unique passwords for the accounts. The archive must never contain plaintext passwords.

1. Check the AWS Free Tier account's remaining credits and expiry. Launch an eligible EC2 instance and attach an EC2 instance role permitted to call `bedrock:InvokeModel` for the chosen model. Check model availability in the account's region. When using containerized access to EC2 role credentials, require IMDSv2 and use a metadata response hop limit of 2.
2. Allow inbound TCP 80 and 443. Restrict any SSH access to the maintainer's IP. Point the demo hostname's DNS record at a stable public IP for the instance. Install Docker Engine and the Docker Compose plugin on the instance.
3. Copy this checkout onto the instance. If cloning the private repo, use an existing authorized GitHub session or a read-only deploy key. Copy `.env.example` to `.env` and set `APP_HOST` to the hostname, plus the account's `AWS_REGION` and `BEDROCK_MODEL_ID`. Start the stack.

```sh
docker compose up --build -d
docker compose ps
```

4. Initialize each account's password through the app container. This Bash example prompts without echoing the input.

```bash
read -rsp 'New doctor password: ' care_password
printf '%s' "$care_password" | docker compose exec -T app node server/provision.js doctor
unset care_password
```

Open the demo's HTTPS URL from a separate browser and check `/api/health`. Repeat an appointment and home review from a phone before submitting the URL. Keep the instance and its credits available through Demo Day.

The API retrieves recent and relevant records for the selected patient before calling Bedrock. When a model is unavailable, the doctor still sees ranked source records. The default daily cap is 80 model requests per app instance and can be set with `BEDROCK_DAILY_LIMIT`.

[EC2 Free Tier](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html) · [EC2 instance metadata options](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-options.html) · [Bedrock model regions](https://docs.aws.amazon.com/bedrock/latest/userguide/models-region-compatibility.html)
