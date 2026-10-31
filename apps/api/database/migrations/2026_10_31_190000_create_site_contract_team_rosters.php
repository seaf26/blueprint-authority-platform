<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_contract_team_rosters', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->uuid('member_id');
            $table->unsignedInteger('team_version');
            $table->string('name', 240);
            $table->string('role', 120);
            $table->string('qualification', 255);
            $table->string('professional_body', 255)->nullable();
            $table->string('registration_no', 128)->nullable();
            $table->unsignedSmallInteger('years_experience');
            $table->json('project_experience');
            $table->json('source_ref');
            $table->timestampTz('created_at');
            $table->unique(['contract_id', 'member_id', 'team_version'], 'site_contract_roster_member_version_unique');
            $table->index(['contract_id', 'company_id'], 'site_contract_roster_scope_idx');
        });

        if (DB::connection()->getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER site_contract_team_rosters_immutable_update BEFORE UPDATE ON site_contract_team_rosters BEGIN SELECT RAISE(ABORT, 'Accepted Site team roster is immutable'); END");
            DB::unprepared("CREATE TRIGGER site_contract_team_rosters_immutable_delete BEFORE DELETE ON site_contract_team_rosters BEGIN SELECT RAISE(ABORT, 'Accepted Site team roster is immutable'); END");
        } else {
            DB::unprepared("CREATE TRIGGER site_contract_team_rosters_immutable_update BEFORE UPDATE ON site_contract_team_rosters FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Accepted Site team roster is immutable'");
            DB::unprepared("CREATE TRIGGER site_contract_team_rosters_immutable_delete BEFORE DELETE ON site_contract_team_rosters FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Accepted Site team roster is immutable'");
        }
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS site_contract_team_rosters_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS site_contract_team_rosters_immutable_delete');
        Schema::dropIfExists('site_contract_team_rosters');
    }
};
