<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_bid_draft_team_members', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('draft_id')->constrained('tender_bid_drafts')->restrictOnDelete();
            $table->string('name', 240);
            $table->string('role', 120);
            $table->foreignUuid('cv_file_version_id')->references('file_version_id')->on('controlled_file_versions')->restrictOnDelete();
            $table->unsignedInteger('cv_version')->default(1);
            $table->string('command_id', 128)->unique();
            $table->timestampTz('created_at');
            $table->unique(['draft_id', 'id'], 'tender_bid_draft_team_member_unique');
            $table->unique(['draft_id', 'cv_file_version_id'], 'tender_bid_draft_team_cv_unique');
        });

        Schema::create('tender_bid_team_members', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('sealed_bid_id')->constrained('tender_sealed_bids')->restrictOnDelete();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->unsignedInteger('bid_version');
            $table->string('name', 240);
            $table->string('role', 120);
            $table->foreignUuid('cv_file_version_id')->references('file_version_id')->on('controlled_file_versions')->restrictOnDelete();
            $table->unsignedInteger('cv_version');
            $table->timestampTz('created_at');
            $table->unique(['sealed_bid_id', 'id'], 'tender_bid_team_member_version_unique');
            $table->unique(['sealed_bid_id', 'cv_file_version_id'], 'tender_bid_team_cv_unique');
            $table->index(['tender_package_id', 'company_id', 'bid_version'], 'tender_bid_team_scope_idx');
        });

        $this->immutable('tender_bid_draft_team_members');
        $this->immutable('tender_bid_team_members');
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS tender_bid_team_members_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS tender_bid_team_members_immutable_delete');
        DB::unprepared('DROP TRIGGER IF EXISTS tender_bid_draft_team_members_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS tender_bid_draft_team_members_immutable_delete');
        Schema::dropIfExists('tender_bid_team_members');
        Schema::dropIfExists('tender_bid_draft_team_members');
    }

    private function immutable(string $table): void
    {
        if (DB::connection()->getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} BEGIN SELECT RAISE(ABORT, 'Tender bid team is immutable'); END");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} BEGIN SELECT RAISE(ABORT, 'Tender bid team is immutable'); END");

            return;
        }
        DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender bid team is immutable'");
        DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender bid team is immutable'");
    }
};
