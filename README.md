# Blueprint Authority: automated test results

Evidence for Chapter 5 and Appendix A of the TM471-B graduation project report.

- **Run on:** 24 December 2026, development laptop (Windows 11, PHP 8.3.36, PHPUnit 12.5.40, MySQL 8.4)
- **Against:** a copy of the released code and an empty test database
- **How:** one module at a time, each writing a JUnit result file; 67 minutes of test time in total
- **Test code:** [apps/api/tests, version of 20 December 2026](https://github.com/seaf26/blueprint-authority-platform/tree/be6a85a96735089e7933247a5161eb495cc99231/apps/api/tests)

## Result of the full run

| Tests | Passed | Not passed | Skipped | Assertions |
|---:|---:|---:|---:|---:|
| **1,386** | **1,199 (86.5%)** | **185** | **2** | **14,630** |

## Results by module

Each module name opens its result file.

| Module | Tests | Passed | Not passed | Skipped | Assertions |
|---|---:|---:|---:|---:|---:|
| [Unit tests (rules without a database)](server-tests-by-module/Unit.xml) | 147 | 146 | 1 | 0 | 2,618 |
| [Company rates](server-tests-by-module/Feature_CompanyRates.xml) | 12 | 12 | 0 | 0 | 155 |
| [Company subscriptions](server-tests-by-module/Feature_CompanySubscriptions.xml) | 18 | 16 | 2 | 0 | 76 |
| [Contracts](server-tests-by-module/Feature_Contracts.xml) | 242 | 201 | 41 | 0 | 2,974 |
| [Controlled evidence (files)](server-tests-by-module/Feature_ControlledEvidence.xml) | 32 | 30 | 2 | 0 | 135 |
| [Design](server-tests-by-module/Feature_Design.xml) | 191 | 182 | 9 | 0 | 2,447 |
| [Foundation](server-tests-by-module/Feature_Foundation.xml) | 35 | 31 | 4 | 0 | 198 |
| [Foundation start-up](server-tests-by-module/Feature_FoundationBootstrapTest_php.xml) | 4 | 4 | 0 | 0 | 7 |
| [Framework example](server-tests-by-module/Feature_ExampleTest_php.xml) | 1 | 1 | 0 | 0 | 1 |
| [Full cycle (end to end)](server-tests-by-module/Feature_FirstReleaseCycleTest_php.xml) | 1 | 1 | 0 | 0 | 91 |
| [Identity and access](server-tests-by-module/Feature_IdentityAccess.xml) | 152 | 144 | 8 | 0 | 941 |
| [Notifications](server-tests-by-module/Feature_Notifications.xml) | 9 | 9 | 0 | 0 | 69 |
| [Payments](server-tests-by-module/Feature_Payments.xml) | 76 | 42 | 34 | 0 | 717 |
| [Penalties](server-tests-by-module/Feature_Penalties.xml) | 24 | 24 | 0 | 0 | 92 |
| [Projects](server-tests-by-module/Feature_Projects.xml) | 37 | 16 | 21 | 0 | 429 |
| [Sign-in flow (OAuth 2.0)](server-tests-by-module/Feature_PassportGrantFlowTest_php.xml) | 6 | 6 | 0 | 0 | 36 |
| [Site](server-tests-by-module/Feature_Site.xml) | 87 | 77 | 10 | 0 | 1,015 |
| [Subscriptions](server-tests-by-module/Feature_Subscriptions.xml) | 31 | 29 | 2 | 0 | 111 |
| [Tender](server-tests-by-module/Feature_Tender.xml) | 281 | 228 | 51 | 2 | 2,518 |
| **Total** | **1,386** | **1,199** | **185** | **2** | **14,630** |

## Tests that did not pass, by cause

| Cause | Tests | Status |
|---|---:|---|
| Sign-in key file left by an earlier test class | 18 | Test environment; all 18 passed when rerun alone |
| Windows cannot create the socket pair that the test needs | 8 | Test environment; runs on Linux |
| Cache service (Redis) not running on the laptop | 4 | Test environment |
| Access removed in the middle of a request; a refusal was expected and the action was accepted | 28 | One fault traced: a lookup shortcut of 10 Dec 2026; low risk; fix identified, not yet applied |
| Other differences between the expected and the actual answer | 127 | Not yet reviewed |
| **Total** | **185** | |

The full list, with the message of each test, is in [server-tests-not-passed.json](server-tests-not-passed.json).

## The eight tests behind test cases TC1 to TC7

All eight passed inside the full run and again when run on their own (8 tests, 144 assertions):
[named-test-cases/TC1-TC7-eight-tests.xml](named-test-cases/TC1-TC7-eight-tests.xml).

| Case | Test function | Test class | Assertions | Result |
|---|---|---|---:|---|
| TC1 | `test_unauthorized_actor_cannot_publish` | [TenderPackagePublicationTest](https://github.com/seaf26/blueprint-authority-platform/blob/be6a85a96735089e7933247a5161eb495cc99231/apps/api/tests/Feature/Tender/TenderPackagePublicationTest.php) | 3 | Passed |
| TC2 | `test_guessed_foreign_company_file_is_concealed_without_a_delivery_audit` | [ExportScopedEvidenceFileVersionTest](https://github.com/seaf26/blueprint-authority-platform/blob/be6a85a96735089e7933247a5161eb495cc99231/apps/api/tests/Feature/ControlledEvidence/ExportScopedEvidenceFileVersionTest.php) | 2 | Passed |
| TC3 | `test_financial_envelope_cipher_uses_a_fresh_96_bit_nonce_for_each_seal` | [TenderIssuedDocumentsReadTest](https://github.com/seaf26/blueprint-authority-platform/blob/be6a85a96735089e7933247a5161eb495cc99231/apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php) | 3 | Passed |
| TC4 | `test_bid_envelope_upload_is_idempotent_and_does_not_allow_replacement` | [TenderIssuedDocumentsReadTest](https://github.com/seaf26/blueprint-authority-platform/blob/be6a85a96735089e7933247a5161eb495cc99231/apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php) | 8 | Passed |
| TC4 | `test_sealed_bid_receipt_immutably_binds_the_exact_financial_envelope` | [TenderIssuedDocumentsReadTest](https://github.com/seaf26/blueprint-authority-platform/blob/be6a85a96735089e7933247a5161eb495cc99231/apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php) | 20 | Passed |
| TC5 | `test_a_signer_cannot_sign_for_another_party_or_repeat_a_signature` | [ContractSiteHandoverTest](https://github.com/seaf26/blueprint-authority-platform/blob/be6a85a96735089e7933247a5161eb495cc99231/apps/api/tests/Feature/Contracts/ContractSiteHandoverTest.php) | 7 | Passed |
| TC6 | `test_gross_retention_and_net_add_up_and_incomplete_pricing_is_flagged` | [IpcMoneyPreviewTest](https://github.com/seaf26/blueprint-authority-platform/blob/be6a85a96735089e7933247a5161eb495cc99231/apps/api/tests/Unit/Payments/IpcMoneyPreviewTest.php) | 10 | Passed |
| TC7 | `test_the_cycle_from_onboarding_to_an_unlocked_site` | [FirstReleaseCycleTest](https://github.com/seaf26/blueprint-authority-platform/blob/be6a85a96735089e7933247a5161eb495cc99231/apps/api/tests/Feature/FirstReleaseCycleTest.php) | 91 | Passed |

## Website tests

1,137 tests, 1,087 passed, 50 not passed: [website-tests-output.txt](website-tests-output.txt).

## Files

| File or folder | What it holds |
|---|---|
| [server-tests-by-module/](server-tests-by-module) | One JUnit result file per module of the server test suite |
| [named-test-cases/](named-test-cases) | The eight tests behind TC1 to TC7, and three project test files rerun on their own (18 of 19 passed) |
| [server-tests-not-passed.json](server-tests-not-passed.json) | The 185 tests that did not pass, each with its message |
| [server-run-times.txt](server-run-times.txt) | When each module finished |
| [website-tests-output.txt](website-tests-output.txt) | Output of the website test suite |

A JUnit `.xml` file opens in any browser or text editor. Each `<testcase>` line is one test; a test that did not pass
has an `<error>` or `<failure>` block under it. Folder paths of the laptop were removed from the files.
