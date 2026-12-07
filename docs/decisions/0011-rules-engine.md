# ADR-0011: The rules engine: pure, one rule per constraint type, versioned, "can't tell" when a fact is missing

- **Status:** Proposed
- **Date:** 2026-12-07

## Context

Workspace Phase 5 lets the consultant enter an engagement's technical constraints and see, for each part of a system, which technologies in the catalogue (ADR-0010) fit them. ADR-0004 requires that constraint checks are calculated by code from sourced, dated data, that the same inputs give the same result, and that the AI never supplies one. The Phase 5 brief settles the constraint types (decision 12), the engine's shape (decisions 13 and 14), "missing means unknown" (decision 10), places and groups (decision 27), compliance as claims (decision 29), and the budget (decision 22).

## Decision

- **Pure, in `src/engine/`.** `evaluate(catalogue, constraints)` is TypeScript with no React, no DOM, no clock and no network. For each of the eleven parts, and each technology the catalogue says fills it, it gives "fits", "doesn't fit" or "can't tell", with every rule it applied. Nothing is stored: the page runs it whenever the constraints or the catalogue change.
- **One rule per constraint type,** each with a stable id and one line in plain words (`RULES` in `src/engine/engine.ts`):

  | Rule | What it checks |
  | --- | --- |
  | `R-PLATFORMS` | A web front end runs on the web, and a mobile app on at least one of the phones asked for, by its platforms. |
  | `R-OFFLINE` | A front end or mobile app works offline: yes fits, partly can't tell, no doesn't fit. |
  | `R-DATA-STAYS-IN` | Hosting, or a service as the vendor runs it, has a region in a country named; a self-hosted service keeps data with its host. |
  | `R-WORKS-IN` | Hosting, or a service as the vendor runs it, is offered in the business's country; a self-hosted one needs no sign-up. |
  | `R-COMPLIANCE` | Hosting, or a service as the vendor runs it, claims the compliance named, in every service part or only the part named; one its own pages say it doesn't hold doesn't fit; a self-hosted one leaves it to its host. |
  | `R-LICENCE` | Open source only: an OSI-approved licence. No strong copyleft: a licence that isn't strong copyleft. |
  | `R-HOSTING-MODEL` | Self-hosted only: a database, sign-in or reporting service can be self-hosted. Managed only: it's a managed service. |
  | `R-TEAM-LANGUAGES` | A front end, mobile app or back end is written in one of the team's languages. |
  | `R-INTEGRATES-WITH` | A back end can work with the named technology: it has an HTTPS API, or an official SDK in the back end's language. |
  | `R-MUST-USE` | The named technology fills its part, so no other option for that part fits. |
  | `R-MUST-NOT-USE` | The named technology doesn't fit any part. |
  | `R-SUPPORTED` | A release in the months before the catalogue's date, and not past its end of support. |

  A rule applies only where it means something: the place and compliance rules to services (database, hosting, sign-in, the four integrations, reporting), the language rule to code the team builds, and so on. An option no rule applies to fits, and says that no constraint applies to it.
- **Missing means unknown** (decision 10). A fact a rule needs that the catalogue doesn't have gives "can't tell", and the result names the fact. One kind of fact never stands in for another: a region in a country doesn't mean a business there can buy the service, nor the reverse (decision 27). A list of regions or countries is the source's whole list, so a country missing from it doesn't fit; a missing list can't tell. A compliance claim fits when held, doesn't fit when the vendor's own page says it isn't held, and is "can't tell" otherwise (decision 29). A group of countries (`eu`, `eea`) is expanded from `catalogue/groups`, never from code.
- **A name the catalogue doesn't have** (ADR-0010). A constraint may name a technology, country or group that this catalogue doesn't have: removed since it was entered, or entered with a newer catalogue. Wherever its rule applies, the result is "can't tell", and the check names what's missing from the catalogue (`unknown`). A "must not use" naming one applies to nothing, since no option is that technology.
- **How a service is judged.** Hosting is judged as itself. Another service is judged as the vendor runs it, when the catalogue says it's a managed service, and as self-hosted, when it says it can be: then its data and its claims are its host's, and the hosting part answers for them. A "self-hosted only" or "managed only" constraint closes the other way. A service the catalogue says neither about can't be told.
- **The date.** "Still supported" counts back from the catalogue's date, not the user's clock, so the engine's result depends only on its inputs. The only result that depends on today's date stays "check again" (decision 9), which the page works out.
- **Every result says how it was made.** It carries calculated provenance: the engine's name and version and the catalogue's version (workspace version 7 adds `catalogueVersion`, decision 14). Each check names its constraint, its rule, the facts it read, the facts it needed and didn't find, and the groups it expanded, so the page can link each fact to its source and date.
- **Deterministic and sorted.** The constraints are applied in a fixed order (by rule, then by what they ask, then by id), whatever order they come in. Options are sorted fits, can't tell, doesn't fit, then by the catalogue's own order.
- **Versioned.** `ENGINE.version` follows semantic versioning: a change to any rule's meaning raises the major or minor version, a change that gives the same results the patch. The stored expected results for the role-played engagements (`src/engine/expected/`) catch any change that wasn't meant; a meant one is stored again and reviewed in the pull request with the version raised.
- **Tested.** Each rule has its own test for fits, doesn't fit and can't tell. The role-played engagements (`src/engine/roleplayed.ts`: Harbour Bakery, Karoo Freight and a physiotherapy practice in the Netherlands) run twice and are compared, and against their stored results. The budget, the whole catalogue against 15 constraints in under 50 ms, is a unit test (`src/engine/performance.test.ts`), never loosened to make a change pass.

## Consequences

- "Fits" means the constraints entered and the catalogue as it was checked, never "recommended". The page says so, and says which fact is missing where it can't tell.
- Many results will be "can't tell" while the catalogue is small. That's honest, and each one points at the fact that would settle it, which is the catalogue's to-do list.
- A rule that reads a new kind of fact needs that kind in the vocabulary first (ADR-0010), reviewed with the rule.
- Slice C adds the rules between choices (decision 17) and the proposal (decision 18) to the same engine, with the same provenance and the same tests.
