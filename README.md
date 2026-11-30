# CareBrief

CareBrief connects clinic appointments, lab results, medicines and home visits for a rural primary care block through four apps. Each app has its own sign-in and works on the same patient record within that role's permissions.

| App | Entry point | What it does |
| --- | --- | --- |
| CareBrief Patient | `/` | Patients book visits, tick off medicine doses, see results compared with the usual range, carry a QR health card and see who opened their record. Family members can book on a patient's behalf. |
| CareBrief Field | `/anm` | ANMs plan the day's home visits, record readings with a live danger-sign check, note medicine adherence, register patients and book or check in clinic visits. |
| CareBrief Clinic | `/doctor` | Doctors run the OPD queue, see critical results and danger signs first, review results, prescribe, order tests, assign home visits and ask the record brief (Amazon Bedrock). |
| CareBrief Lab | `/lab` | Lab staff record samples with sample IDs, publish results with automatic flags, confirm critical values and print reports. |

All four apps work in English, हिन्दी, मराठी, বাংলা and தமிழ் (switch from the sidebar or the sign-in screen). Patients can also listen to their medicines, results and next visit in Hindi or English, voiced by Amazon Polly.

All patient data in this repository is fictional.

## Demo accounts

`SEED_SAMPLE_DATA=true` creates a fictional block (3 villages, 3 sub-centres, a PHC and a CHC, 24 patients) and these sign-in accounts:

| App | Account ID | Person |
| --- | --- | --- |
| Care (patient) | `patient1001` | Shanti Devi |
| Care (family) | `family` | Asha Devi |
| Field | `anm` | Sunita Devi, Rampur |
| Clinic | `doctor` | Dr. Neha Sharma, Kalyanpur PHC |
| Lab | `lab` | Ravi Kumar, Kalyanpur CHC |

Accounts are created without passwords. The live demo's password is shared privately with the judges and is not stored in this repository.

## Run locally

Use Node.js 24 or newer.

```sh
npm ci
npm test
npm run build
npm start
```

Copy `.env.example` to `.env` before starting. The default SQLite file is `data/rural-care.sqlite`. Set a password for each account you want to use. This PowerShell example reads the password without echoing it or saving it in shell history.

```powershell
$carePassword = Read-Host 'New account password' -AsSecureString
[Net.NetworkCredential]::new('', $carePassword).Password | npm run account:password -- doctor
```

To set one password for several accounts without sending it to a server, hash it locally and import only the hashes:

```sh
npm run account:hash -- doctor anm < password.txt > hashes.json
npm run account:import < hashes.json
```

`npm run demo:reset` rebuilds the fictional records relative to today, so the OPD queue, results and home visits look current on demo day. Accounts and passwords are kept.

Open [the local app](http://127.0.0.1:8787). For development, run `npm run dev:api` and `npm run dev` in separate terminals. Run `npx playwright install chromium` once, then `npm run test:browser` to run the full five-role journey at laptop and phone sizes.

## Demo walkthrough

1. **Field → Home visits.** Open Ramesh Yadav's submitted visit: the blood pressure of 186/118 is flagged as a danger sign. Open Mohan Lal's due visit and type a reading of 182/112 to see the live warning.
2. **Clinic → Today's OPD.** The Needs attention panel lists critical lab values and danger signs first. Open Shanti Devi from the queue: the vitals strip shows her latest HbA1c, glucose and hemoglobin with flags. Use **Medicines** to prescribe, **Order test** to send an HbA1c order, and **Brief** to ask what changed.
3. **Lab → Worklist.** Record the sample (a sample ID is issued), enter the result and publish. A critical value asks the technician to confirm they re-checked it and informed the doctor.
4. **Clinic → Results.** Review the new result and mark it reviewed.
5. **Care.** Shanti taps **Listen in Hindi** to hear today's medicines. She sees her health card, her place in the queue, today's medicines to tick off, results against the usual range, and in **Privacy** every time staff opened her record.

## Security

- Passwords are hashed with scrypt (N=32768) and compared in constant time. Unknown accounts take the same time as wrong passwords.
- Sign-in is limited to 8 attempts per account and 30 per address in 15 minutes.
- Sessions are random 256-bit tokens stored only as hashes, in `HttpOnly`, `Secure`, `SameSite=Strict` cookies scoped to each app, and expire after 8 hours. Changing a password signs out every session.
- State-changing requests must carry the app header and are refused if the browser marks them cross-site.
- A strict Content-Security-Policy (no inline scripts or styles), HSTS, `X-Frame-Options: DENY`, `nosniff`, `no-referrer` and a restrictive Permissions-Policy are sent on every response. API responses are never cached.
- Every query is scoped to what the role may see: an ANM sees only their village, a doctor only their clinic's patients, a family member only booking details.
- Staff views and actions on a record are written to an access log the patient can read.
- One-time setup codes are 96-bit, single use, stored as hashes and expire after 24 hours.
- The record brief sends Bedrock only the selected patient's retrieved records, treats them as untrusted data, accepts only claims that cite those records, and is capped per day.
- `npm audit` reports no known vulnerabilities.

## Deploy on AWS

See the [AWS build summary](AWS-BUILD-SUMMARY.md) for the services and what each one does.

The demo runs on one Linux EC2 instance with Docker. Caddy serves HTTPS. SQLite and the proxy's certificates persist on the instance's encrypted EBS disk. `deploy/aws.yaml` provisions the instance, a stable IPv4 address, the security group and the instance role.

1. Check the AWS Free Tier account's credits and expiry. Attach an EC2 instance role allowed to call `bedrock:InvokeModel` for the chosen model, require IMDSv2, and use a metadata hop limit of 2 for containers.
2. Allow inbound TCP 80 and 443 only. Use Systems Manager instead of SSH.
3. Build the image from this repository and start it with `SEED_SAMPLE_DATA=true`, `COOKIE_SECURE=true`, `TRUST_PROXY=1`, `AWS_REGION` and `BEDROCK_MODEL_ID`.
4. Import password hashes with `node server/import-credentials.js` inside the app container.

When Bedrock is unavailable, the brief falls back to an open-source model on the same instance: run `ghcr.io/ggml-org/llama.cpp:server` with a GGUF model (the demo uses Qwen3 1.7B Q4_K_M) on the app's Docker network and set `LOCAL_MODEL_URL`, `LOCAL_MODEL_LABEL` and `WARM_BRIEFS=true`. With neither model available, the doctor still sees the ranked source records. The default daily cap is 80 model requests per app instance (`BEDROCK_DAILY_LIMIT`).

[EC2 Free Tier](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html) · [EC2 instance metadata options](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-options.html) · [Bedrock model regions](https://docs.aws.amazon.com/bedrock/latest/userguide/models-region-compatibility.html)
