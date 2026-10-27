<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_opening_configurations', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->unsignedInteger('business_version');
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->uuid('chair_customer_account_id');
            $table->unsignedInteger('required_attendance');
            $table->timestampTz('opening_at');
            $table->uuid('configured_by_customer_account_id');
            $table->foreign('chair_customer_account_id', 'tender_opening_chair_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->foreign('configured_by_customer_account_id', 'tender_opening_configurer_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->timestampTz('created_at');
            $table->unique(['tender_package_id', 'business_version'], 'tender_opening_configuration_version_unique');
            $table->index(['tender_package_id', 'business_version'], 'tender_open_cfg_tender_version_idx');
        });

        Schema::create('tender_opening_committee_members', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('opening_configuration_id');
            $table->uuid('customer_account_id');
            $table->foreign('customer_account_id', 'tender_opening_member_account_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->foreign('opening_configuration_id', 'tender_opening_member_config_fk')->references('id')->on('tender_opening_configurations')->restrictOnDelete();
            $table->string('role_reference', 64);
            $table->timestampTz('created_at');
            $table->unique(['opening_configuration_id', 'customer_account_id'], 'tender_opening_member_unique');
        });

        Schema::create('tender_opening_attendance', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('opening_configuration_id');
            $table->uuid('tender_package_id');
            $table->uuid('customer_account_id');
            $table->foreignId('checked_in_by_user_id');
            $table->string('role_reference', 64);
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('checked_in_at');
            $table->timestampTz('created_at');
            $table->foreign('opening_configuration_id', 'tender_open_attendance_cfg_fk')->references('id')->on('tender_opening_configurations')->restrictOnDelete();
            $table->foreign('tender_package_id', 'tender_open_attendance_package_fk')->references('id')->on('tender_packages')->restrictOnDelete();
            $table->foreign('customer_account_id', 'tender_open_attendance_account_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->foreign('checked_in_by_user_id', 'tender_open_attendance_user_fk')->references('id')->on('users')->restrictOnDelete();
            $table->unique(['opening_configuration_id', 'customer_account_id'], 'tender_open_attendee_once');
        });

        $driver = DB::connection()->getDriverName();
        foreach (['tender_opening_configurations', 'tender_opening_committee_members', 'tender_opening_attendance'] as $tableName) {
            if ($driver === 'sqlite') {
                DB::unprepared("CREATE TRIGGER {$tableName}_immutable_update BEFORE UPDATE ON {$tableName} BEGIN SELECT RAISE(ABORT, 'Tender opening configuration history is immutable'); END");
                DB::unprepared("CREATE TRIGGER {$tableName}_immutable_delete BEFORE DELETE ON {$tableName} BEGIN SELECT RAISE(ABORT, 'Tender opening configuration history is immutable'); END");
            } else {
                DB::unprepared("CREATE TRIGGER {$tableName}_immutable_update BEFORE UPDATE ON {$tableName} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender opening configuration history is immutable'");
                DB::unprepared("CREATE TRIGGER {$tableName}_immutable_delete BEFORE DELETE ON {$tableName} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender opening configuration history is immutable'");
            }
        }
    }

    public function down(): void
    {
        foreach (['tender_opening_configurations', 'tender_opening_committee_members'] as $tableName) {
            DB::unprepared("DROP TRIGGER IF EXISTS {$tableName}_immutable_update");
            DB::unprepared("DROP TRIGGER IF EXISTS {$tableName}_immutable_delete");
        }
        foreach (['tender_opening_attendance'] as $tableName) {
            DB::unprepared("DROP TRIGGER IF EXISTS {$tableName}_immutable_update");
            DB::unprepared("DROP TRIGGER IF EXISTS {$tableName}_immutable_delete");
        }
        Schema::dropIfExists('tender_opening_attendance');
        Schema::dropIfExists('tender_opening_committee_members');
        Schema::dropIfExists('tender_opening_configurations');
    }
};
