# Companion R0: execution diagnostics

Version: r0-diagnostics-1, November 2, 2026. Frontend remains v0.8.9.

## What is ready

The worker now preserves a bounded diagnostic summary when a provider returns an incomplete response. Work history uses the existing error field, so no SQL migration or frontend replacement is needed. Default output allowance remains 1,600 tokens. No provider, model, rate, budget cap, reasoning setting, timeout or retry policy is automatically changed.

Diagnostic fields: worker version, provider, recognized completion status/reason, configured output limit, reported input/output tokens, OpenAI reasoning-token count when available, and returned text-character count. Unknown enum values are labeled unknown. The worker does not echo raw partial output, provider error messages, prompts, authorization headers or arbitrary returned status strings. The diagnostic and conservative reservation notice fit the current 500-character backend error limit.

For example, a failure may show:

```
MODEL_RESPONSE_INCOMPLETE; worker=r0-diagnostics-1; provider=openai; status=incomplete; reason=max_output_tokens; limit=1600; input=2300; output=1600; reasoning=1500; textChars=180. The request may have executed; reservation retained. No automatic retry or provider fallback.
```

These numbers are illustrative. `max_output_tokens` would establish that the provider reports an exhausted output allowance; it does not establish that raising that allowance alone is the right configuration for the task. Reasoning tokens can consume the allowance before the final JSON is complete.

## Install the worker update

1. In Personal OS, temporarily turn off **Scheduled sessions** for the companion being tested and save. Leave the spending caps as configured. This prevents unrelated scheduled runs during diagnosis.
2. In Supabase, open **Edge Functions**, then the existing **companion-worker** function and its code editor. Save a private copy of the currently deployed code so it can be restored. If you have customized that code beyond the supplied worker, compare those changes before replacing it.
3. Replace the function's code with the complete contents of `companion-worker-r0.ts` included at the top of this package. Deploy the function. Keep its existing secret values, function name, authentication setup and private worker-token check. Do not paste credentials into this file or chat. Do not rerun migrations or reset the database.
4. Use the existing authenticated function test or normal dispatcher path. A successful invocation response includes `"workerVersion":"r0-diagnostics-1"`. An idle `processed:false` confirms readiness only; it does not test model execution. If you use the function test, use your existing private worker header locally; do not share its value.
5. In Personal OS, choose the intended provider profile and a short nonsensitive standing assignment, such as: “Summarize the supplied records in a few sentences, identify one useful missing fact, and do not claim access to external sources.” Record the chosen profile/model and work caps. Queue **Run now once**. Wait for the run to complete or fail and refresh Work history. Do not click Run now repeatedly.
6. If failed, copy the new error line and the selected provider/profile/model, run timestamp and reservation/charge values. Share no API key, worker token, service key or private source contents. If successful, record the result and whether it uses a previously saved answer. A second separately authorized continuity test should check that an answered question changes later work.
7. Restore your standing assignment and scheduling preferences after diagnosis. If a test could not start because the account budget includes older reservations, retain that error and stop; do not erase the ledger or inflate limits just to bypass it.

The app may already be open on Netlify; refreshing Netlify alone does not install an Edge Function. These are distinct deployments. No new email/push setup or companion redesign is included.

## Interpreting the result

| Observation | Meaning / next step |
|---|---|
| OpenAI `reason=max_output_tokens` | Provider reports an output-limit stop. Inspect reasoning/output usage and selected model before choosing a bounded output or reasoning adjustment. |
| Claude `reason=max_tokens` or local `reason=length` | Provider reports its respective output-limit stop. Review allowance and required JSON size. |
| Refusal/content-filter/other recognized stop | Do not treat this as ordinary successful completion or silently replay it. Review the request and applicable provider behavior. |
| `MODEL_OUTPUT_NOT_JSON` | Completed text was not valid JSON; counts are diagnostic only. Do not promote partial/malformed content into records. |
| HTTP or interrupted-request error | Outcome may be uncertain. Preserve the reservation and inspect run/provider evidence without automatic retry. |
| `unknown` usage/reason | The worker has no verified value. It must not report zero cost or invent a cause. |

The current backend fail API cannot durably store a full partial candidate and verified usage separately. This release does not add that schema, release historical reservations, retrieve lost raw provider responses, or establish that the owner's live intermittent failure is fixed. Those remain subsequent R0 work based on the diagnostic evidence. The provider reservation remains conservative even if the diagnostic includes a reported token count; billing reconciliation must use a separately reviewed server contract.

## Optional per-profile output allowance

After diagnosis, a profile in the existing **COMPANION_PROFILES** JSON may include this numeric field:

```json
"maxOutputTokens": 1600
```

Add it inside the intended existing profile object, leaving its ID, provider, exact model, keyEnv and numeric price fields unchanged. The complete secret is still a JSON array of profiles. Omission or null preserves 1600. Strings such as `"4000"`, fractions, or values outside the application range 128–16000 are rejected. The range is an application guard, not a promise that every provider/model supports every value.

The configured limit is used both in the provider request and the model-cost reservation/usage validation. A larger allowance may increase the reservation and must fit existing per-run, daily and monthly caps. The legacy single-profile environment configuration keeps its default; do not switch configuration forms just to gather the first diagnostic.

A larger allowance is not an automatic retry policy and does not extend the current request timeout or relax JSON/backend field-size limits. This update does not select reasoning effort. Once the actual model is known, check its official supported settings before adding those controls.

## Validation performed

- Existing portable worker and actual PostgreSQL continuation/checkpoint/unknown-outcome tests pass.
- Existing OpenAI/Claude/local routing, scope, provider handover, executor isolation and no-fallback tests pass.
- Existing companion-domain migration/role-separation tests pass.
- New tests verify provider-specific stop reasons, safe bounded diagnostics, reasoning/output usage, token-limit validation and reservation alignment.
- A real local database test stores an incomplete-response diagnostic, retains the reservation, creates no records from partial output and makes no automatic second model call.
- Generated Dashboard worker and portable core are checked together. Model calls are simulated; no owner credentials, paid provider calls or hosted Supabase changes occurred here.

## Official reference

OpenAI reasoning documentation: https://developers.openai.com/api/docs/guides/reasoning (checked November 2, 2026). It documents reasoning/output token accounting and `incomplete_details.reason=max_output_tokens`. The failed hosted run must supply evidence before this can be identified as its cause.
