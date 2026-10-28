<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('scoped_access_grants', function (Blueprint $table): void {
            $table->string('issuance_kind')->default('ordinary');
            $table->uuid('grantor_customer_account_id')->nullable()->change();
        });
        DB::statement("ALTER TABLE scoped_access_grants ADD CONSTRAINT scoped_access_grant_grantor_kind_check CHECK ((issuance_kind = 'ordinary' AND grantor_customer_account_id IS NOT NULL) OR (issuance_kind = 'owner-authorized-bootstrap' AND grantor_customer_account_id IS NULL))");

        Schema::create('tender_setup_bootstrap_states', function (Blueprint $table): void {
            $table->string('bootstrap_key')->primary();
            $table->string('status');
            $table->uuid('customer_account_id')->nullable();
            $table->uuid('scoped_access_grant_id')->nullable();
            $table->char('command_fingerprint', 64)->nullable();
            $table->string('owner_approval_reference')->nullable();
            $table->text('reason')->nullable();
            $table->timestampTz('effective_until')->nullable();
            $table->timestampTz('consumed_at')->nullable();
            $table->timestamps();
            $table->foreign('customer_account_id')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->foreign('scoped_access_grant_id')->references('id')->on('scoped_access_grants')->restrictOnDelete();
        });

        Schema::create('tender_setup_bootstrap_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('bootstrap_key')->unique();
            $table->uuid('customer_account_id');
            $table->uuid('company_id');
            $table->uuid('scoped_access_grant_id')->unique();
            $table->string('actor_kind');
            $table->string('owner_approval_reference');
            $table->text('reason');
            $table->timestampTz('occurred_at');
            $table->timestamps();
            $table->foreign('customer_account_id')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->foreign('company_id')->references('id')->on('companies')->restrictOnDelete();
            $table->foreign('scoped_access_grant_id')->references('id')->on('scoped_access_grants')->restrictOnDelete();
        });

        $driver = DB::connection()->getDriverName();
        if ($driver === 'sqlite') {
            DB::unprepared("CREATE TRIGGER tender_setup_bootstrap_audits_immutable_update BEFORE UPDATE ON tender_setup_bootstrap_audits BEGIN SELECT RAISE(ABORT, 'Tender setup bootstrap audit is immutable'); END");
            DB::unprepared("CREATE TRIGGER tender_setup_bootstrap_audits_immutable_delete BEFORE DELETE ON tender_setup_bootstrap_audits BEGIN SELECT RAISE(ABORT, 'Tender setup bootstrap audit is immutable'); END");
        } elseif (in_array($driver, ['mysql', 'mariadb'], true)) {
            DB::unprepared("CREATE TRIGGER tender_setup_bootstrap_audits_immutable_update BEFORE UPDATE ON tender_setup_bootstrap_audits FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender setup bootstrap audit is immutable'");
            DB::unprepared("CREATE TRIGGER tender_setup_bootstrap_audits_immutable_delete BEFORE DELETE ON tender_setup_bootstrap_audits FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender setup bootstrap audit is immutable'");
        } else {
            throw new RuntimeException('Tender setup bootstrap audit immutability requires MySQL or SQLite.');
        }

        $now = now();
        DB::table('tender_setup_bootstrap_states')->insert([
            'bootstrap_key' => 'initial-platform-tender-setup-authority-v1',
            'status' => 'pending',
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    public function down(): void
    {
        if (DB::table('scoped_access_grants')->where('issuance_kind', 'owner-authorized-bootstrap')->exists()) {
            throw new LogicException('Cannot roll back Tender setup bootstrap storage after an owner-authorized bootstrap grant exists.');
        }

        DB::statement('ALTER TABLE scoped_access_grants DROP CHECK scoped_access_grant_grantor_kind_check');
        DB::unprepared('DROP TRIGGER IF EXISTS tender_setup_bootstrap_audits_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS tender_setup_bootstrap_audits_immutable_delete');
        Schema::dropIfExists('tender_setup_bootstrap_audits');
        Schema::dropIfExists('tender_setup_bootstrap_states');

        Schema::table('scoped_access_grants', function (Blueprint $table): void {
            $table->dropColumn('issuance_kind');
            $table->uuid('grantor_customer_account_id')->nullable(false)->change();
        });
    }
};
