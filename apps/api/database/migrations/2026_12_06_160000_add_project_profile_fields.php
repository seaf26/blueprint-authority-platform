<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Stitch M1 "Project setup" profile: type, location, budget envelope, site area and GFA. All optional.
        // Owner decision 2026-12-06: the type comes from a fixed list; the budget is shown to the Owner's company only.
        Schema::table('projects', function (Blueprint $table): void {
            $table->unsignedInteger('profile_version')->default(1);
            $table->string('project_type', 32)->nullable();
            $table->string('location', 200)->nullable();
            $table->unsignedBigInteger('budget_minor')->nullable();
            $table->char('budget_currency', 3)->nullable();
            $table->decimal('site_area_m2', 14, 2)->nullable();
            $table->decimal('gfa_m2', 14, 2)->nullable();
        });

        // Each profile change is kept, append-only, with the values before and after, and shown in the activity log.
        Schema::create('project_profile_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->string('role_reference', 64);
            $table->string('action', 64);
            $table->unsignedInteger('profile_version_before');
            $table->unsignedInteger('profile_version_after');
            $table->json('before');
            $table->json('after');
            $table->timestampTz('occurred_at');
            $table->index(['project_id', 'occurred_at'], 'project_profile_audits_project_time');
        });

        if (DB::getDriverName() === 'mysql') {
            DB::unprepared("CREATE TRIGGER project_profile_audits_immutable_update BEFORE UPDATE ON project_profile_audits FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Project profile history is immutable'");
            DB::unprepared("CREATE TRIGGER project_profile_audits_immutable_delete BEFORE DELETE ON project_profile_audits FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Project profile history is immutable'");
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'mysql') {
            DB::unprepared('DROP TRIGGER IF EXISTS project_profile_audits_immutable_update');
            DB::unprepared('DROP TRIGGER IF EXISTS project_profile_audits_immutable_delete');
        }
        Schema::dropIfExists('project_profile_audits');
        Schema::table('projects', function (Blueprint $table): void {
            $table->dropColumn(['profile_version', 'project_type', 'location', 'budget_minor', 'budget_currency', 'site_area_m2', 'gfa_m2']);
        });
    }
};
