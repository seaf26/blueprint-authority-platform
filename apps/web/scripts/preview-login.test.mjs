import {
  isLocalPreviewApiBase,
  isLocalPreviewHost,
  isPreviewLoginEnabled,
  previewLoginCredentials,
  previewLoginRoles,
} from "../src/server/auth/preview-login.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const enabledEnvironment = {
  NODE_ENV: "development",
  LOCAL_PREVIEW_LOGIN_ENABLED: "true",
  LOCAL_PREVIEW_LOGIN_PASSWORD: "local-placeholder-password",
  IDENTITY_API_BASE_URL: "http://127.0.0.1:8000",
};

test("Design preview seeding prefers its password setting and safely falls back to the Site setting", () => {
  const seederSource = readFileSync(
    new URL("../../api/database/seeders/LocalDesignRevisionPreviewSeeder.php", import.meta.url),
    "utf8",
  );
  const specSource = readFileSync(
    new URL("../../../specs/121-design-revision-preview-seed/spec.md", import.meta.url),
    "utf8",
  );

  assert.match(seederSource, /Env::get\('DESIGN_PREVIEW_PASSWORD'\)/);
  assert.match(seederSource, /if \(\$password === null\) \{\s*\$password = Env::get\('SITE_PREVIEW_PASSWORD'\);/);
  assert.match(seederSource, /! is_string\(\$password\) \|\| strlen\(\$password\) < 16/);
  assert.match(
    seederSource,
    /Set DESIGN_PREVIEW_PASSWORD or SITE_PREVIEW_PASSWORD to a private password of at least 16 characters/,
  );
  assert.doesNotMatch(seederSource, /(?:info|line|comment|error)\([^\n]*\$password/);
  assert.match(specSource, /DESIGN_PREVIEW_PASSWORD[\s\S]*SITE_PREVIEW_PASSWORD[\s\S]*apps\/api\/\.env/);
  assert.match(
    specSource,
    /LOCAL_PREVIEW_LOGIN_PASSWORD[\s\S]*apps\/web\/\.env\.local/,
  );
});

test("preview logins are enabled only in explicitly configured development mode", () => {
  assert.equal(isPreviewLoginEnabled(enabledEnvironment), true);
  assert.equal(isPreviewLoginEnabled({ ...enabledEnvironment, NODE_ENV: "production" }), false);
  assert.equal(isPreviewLoginEnabled({ ...enabledEnvironment, NODE_ENV: "test" }), false);
  assert.equal(isPreviewLoginEnabled({ ...enabledEnvironment, LOCAL_PREVIEW_LOGIN_ENABLED: "TRUE" }), false);
  assert.equal(isPreviewLoginEnabled({ ...enabledEnvironment, LOCAL_PREVIEW_LOGIN_PASSWORD: "" }), false);
  assert.equal(isPreviewLoginEnabled({ ...enabledEnvironment, LOCAL_PREVIEW_LOGIN_PASSWORD: "short" }), false);
});

test("Design decision preview identities remain distinct and seed only the existing role authority", () => {
  const seederSource = readFileSync(
    new URL("../../api/database/seeders/LocalDesignRevisionPreviewSeeder.php", import.meta.url),
    "utf8",
  );

  assert.match(seederSource, /OWNER_REVIEWER_ACCOUNT_ID/);
  assert.match(seederSource, /OWNER_CEO_ACCOUNT_ID/);
  assert.match(seederSource, /OWNER_CEO_GRANT_ID/);
  assert.match(seederSource, /'design\.workspace\.read',\s*'design\.signoff\.record'/);
  assert.match(seederSource, /'design\.workspace\.read', 'design\.ceo\.approve', 'design\.ceo\.reject'/);
  assert.match(seederSource, /'role_id' => 'owner-ceo'/);
  assert.doesNotMatch(seederSource, /design_revision_signoffs|design_revision_ceo_decisions/);
});

test("Design dependency preview exposes a synthetic Project Director account with narrowly scoped workflow rights", () => {
  const seederSource = readFileSync(
    new URL("../../api/database/seeders/LocalDesignRevisionPreviewSeeder.php", import.meta.url),
    "utf8",
  );
  const previewLoginSource = readFileSync(new URL("../src/server/auth/preview-login.mjs", import.meta.url), "utf8");

  assert.match(seederSource, /PROJECT_DIRECTOR_EMAIL = 'preview\.design-project-director@example\.test'/);
  assert.match(seederSource, /'design\.dependency\.record', 'design\.dependency\.close', 'design\.workspace\.read'/);
  assert.match(previewLoginSource, /"design-project-director": "preview\.design-project-director@example\.test"/);
});

test("Design preview identities receive only the existing comment actions and seed no comment workflow records", () => {
  const seederSource = readFileSync(
    new URL("../../api/database/seeders/LocalDesignRevisionPreviewSeeder.php", import.meta.url),
    "utf8",
  );

  assert.match(
    seederSource,
    /'design\.drawing\.register',\s*'design\.revision\.upload',\s*'design\.comment\.respond',\s*'design\.comment\.resolve'/,
  );
  assert.match(
    seederSource,
    /'design\.workspace\.read',\s*'design\.signoff\.record',\s*'design\.comment\.raise',\s*'design\.comment\.close',\s*'design\.comment\.dispute'/,
  );
  assert.doesNotMatch(seederSource, /design_comments|design_comment_responses|design_comment_history/);
});

test("Design comment preview grant upgrades lock and accept only their known legacy permissions", () => {
  const seederSource = readFileSync(
    new URL("../../api/database/seeders/LocalDesignRevisionPreviewSeeder.php", import.meta.url),
    "utf8",
  );
  const consultantGrant = seederSource.match(/private function ensureActionGrant\(\): void([\s\S]*?)(?=\n    private function )/)?.[1];
  const reviewerGrant = seederSource.match(/private function ensureOwnerReviewerGrant\(\): void([\s\S]*?)(?=\n    private function )/)?.[1];

  assert.ok(consultantGrant);
  assert.ok(reviewerGrant);
  assert.match(consultantGrant, /where\('id', self::ACTION_GRANT_ID\)->lockForUpdate\(\)->first\(\)/);
  assert.match(consultantGrant, /\['design\.drawing\.register', 'design\.revision\.upload'\]/);
  assert.match(consultantGrant, /in_array\(\$this->decodeJson\(\$existing->permission_ids\), \[/);
  assert.match(consultantGrant, /\['design\.drawing\.register', 'design\.revision\.upload'\]/);
  assert.match(consultantGrant, /\['design\.drawing\.register', 'design\.revision\.upload', 'design\.comment\.respond', 'design\.comment\.resolve'\]/);
  assert.match(consultantGrant, /where\('id', self::ACTION_GRANT_ID\)\s*->where\('customer_account_id', self::CONSULTANT_ACCOUNT_ID\)\s*->update\(/);
  assert.match(reviewerGrant, /where\('id', self::OWNER_REVIEWER_GRANT_ID\)->lockForUpdate\(\)->first\(\)/);
  assert.match(reviewerGrant, /\['design\.workspace\.read'\]/);
  assert.match(reviewerGrant, /\['design\.workspace\.read', 'design\.signoff\.record'\]/);
  assert.match(reviewerGrant, /if \(in_array\(\$this->decodeJson\(\$existing->permission_ids\),/);
  assert.match(seederSource, /DB::transaction\(function \(\).*?ensureActionGrant\(\).*?ensureOwnerReviewerGrant\(\)/s);
});

test("only configured local preview roles expose the Design comment actors alongside Tender actors", () => {
  assert.deepEqual(previewLoginRoles(enabledEnvironment, "localhost:3000"), [
    "design-consultant",
    "design-project-director",
    "design-document-controller",
    "design-owner-reviewer",
    "design-owner-ceo",
    "design-owner-document-controller",
    "owner-finance",
    "owner-technical-evaluator",
    "platform-tender-operations",
    "contractor",
    "qualified-contractor",
    "tender-consultant-evaluator",
    "committee",
    "site-consultant",
    "site-quantity-surveyor",
    "site-resident-engineer",
  ]);
  assert.deepEqual(previewLoginCredentials("design-consultant", enabledEnvironment, "127.0.0.1"), {
    email: "preview.design-consultant@example.test",
    password: enabledEnvironment.LOCAL_PREVIEW_LOGIN_PASSWORD,
  });
  assert.deepEqual(previewLoginCredentials("design-document-controller", enabledEnvironment, "127.0.0.1"), {
    email: "preview.design-document-controller@example.test",
    password: enabledEnvironment.LOCAL_PREVIEW_LOGIN_PASSWORD,
  });
  assert.deepEqual(previewLoginCredentials("design-project-director", enabledEnvironment, "127.0.0.1"), {
    email: "preview.design-project-director@example.test",
    password: enabledEnvironment.LOCAL_PREVIEW_LOGIN_PASSWORD,
  });
  assert.deepEqual(previewLoginCredentials("design-owner-reviewer", enabledEnvironment, "127.0.0.1"), {
    email: "preview.design-owner-reviewer@example.test",
    password: enabledEnvironment.LOCAL_PREVIEW_LOGIN_PASSWORD,
  });
  assert.deepEqual(previewLoginCredentials("design-owner-ceo", enabledEnvironment, "127.0.0.1"), {
    email: "preview.design-owner-ceo@example.test",
    password: enabledEnvironment.LOCAL_PREVIEW_LOGIN_PASSWORD,
  });
  assert.deepEqual(previewLoginCredentials("design-owner-document-controller", enabledEnvironment, "127.0.0.1"), {
    email: "preview.design-owner-document-controller@example.test",
    password: enabledEnvironment.LOCAL_PREVIEW_LOGIN_PASSWORD,
  });
  assert.deepEqual(previewLoginCredentials("contractor", enabledEnvironment, "127.0.0.1"), {
    email: "preview.contractor@example.test",
    password: enabledEnvironment.LOCAL_PREVIEW_LOGIN_PASSWORD,
  });
  assert.deepEqual(previewLoginCredentials("committee", enabledEnvironment, "127.0.0.1"), {
    email: "preview.tender-committee@example.test",
    password: enabledEnvironment.LOCAL_PREVIEW_LOGIN_PASSWORD,
  });
  assert.deepEqual(previewLoginCredentials("qualified-contractor", enabledEnvironment, "127.0.0.1"), {
    email: "preview.qualified-contractor@example.test",
    password: enabledEnvironment.LOCAL_PREVIEW_LOGIN_PASSWORD,
  });
  assert.deepEqual(previewLoginCredentials("tender-consultant-evaluator", enabledEnvironment, "127.0.0.1"), {
    email: "preview.tender-consultant@example.test",
    password: enabledEnvironment.LOCAL_PREVIEW_LOGIN_PASSWORD,
  });
  assert.deepEqual(previewLoginCredentials("site-consultant", enabledEnvironment, "127.0.0.1"), {
    email: "preview.consultant@example.test",
    password: enabledEnvironment.LOCAL_PREVIEW_LOGIN_PASSWORD,
  });
  assert.deepEqual(previewLoginCredentials("site-quantity-surveyor", enabledEnvironment, "127.0.0.1"), {
    email: "preview.qs@example.test",
    password: enabledEnvironment.LOCAL_PREVIEW_LOGIN_PASSWORD,
  });
  assert.deepEqual(previewLoginCredentials("site-resident-engineer", enabledEnvironment, "127.0.0.1"), {
    email: "preview.resident-engineer@example.test",
    password: enabledEnvironment.LOCAL_PREVIEW_LOGIN_PASSWORD,
  });
  assert.deepEqual(previewLoginCredentials("owner-finance", enabledEnvironment, "127.0.0.1"), {
    email: "preview.owner-finance@example.test",
    password: enabledEnvironment.LOCAL_PREVIEW_LOGIN_PASSWORD,
  });
  assert.equal(previewLoginCredentials("owner", enabledEnvironment, "localhost"), null);
  assert.equal(previewLoginCredentials("unknown", enabledEnvironment, "localhost"), null);
  assert.equal(previewLoginCredentials("contractor", enabledEnvironment, "preview.example.com"), null);
  assert.equal(isLocalPreviewHost("localhost:3000"), true);
  assert.equal(isLocalPreviewHost("127.0.0.1"), true);
  assert.equal(isLocalPreviewHost("[::1]:3000"), true);
  assert.equal(isLocalPreviewHost("blueprint-authority.test:3000"), true);
  assert.equal(isLocalPreviewHost("preview.example.com"), false);
  assert.equal(isLocalPreviewHost("0.0.0.0:3000"), false);
  assert.equal(isLocalPreviewApiBase("http://api.test:8000"), true);
  assert.equal(isLocalPreviewApiBase("http://localhost:8000"), true);
  assert.equal(isLocalPreviewApiBase("https://api.example.com"), false);
  assert.deepEqual(
    previewLoginRoles({ ...enabledEnvironment, IDENTITY_API_BASE_URL: "https://api.example.com" }, "localhost"),
    [],
  );
  assert.deepEqual(previewLoginRoles({ ...enabledEnvironment, IDENTITY_API_BASE_URL: undefined }, "localhost"), []);
  assert.equal(
    previewLoginRoles({ ...enabledEnvironment, LOCAL_PREVIEW_LOGIN_PASSWORD: undefined }, "localhost").length,
    0,
  );
});

test("Owner preview login appears only for a configured synthetic .test email", () => {
  const environment = { ...enabledEnvironment, LOCAL_PREVIEW_OWNER_EMAIL: "owner.preview@example.test" };
  assert.deepEqual(previewLoginRoles(environment, "localhost"), [
    "owner",
    "design-consultant",
    "design-project-director",
    "design-document-controller",
    "design-owner-reviewer",
    "design-owner-ceo",
    "design-owner-document-controller",
    "owner-finance",
    "owner-technical-evaluator",
    "platform-tender-operations",
    "contractor",
    "qualified-contractor",
    "tender-consultant-evaluator",
    "committee",
    "site-consultant",
    "site-quantity-surveyor",
    "site-resident-engineer",
  ]);
  assert.deepEqual(previewLoginCredentials("owner", environment, "localhost"), {
    email: "owner.preview@example.test",
    password: enabledEnvironment.LOCAL_PREVIEW_LOGIN_PASSWORD,
  });
  assert.equal(
    previewLoginRoles({ ...environment, LOCAL_PREVIEW_OWNER_EMAIL: "owner@example.com" }, "localhost").includes(
      "owner",
    ),
    false,
  );
});

test("the synthetic Tender committee login opens the opening-readiness queue", () => {
  const buttonsSource = readFileSync(
    new URL("../src/app/(main)/auth/_components/preview-login-buttons.tsx", import.meta.url),
    "utf8",
  );
  assert.match(buttonsSource, /committee: "\/dashboard\/tenders\/openings"/);
  assert.match(buttonsSource, /"owner-technical-evaluator": "\/dashboard\/tenders\/technical-review"/);
  assert.match(buttonsSource, /"platform-tender-operations": "\/dashboard\/tenders\/setup"/);
});

test("every configured preview role has English and Arabic button copy and one shared TypeScript role", () => {
  const localeSource = readFileSync(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");
  const buttonSource = readFileSync(new URL("../src/app/(main)/auth/_components/preview-login-buttons.tsx", import.meta.url), "utf8");
  const loginTypeSource = readFileSync(new URL("../src/lib/auth/login-flow.d.mts", import.meta.url), "utf8");
  const roleTypeSource = readFileSync(new URL("../src/server/auth/preview-login.d.mts", import.meta.url), "utf8");
  const roles = [
    "owner",
    "design-consultant",
    "design-project-director",
    "design-document-controller",
    "design-owner-reviewer",
    "design-owner-ceo",
    "design-owner-document-controller",
    "owner-finance",
    "owner-technical-evaluator",
    "platform-tender-operations",
    "contractor",
    "qualified-contractor",
    "tender-consultant-evaluator",
    "committee",
    "site-consultant",
    "site-quantity-surveyor",
    "site-resident-engineer",
  ];

  for (const role of roles) {
    const labelKey = role.includes("-") ? `"${role}":` : `${role}:`;
    assert.ok(localeSource.split(labelKey).length - 1 >= 2, `Missing English or Arabic copy for ${role}`);
  }
  assert.match(buttonSource, /Record<PreviewLoginRole,\s*string>/);
  assert.match(buttonSource, /"tender-consultant-evaluator": "\/dashboard\/tenders\/technical-review"/);
  assert.match(buttonSource, /committee: "\/dashboard\/tenders\/openings"/);
  assert.match(buttonSource, /contractor: "\/dashboard\/tenders\/browse"/);
  assert.match(buttonSource, /"qualified-contractor": "\/dashboard\/tenders\/d98ee275-8ab8-454a-bdc2-91be8b7453f6\/status"/);
  assert.match(buttonSource, /window\.location\.assign\(PREVIEW_DESTINATIONS\[role\]\)/);
  assert.match(loginTypeSource, /import type \{ PreviewLoginRole \} from "\.\.\/\.\.\/server\/auth\/preview-login\.mjs"/);
  const declaredRoleUnion = roleTypeSource.match(/export type PreviewLoginRole =([\s\S]*?);/)?.[1] ?? "";
  const declaredRoles = [...declaredRoleUnion.matchAll(/"([a-z-]+)"/g)].map((match) => match[1]);
  assert.deepEqual(declaredRoles, roles, "The shared role declaration must contain exactly the server's configured roles.");
  for (const role of roles) assert.match(roleTypeSource, new RegExp(`"${role}"`));
});

test("every exposed preview role resolves to an identity provisioned by its existing local seeder", () => {
  const environment = {
    ...enabledEnvironment,
    LOCAL_PREVIEW_OWNER_EMAIL: "owner.preview@example.test",
  };
  const designSeeder = readFileSync(
    new URL("../../api/database/seeders/LocalDesignRevisionPreviewSeeder.php", import.meta.url),
    "utf8",
  );
  const siteSeeder = readFileSync(
    new URL("../../api/database/seeders/LocalSiteAcceptancePreviewSeeder.php", import.meta.url),
    "utf8",
  );
  const tenderSeeder = readFileSync(
    new URL("../../api/database/seeders/LocalTenderModulePreviewSeeder.php", import.meta.url),
    "utf8",
  );
  const seederByRole = {
    "design-consultant": designSeeder,
    "design-project-director": designSeeder,
    "design-document-controller": designSeeder,
    "design-owner-reviewer": designSeeder,
    "design-owner-ceo": designSeeder,
    "design-owner-document-controller": designSeeder,
    "owner-finance": siteSeeder,
    "owner-technical-evaluator": tenderSeeder,
    "platform-tender-operations": tenderSeeder,
    contractor: tenderSeeder,
    "qualified-contractor": tenderSeeder,
    "tender-consultant-evaluator": tenderSeeder,
    committee: tenderSeeder,
    "site-consultant": siteSeeder,
    "site-quantity-surveyor": siteSeeder,
    "site-resident-engineer": siteSeeder,
  };

  const roles = previewLoginRoles(environment, "localhost");
  assert.equal(roles.length, 17);
  for (const role of roles) {
    const credentials = previewLoginCredentials(role, environment, "localhost");
    assert.ok(credentials, `Missing local credentials for ${role}`);
    if (role === "owner") {
      assert.match(tenderSeeder, /LOCAL_PREVIEW_OWNER_EMAIL/);
    } else {
      assert.ok(seederByRole[role]?.includes(credentials.email), `No local seeder provisions ${role}`);
    }
  }
  assert.match(tenderSeeder, /CONSULTANT_EVALUATOR_COMPANY[\s\S]{0,150}\['Consultant'\]/);
  assert.match(tenderSeeder, /PLATFORM_COMPANY[\s\S]{0,130}\['Platform'\]/);
  assert.match(tenderSeeder, /preview\.platform-tender-operations@example\.test/);
  assert.match(tenderSeeder, /preview\.owner-technical-evaluator@example\.test/);
  assert.match(tenderSeeder, /OWNER_EVALUATOR_ACCOUNT[\s\S]{0,260}owner-technical-evaluator[\s\S]{0,150}tender\.prequalification\.evaluate[\s\S]{0,100}tender\.evaluation\.score/s);
  assert.match(tenderSeeder, /PLATFORM_ACCOUNT[\s\S]{0,260}platform-tender-operations[\s\S]{0,100}tender\.setup\.manage/s);
  assert.match(tenderSeeder, /ensurePlatformGrantorAccount[\s\S]{0,220}PLATFORM_GRANTOR_ACCOUNT/s);
  assert.match(tenderSeeder, /grantor_customer_account_id' => self::PLATFORM_GRANTOR_ACCOUNT/);
  const platformGrant = tenderSeeder.match(/private function ensurePlatformTenderOperationsGrant\(\): void([\s\S]*?)(?=\n {4}private function )/)?.[1] ?? "";
  assert.ok(platformGrant);
  assert.match(platformGrant, /'scope_kind' => 'company'/);
  assert.match(platformGrant, /'scope_company_id' => self::PLATFORM_COMPANY/);
  assert.match(platformGrant, /'issuance_kind' => 'platform-protected-admin'/);
  assert.match(tenderSeeder, /preview\.tender-consultant@example\.test/);
  assert.match(tenderSeeder, /CONSULTANT_EVALUATOR_ACCOUNT[\s\S]{0,220}design-project-director[\s\S]{0,80}tender\.evaluation\.score/s);
  assert.match(tenderSeeder, /customer_account_id' => self::CONSULTANT_EVALUATOR_ACCOUNT[\s\S]{0,100}design-project-director/s);
  assert.match(tenderSeeder, /deterministic Tender preview evaluation configuration conflicts with another record/);
  assert.match(tenderSeeder, /membership ID conflicts with another committee member/);
  assert.match(tenderSeeder, /private function canonicalizeJson\(mixed \$value\): mixed/);
  assert.match(tenderSeeder, /array_is_list\(\$value\)[\s\S]{0,80}ksort\(\$value, SORT_STRING\)/);
  assert.match(tenderSeeder, /private function sameJson\(\?string \$actual, mixed \$expected\): bool/);
});

test("Site preview exposes the separate scoped NCR raise, response, and review roles without seeding NCR records", () => {
  const siteSeeder = readFileSync(
    new URL("../../api/database/seeders/LocalSiteAcceptancePreviewSeeder.php", import.meta.url),
    "utf8",
  );

  assert.match(siteSeeder, /CONSULTANT_NCR_CLOSE_GRANT_ID[\s\S]{0,300}self::CONSULTANT_ACCOUNT_ID[\s\S]{0,120}'execution-site-engineer', \['site\.ncr\.close'\]/);
  assert.match(siteSeeder, /CONTRACTOR_NCR_RESPOND_GRANT_ID[\s\S]{0,300}self::CONTRACTOR_ACCOUNT_ID[\s\S]{0,160}'contractor-site-manager', \['site\.ncr\.respond'\]/);
  assert.match(siteSeeder, /RESIDENT_ENGINEER_NCR_RAISE_GRANT_ID[\s\S]{0,300}self::RESIDENT_ENGINEER_ACCOUNT_ID[\s\S]{0,140}'execution-resident-engineer', \['site\.ncr\.raise'\]/);
  assert.match(siteSeeder, /'scope_kind' => 'contract'[\s\S]{0,250}'scope_contract_id' => LocalSiteTeamPreviewContractSeeder::CONTRACT_ID/);
  assert.doesNotMatch(siteSeeder, /DB::table\('site_manual_ncrs'\)->insert|DB::table\('site_manual_ncr_responses'\)->insert|DB::table\('site_manual_ncr_decisions'\)->insert/);
});
