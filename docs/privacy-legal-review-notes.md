# Vactor privacy and terms: operator review

The public pages use the operator-supplied trading name, South African establishment and hosting, contact address, 18+ eligibility and 1 December 2026 effective date.

## Operator TODOs

- [ ] Confirm the responsible party's full legal identity and any required public particulars, Information Officer registration and request-handling arrangements. Have South African counsel review the terms and the POPIA notice (including section 18 disclosures and CPA notice requirements).
- [ ] Document how to handle reports of under-18 accounts sent to `admin@d99.xyz`. Age is self-declared at sign-up through the account-creation notice, with no date-of-birth field or verification step.
- [ ] Confirm Cloudflare proxy and R2, Resend and the VPS provider's actual processing locations, subprocessors, operator terms, applicable transfer grounds and onward-transfer protections. Document the basis per transfer under POPIA section 72 and, where applicable, EU/UK GDPR Chapter V; put required safeguards in place before making the transfer. Assess EU/UK territorial scope and any representative obligations. The repo does not establish that contracts, adequacy findings or other safeguards apply to individual providers.
- [ ] Verify production Cloudflare cookies, caching and logs, origin/VPS logs, and Resend delivery retention and disabled open/click tracking. Document retention and cleanup for expired sessions, unused reset records, rate-limit entries and support mail; link expiry is not a deletion deadline. Confirm the cookie disclosure against live proxy settings.
- [ ] Verify backup rotation and a restore process that reapplies deletions. The backup job targets 7-day daily and 28-day Monday R2 retention; a failed run can delay pruning and local copies may be kept if the remote copy cannot be confirmed. Check orphaned profile images, deferred audio cleanup, and cache purge handling for delistings, deletions and takedowns; public images can be cached for up to a year by the response header.

## Source details that affect the wording

- `README.md` has stale audio descriptions. `src/lib/audio/encode.ts` and `src/lib/audio/store.ts` are the authority for current uploads, Ogg Opus encoding and waveform generation. The audio route and media route check publication state and permit owner-only draft access.
- An offer shares identity and offer text in the owner's dashboard even if a profile is a draft. The new-offer email includes the account name, job title, rate and inbox link, not the offer note. Closed or expired jobs leave public view but are still stored. Deleting a job owner cascades to jobs and all offers on them; deleting a sender removes their own offers. Play rows are removed on listener or clip deletion, while the count on a surviving clip is increment-only.
- The SQL migrations also create `clip_audio_attempts` and `clip_audio_cleanup`, plus the `profile_audio_usage` view. Deletion removes the linked records and attempts removal of referenced media. Verification and rate-limit records are not covered by the account deletion function, and recipient email copies and snapshots are outside that function.
