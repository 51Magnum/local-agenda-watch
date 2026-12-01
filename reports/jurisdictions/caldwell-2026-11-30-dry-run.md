# caldwell onboarding QA

As of 2026-11-30T23:56:56.288Z. **Not ready for public launch. Admin-only.**

[Detailed JSON](caldwell-2026-11-30-dry-run.json) contains endpoint results, source URLs, skipped attachments and field review metadata. Candidate text is withheld; review it in authenticated admin.

## Collection

| Measure | Result |
| --- | --- |
| Projects retained | 62 |
| Projects before hearing scope | 33 |
| Excluded by hearing scope | 0 |
| Duplicate project records | 0 |
| Hearing-linked projects | 39 |
| Privacy-protected projects | 0 |
| Meetings | 10 |
| Case-bearing hearing items | 45 |
| Application match rate | 100.0% |
| Application geometry rate | 0.0% |
| Applications without geometry | 62 |
| Applications without address | 61 |
| Agenda items without matched geometry/address | 45 |

Recent applications plus older active records linked to collected hearings; undated active records retained

## Launch checks

- [x] hard-fact sources: Actual endpoint checks recorded; failures retained.
- [x] collection complete: Bounded collection completed
- [x] boundary: Official city boundary
- [x] case matching: 45 of 45 hearing items match the application inventory
- [ ] AI sample: At least one source-backed AI sample is required; sensitive fields stay under review
- [ ] runtime download check: A Git-sourced Vercel-runtime document check is required separately
- [ ] recorded staging QA: Read-only collection report; not saved as durable staged QA and cannot authorize publication

## Endpoint health

| Host | OK | Blocked | Unavailable | Skipped |
| --- | ---: | ---: | ---: | ---: |
| www.cityofcaldwell.org | 3 | 0 | 0 | 0 |
| caldwellid.api.civicclerk.com | 9 | 0 | 0 | 0 |
| maps.canyonco.org | 1 | 0 | 0 | 0 |

Document-runtime checks: not verified. **Production runtime has not been tested.**

## AI samples and cost

Total measured sample spend, including image checks: **unavailable; durable ledger not read**. Hard ceiling: $1 per sample invocation; monthly and backfill caps also apply. Extraction-only cost is $0.000000.

Extraction tokens: 0. Page-image OCR and image-classifier spend is included in the durable budget ledger below; extraction token totals exclude those calls.

| Budget bucket | Spent USD | Reserved USD |
| --- | ---: | ---: |

Reserved cost from uncertain failed calls stays reserved until reconciled; do not sum the overlapping month/backfill/sample buckets.

Projected steady-state monthly cost: $3–$10. Planning estimate from onboarding brief, not measured spend; validate after one month.

## Next hearings and participation

- 2026-12-07: City Council, tentative schedule; agenda controls; [official meeting record](https://caldwellid.portal.civicclerk.com/event/1016).
- 2026-12-21: City Council, tentative schedule; agenda controls; [official meeting record](https://caldwellid.portal.civicclerk.com/event/1029).

## Map review checklist

- [ ] Manual visual check: Official boundary verified
- [ ] Manual visual check: County clipped below city layers
- [ ] Manual visual check: Distinct jurisdiction color
- [ ] Manual visual check: No location invented for unmapped applications
- [ ] Manual visual check: No public map, sitemap, search or email exposure

Boundary computation is covered by collection checks. This checklist is not a claim that a screenshot review was performed.

## Skipped and deferred documents

The JSON records 6 skips/deferred outcomes. Compiled packets and over-limit PDFs are excluded from AI. Remaining appendices are deferred, not declared empty.

## Source limitations

- Public application table, P&Z docket and CivicClerk Council API verified 2026-11-30. Remains admin_only pending self-checks.
- P&Z docket is a compiled document: inspect native text for hearing identity; never submit the whole packet to AI.
- Application PDFs and revisions remain official source documents; image discovery and provenance use the existing onboarding pipeline.
