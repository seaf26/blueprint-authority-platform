<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $driver = DB::connection()->getDriverName();
        if (! in_array($driver, ['mysql', 'mariadb'], true)) {
            throw new RuntimeException('Protected Platform Tender setup authority requires MySQL or MariaDB enforcement.');
        }

        DB::statement('ALTER TABLE scoped_access_grants DROP CHECK scoped_access_grant_grantor_kind_check');
        DB::statement("ALTER TABLE scoped_access_grants ADD CONSTRAINT scoped_access_grant_grantor_kind_check CHECK ((issuance_kind = 'ordinary' AND grantor_customer_account_id IS NOT NULL) OR (issuance_kind = 'owner-authorized-bootstrap' AND grantor_customer_account_id IS NULL) OR (issuance_kind = 'platform-protected-admin' AND grantor_customer_account_id IS NOT NULL))");

        Schema::create('platform_tender_setup_admin_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('scoped_access_grant_id');
            $table->uuid('actor_customer_account_id');
            $table->uuid('target_customer_account_id');
            $table->uuid('platform_company_id');
            $table->foreign('scoped_access_grant_id', 'platform_setup_audit_grant_id')->references('id')->on('scoped_access_grants')->restrictOnDelete();
            $table->foreign('actor_customer_account_id', 'platform_setup_audit_actor_id')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->foreign('target_customer_account_id', 'platform_setup_audit_target_id')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->foreign('platform_company_id', 'platform_setup_audit_company_id')->references('id')->on('companies')->restrictOnDelete();
            $table->string('change', 16);
            $table->text('reason');
            $table->unsignedInteger('source_version_before');
            $table->unsignedInteger('source_version_after');
            $table->timestampTz('occurred_at');
            $table->timestampTz('created_at');
            $table->unique(['scoped_access_grant_id', 'source_version_after'], 'platform_tender_setup_audit_version_unique');
            $table->index(['platform_company_id', 'occurred_at'], 'platform_tender_setup_audit_company_time');
        });

        DB::unprepared(<<<'SQL'
CREATE TRIGGER platform_tender_setup_grants_exact_insert
BEFORE INSERT ON scoped_access_grants
FOR EACH ROW
BEGIN
    DECLARE target_company_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL;
    DECLARE target_account_status VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL;
    DECLARE platform_company_types JSON DEFAULT NULL;
    DECLARE platform_company_status VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL;
    DECLARE grantor_company_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL;
    DECLARE grantor_account_status VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL;
    IF NEW.role_id = 'platform-tender-operations' OR JSON_CONTAINS(NEW.permission_ids, JSON_QUOTE('tender.setup.manage')) = 1 THEN
        SELECT company_id, status INTO target_company_id, target_account_status FROM customer_accounts WHERE id = NEW.customer_account_id;
        SELECT company_types, status INTO platform_company_types, platform_company_status FROM companies WHERE id = NEW.company_id;
        IF NEW.issuance_kind = 'platform-protected-admin' THEN
            SELECT company_id, status INTO grantor_company_id, grantor_account_status FROM customer_accounts WHERE id = NEW.grantor_customer_account_id;
        END IF;
        IF NEW.role_id <> 'platform-tender-operations'
            OR JSON_TYPE(NEW.permission_ids) <> 'ARRAY'
            OR JSON_LENGTH(NEW.permission_ids) <> 1
            OR JSON_CONTAINS(NEW.permission_ids, JSON_QUOTE('tender.setup.manage')) <> 1
            OR JSON_TYPE(NEW.context) <> 'ARRAY'
            OR JSON_LENGTH(NEW.context) <> 0
            OR JSON_TYPE(NEW.restrictions) <> 'OBJECT'
            OR JSON_LENGTH(NEW.restrictions) <> 3
            OR JSON_LENGTH(NEW.restrictions, '$.phases') <> 1
            OR JSON_CONTAINS(NEW.restrictions, JSON_QUOTE('Tender'), '$.phases') <> 1
            OR JSON_LENGTH(NEW.restrictions, '$.disciplines') <> 1
            OR JSON_CONTAINS(NEW.restrictions, JSON_QUOTE('ALL_DISCIPLINES'), '$.disciplines') <> 1
            OR JSON_LENGTH(NEW.restrictions, '$.recordStates') <> 1
            OR JSON_CONTAINS(NEW.restrictions, JSON_QUOTE('ALL_RECORD_STATES'), '$.recordStates') <> 1
            OR NEW.scope_kind <> 'company'
            OR NEW.scope_company_id <> NEW.company_id
            OR NEW.scope_project_id IS NOT NULL
            OR NEW.scope_tender_id IS NOT NULL
            OR NEW.scope_contract_id IS NOT NULL
            OR target_company_id IS NULL
            OR target_company_id <> NEW.company_id
            OR BINARY target_account_status <> BINARY 'active'
            OR platform_company_types IS NULL
            OR JSON_CONTAINS(platform_company_types, JSON_QUOTE('Platform')) <> 1
            OR BINARY platform_company_status <> BINARY 'active'
            OR NEW.issuance_kind NOT IN ('owner-authorized-bootstrap', 'platform-protected-admin')
            OR (NEW.issuance_kind = 'owner-authorized-bootstrap' AND NEW.grantor_customer_account_id IS NOT NULL)
            OR (NEW.issuance_kind = 'platform-protected-admin' AND (NEW.grantor_customer_account_id IS NULL OR grantor_company_id <> NEW.company_id OR BINARY grantor_account_status <> BINARY 'active')) THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Platform Tender setup grants must remain exact and Platform-company scoped';
        END IF;
    END IF;
END
SQL);

        DB::unprepared(<<<'SQL'
CREATE TRIGGER platform_tender_setup_grants_exact_update
BEFORE UPDATE ON scoped_access_grants
FOR EACH ROW
BEGIN
    DECLARE target_company_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL;
    DECLARE platform_company_types JSON DEFAULT NULL;
    IF NEW.role_id = 'platform-tender-operations' OR JSON_CONTAINS(NEW.permission_ids, JSON_QUOTE('tender.setup.manage')) = 1
        OR OLD.role_id = 'platform-tender-operations' OR JSON_CONTAINS(OLD.permission_ids, JSON_QUOTE('tender.setup.manage')) = 1 THEN
        SELECT company_id INTO target_company_id FROM customer_accounts WHERE id = NEW.customer_account_id;
        SELECT company_types INTO platform_company_types FROM companies WHERE id = NEW.company_id;
        IF NEW.role_id <> 'platform-tender-operations'
            OR JSON_TYPE(NEW.permission_ids) <> 'ARRAY'
            OR JSON_LENGTH(NEW.permission_ids) <> 1
            OR JSON_CONTAINS(NEW.permission_ids, JSON_QUOTE('tender.setup.manage')) <> 1
            OR JSON_TYPE(NEW.context) <> 'ARRAY'
            OR JSON_LENGTH(NEW.context) <> 0
            OR JSON_TYPE(NEW.restrictions) <> 'OBJECT'
            OR JSON_LENGTH(NEW.restrictions) <> 3
            OR JSON_LENGTH(NEW.restrictions, '$.phases') <> 1
            OR JSON_CONTAINS(NEW.restrictions, JSON_QUOTE('Tender'), '$.phases') <> 1
            OR JSON_LENGTH(NEW.restrictions, '$.disciplines') <> 1
            OR JSON_CONTAINS(NEW.restrictions, JSON_QUOTE('ALL_DISCIPLINES'), '$.disciplines') <> 1
            OR JSON_LENGTH(NEW.restrictions, '$.recordStates') <> 1
            OR JSON_CONTAINS(NEW.restrictions, JSON_QUOTE('ALL_RECORD_STATES'), '$.recordStates') <> 1
            OR NEW.scope_kind <> 'company'
            OR NEW.scope_company_id <> NEW.company_id
            OR NEW.scope_project_id IS NOT NULL
            OR NEW.scope_tender_id IS NOT NULL
            OR NEW.scope_contract_id IS NOT NULL
            OR target_company_id IS NULL
            OR target_company_id <> NEW.company_id
            OR platform_company_types IS NULL
            OR JSON_CONTAINS(platform_company_types, JSON_QUOTE('Platform')) <> 1
            OR NEW.issuance_kind NOT IN ('owner-authorized-bootstrap', 'platform-protected-admin')
            OR (NEW.issuance_kind = 'owner-authorized-bootstrap' AND NEW.grantor_customer_account_id IS NOT NULL)
            OR (NEW.issuance_kind = 'platform-protected-admin' AND NEW.grantor_customer_account_id IS NULL) THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Platform Tender setup grants must remain exact and Platform-company scoped';
        END IF;
    END IF;
END
SQL);

        DB::unprepared("CREATE TRIGGER platform_tender_setup_admin_audits_immutable_update BEFORE UPDATE ON platform_tender_setup_admin_audits FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Platform Tender setup audit is append-only'");
        DB::unprepared("CREATE TRIGGER platform_tender_setup_admin_audits_immutable_delete BEFORE DELETE ON platform_tender_setup_admin_audits FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Platform Tender setup audit is append-only'");
    }

    public function down(): void
    {
        if (Schema::hasTable('platform_tender_setup_admin_audits') && DB::table('platform_tender_setup_admin_audits')->exists()) {
            throw new LogicException('Cannot roll back protected Platform Tender setup audit history.');
        }

        DB::unprepared('DROP TRIGGER IF EXISTS platform_tender_setup_grants_exact_insert');
        DB::unprepared('DROP TRIGGER IF EXISTS platform_tender_setup_grants_exact_update');
        DB::unprepared('DROP TRIGGER IF EXISTS platform_tender_setup_admin_audits_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS platform_tender_setup_admin_audits_immutable_delete');
        Schema::dropIfExists('platform_tender_setup_admin_audits');
        DB::statement('ALTER TABLE scoped_access_grants DROP CHECK scoped_access_grant_grantor_kind_check');
        DB::statement("ALTER TABLE scoped_access_grants ADD CONSTRAINT scoped_access_grant_grantor_kind_check CHECK ((issuance_kind = 'ordinary' AND grantor_customer_account_id IS NOT NULL) OR (issuance_kind = 'owner-authorized-bootstrap' AND grantor_customer_account_id IS NULL))");
    }
};
