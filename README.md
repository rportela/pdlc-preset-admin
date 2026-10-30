# PDLC Preset Admin

Local preparation for PDLC-66. No GitHub or Google Cloud resources have been queried or created yet.

## Target

- GitHub repository: `rportela/pdlc-preset-admin` (public, standard GitHub-hosted Actions runners)
- Google Cloud project: `portela-dev`
- Region: `southamerica-east1` (Sao Paulo)
- Cloud Run service: request-based billing, minimum instances `0`, maximum instances `1`
- Shared bucket: `gs://portela-dev-pdlc-presets` (private; shared by Admin and Enterprise presets)
- Shared Artifact Registry Docker repository: `pdlc-presets` in `southamerica-east1`
- Runtime service account: `pdlc-preset-admin-run@portela-dev.iam.gserviceaccount.com`
- Deploy service account: `pdlc-preset-admin-deploy@portela-dev.iam.gserviceaccount.com`
- Workload Identity Federation: reuse pool `github` and provider `github-actions`; restrict trust to `rportela/pdlc-preset-admin`

## Cost assumptions

Prices checked on 2026-10-30 against the linked official pricing pages. These are estimates, not a spend cap or a billing-account quote.

- Cloud Run scales to zero and uses request-based billing. Its free tier is aggregated across the billing account, so existing usage affects whether this service is charged. At the published Sao Paulo on-demand rates, one active hour at 1 vCPU and 0.5 GiB is about USD 0.091, plus about USD 0.40 per million requests. Idle time with zero minimum instances is not billed as active compute.
- Cloud Storage Standard in Sao Paulo is about USD 0.02 per GiB-month, plus operations and network egress. The free storage allowance applies only to selected US regions, not Sao Paulo. The bucket is shared, so the incremental cost depends on its existing contents and the combined use of both presets.
- Artifact Registry includes 0.5 GiB-month per billing account; storage above that allowance is about USD 0.10 per GiB-month. Images for both presets share this allowance and repository.
- Standard GitHub-hosted Actions runners are free for a public repository. GitHub Actions artifacts and cache still consume repository/account storage quotas.
- IAM, service accounts, and Workload Identity Federation are planned without paid add-ons. Cloud Run egress, API usage, image size/retention, and current shared-resource consumption can change the total.

## Preflight commands (do not run until the owner explicitly approves each external command)

```powershell
gh repo view rportela/pdlc-preset-admin

gcloud storage buckets describe gs://portela-dev-pdlc-presets --project=portela-dev
gcloud artifacts repositories describe pdlc-presets --location=southamerica-east1 --project=portela-dev
gcloud iam service-accounts describe pdlc-preset-admin-run@portela-dev.iam.gserviceaccount.com --project=portela-dev
gcloud iam service-accounts describe pdlc-preset-admin-deploy@portela-dev.iam.gserviceaccount.com --project=portela-dev
gcloud iam workload-identity-pools describe github --location=global --project=portela-dev
gcloud iam workload-identity-pools providers describe github-actions --workload-identity-pool=github --location=global --project=portela-dev
```

After each approved inspection, record whether the resource exists and reuse it when compatible. Only request approval to create a resource after its inspection shows it is absent. Preserve already-created resources on failure so work can resume.

## Resume status

- [x] Cost assumptions and exact resource names prepared locally.
- [ ] Owner approves the first read-only GitHub repository inspection.
- [ ] Inspect shared Cloud resources one command at a time after explaining cost impact.
- [ ] Confirm account product, repository binding, and deployment identity before provisioning.
- [ ] Build, prove, deploy, and activate the Admin preset.

## Pricing sources

- [Cloud Run pricing](https://cloud.google.com/run/pricing)
- [Cloud Storage pricing](https://cloud.google.com/storage/pricing)
- [Artifact Registry pricing](https://cloud.google.com/artifact-registry/pricing)
- [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)