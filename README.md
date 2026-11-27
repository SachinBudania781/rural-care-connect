# Rural Care Connect

Four web workspaces for rural primary care. Patients and authorized family members can book clinic visits. ANMs can book on a patient's behalf, check in walk-ins, and record assigned home visits. Doctors can manage the clinic queue, review visit history, and send follow-up instructions. Lab staff can publish ordered results to the patient record.

The demo starts with a fictional block containing a sub-centre, PHC, and CHC. Staff, villages, clinics, and the lab are configured in the database. Demo sign-in is open and all seeded patient records are fictional.

## Run locally

Use Node.js 24 or newer.

```sh
npm ci
npm test
npm run build
npm start
```

Open [the local app](http://127.0.0.1:8787). For development, run `npm run dev:api` and `npm run dev` in separate terminals. Copy `.env.example` to `.env` to set optional configuration. The default SQLite file is `data/rural-care.sqlite`.

## Demo walkthrough

1. Open **ANM → Appointments**. Choose Shanti Devi and either book a future slot or check her in as a walk-in for the same-day demo.
2. Switch to **Doctor → Today’s OPD** and open Shanti's appointment. Save a clinic note, order an HbA1c test at the CHC lab, and assign a priority home visit. The home visit form also supports daily and twice-daily schedules.
3. Switch to **Lab → Worklist**, choose Shanti's test, and publish a fictional result. Check the **Patient → Records** trend or the doctor's history. The family workspace can book and see logistics, while clinical records stay in the patient workspace.
4. Return to **ANM → Home visits** and submit Shanti's observations. In **Doctor → Home reviews**, ask what has changed, open one of the dated source records, and send the ANM a next action.
5. Return to **ANM → Home visits** to acknowledge and complete the task.

Use **Switch workspace** to change roles in one browser. To keep roles open at the same time, use separate browser profiles.

## Deploy on AWS

The demo runs on one Linux EC2 instance with Docker Engine and Compose v2. The instance serves HTTPS through Caddy. SQLite and the proxy's certificates persist in named Docker volumes on the instance's EBS disk.

1. Check the AWS Free Tier account's remaining credits and expiry. Launch an eligible EC2 instance and attach an EC2 instance role permitted to call `bedrock:InvokeModel` for the chosen model. Check model availability in the account's region. When using containerized access to EC2 role credentials, require IMDSv2 and use a metadata response hop limit of 2.
2. Allow inbound TCP 80 and 443. Restrict any SSH access to the maintainer's IP. Point the demo hostname's DNS record at a stable public IP for the instance. Install Docker Engine and the Docker Compose plugin on the instance.
3. Copy this checkout onto the instance. If cloning the private repo, use an existing authorized GitHub session or a read-only deploy key. Copy `.env.example` to `.env` and set `DEMO_HOST` to the hostname, plus the account's `AWS_REGION` and `BEDROCK_MODEL_ID`. Start the stack.

```sh
docker compose up --build -d
docker compose ps
```

Open the demo's HTTPS URL from a separate browser and check `/api/health`. Repeat an appointment and home review from a phone before submitting the URL. Keep the instance and its credits available through Demo Day.

The API retrieves recent and relevant records for the selected patient before calling Bedrock. When a model is unavailable, the doctor still sees ranked source records. The default daily cap is 80 model requests per app instance and can be set with `BEDROCK_DAILY_LIMIT`.

[EC2 Free Tier](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html) · [EC2 instance metadata options](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-options.html) · [Bedrock model regions](https://docs.aws.amazon.com/bedrock/latest/userguide/models-region-compatibility.html)
