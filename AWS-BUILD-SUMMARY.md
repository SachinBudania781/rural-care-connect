# Rural Care Connect AWS build summary

Rural Care Connect connects clinic appointments, lab results, and ANM home visits in one patient record. Patients, family members, doctors, ANMs, and lab staff sign in with their own accounts. The hackathon build uses fictional patient records.

## AWS services and their purpose

The deployment is configured for one Free Tier–eligible EC2 instance. The instance type, AWS Region, and model will be recorded after validation in the deployment account.

| AWS service | Role in the build |
| --- | --- |
| Amazon EC2 | Runs the four web workspaces, the API, and the HTTPS reverse proxy on one Linux instance. Keeping the API and frontends on one host gives the workspaces a single URL. |
| Amazon EBS | Keeps the SQLite record database and HTTPS certificates on encrypted disk across application restarts. |
| Amazon S3 | Holds the private release archive used to initialize the instance. The archive contains the application and an initialized database with password hashes. The instance role is scoped to that release object. |
| Amazon Bedrock | Produces the doctor's history brief from relevant records retrieved for one authorized patient. The brief preserves dates and measurement units and links to the original clinic notes, lab results, and ANM observations. The integration sets a daily invocation limit for the application. |
| AWS CloudFormation | Defines the EC2 instance, encrypted disk, HTTPS network access, and the instance's permissions. |
| AWS IAM and Systems Manager | IAM grants the instance access to its release object and selected Bedrock model. Systems Manager provides a maintenance path without an inbound SSH port. |

## Deployment verification

| Check | Status |
| --- | --- |
| Password sign-in and role permissions | Passed locally, including rejection of wrong passwords and wrong workspace selection. |
| Assisted booking, OPD consultation, lab result, home follow-up, and source links | Passed in desktop and mobile browser testing. |
| Public HTTPS endpoint and AWS Free Tier eligibility | Pending AWS deployment. |
| Live Bedrock response with verifiable source links | Pending an authenticated call in the deployment account. The local browser test exercised the record search and source links. |

Record the verified HTTPS URL, AWS Region, EC2 type, Bedrock model, and release commit here after the live checks pass. Techfest requires the live AWS prototype URL to remain accessible through Demo Day. [Campus to Cloud Hackathon rules](https://techfest.org/competitions/aws)
