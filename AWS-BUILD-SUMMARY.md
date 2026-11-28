# Rural Care Connect AWS build summary

Rural Care Connect connects clinic appointments, lab results, and ANM home visits in one patient record. Patients, family members, doctors, ANMs, and lab staff sign in with their own accounts. The hackathon build uses fictional patient records.

## AWS services and their purpose

The live prototype runs in `us-east-1` on a Free Tier–eligible `t3.small` EC2 instance. The deployed application is release `ebff432`. [Open Rural Care Connect](https://34.194.196.60)

| AWS service | Role in the build |
| --- | --- |
| Amazon EC2 | Runs the four web workspaces, the API, and the HTTPS reverse proxy on one Linux instance. Keeping the API and frontends on one host gives the workspaces a single URL. |
| Amazon EBS | Keeps the SQLite record database and HTTPS certificates on an encrypted 16 GiB `gp3` volume across application restarts. |
| Amazon S3 | Holds the private release archive used to initialize the instance. The archive contains the application and an initialized database with password hashes. The instance role is scoped to that release object. |
| Amazon Bedrock | Configured with Amazon Nova Lite (`amazon.nova-lite-v1:0`) to write the doctor's history brief using records from one authorized patient. The integration limits daily model requests. While Bedrock invocation is restricted, the doctor can retrieve and open matching clinic notes, lab results, and ANM observations. |
| AWS CloudFormation | Defines the EC2 instance, encrypted disk, HTTPS network access, and the instance's permissions. |
| AWS IAM and Systems Manager | IAM grants the instance access to its release object and selected Bedrock model. Systems Manager provides a maintenance path without an inbound SSH port. |

## Deployment verification

| Check | Status |
| --- | --- |
| Password sign-in and role permissions | Passed over public HTTPS for patient, family, doctor, ANM, and lab accounts. The live app rejected a wrong password and denied the patient account access to the doctor’s brief. |
| Assisted booking, OPD consultation, lab result, home follow-up, and source links | Passed in desktop and mobile browser testing. |
| Public HTTPS endpoint and AWS Free Tier eligibility | Verified the trusted HTTPS certificate, HTTP redirect, health endpoint, active Free plan, and EC2 instance eligibility. |
| Doctor’s cited record search | Verified on AWS against fictional HbA1c results. Bedrock returned `Operation not allowed` on `Converse` and `InvokeModel`. AWS Support needs to review the account restriction before live model generation can be verified. [AWS Bedrock troubleshooting](https://repost.aws/knowledge-center/bedrock-invokemodel-api-error) |

Techfest requires the live AWS prototype URL to remain accessible through Demo Day. [Campus to Cloud Hackathon rules](https://techfest.org/competitions/aws)
