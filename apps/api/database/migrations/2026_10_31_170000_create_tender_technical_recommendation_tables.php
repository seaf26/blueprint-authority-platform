<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** @var list<string> */
    private const TABLES = ['tender_technical_recommendation_decisions', 'tender_technical_recommendation_items', 'tender_technical_recommendations'];

    public function up(): void
    {
        Schema::create('tender_technical_recommendations', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->foreignUuid('configuration_id')->constrained('tender_evaluation_configurations')->restrictOnDelete();
            $table->uuid('created_by_customer_account_id');
            $table->foreign('created_by_customer_account_id', 'ttr_creator_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->unsignedInteger('package_business_version');
            $table->unsignedInteger('configuration_business_version');
            $table->unsignedInteger('recommendation_version');
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('created_at');
            $table->unique(['tender_package_id', 'configuration_id', 'recommendation_version'], 'tender_technical_recommendation_version_unique');
        });

        Schema::create('tender_technical_recommendation_items', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('recommendation_id')->constrained('tender_technical_recommendations', 'id', 'ttri_recommendation_fk')->restrictOnDelete();
            $table->foreignUuid('sealed_bid_id')->constrained('tender_sealed_bids', 'id', 'ttri_bid_fk')->restrictOnDelete();
            $table->foreignUuid('assessment_id')->constrained('tender_technical_assessments', 'id', 'ttri_assessment_fk')->restrictOnDelete();
            $table->unsignedInteger('bid_business_version');
            $table->unsignedInteger('assessment_version');
            $table->unsignedInteger('position');
            $table->string('disposition', 32);
            $table->text('rationale');
            $table->timestampTz('created_at');
            $table->unique(['recommendation_id', 'sealed_bid_id'], 'tender_technical_recommendation_bid_unique');
            $table->unique(['recommendation_id', 'position'], 'tender_technical_recommendation_position_unique');
        });

        Schema::create('tender_technical_recommendation_decisions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('recommendation_id')->unique('ttrd_rec_unique')->constrained('tender_technical_recommendations', 'id', 'ttrd_recommendation_fk')->restrictOnDelete();
            $table->uuid('decided_by_customer_account_id');
            $table->foreign('decided_by_customer_account_id', 'ttr_decider_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->string('role_reference', 128);
            $table->string('decision', 24);
            $table->text('rationale');
            $table->unsignedInteger('package_business_version');
            $table->unsignedInteger('configuration_business_version');
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('created_at');
        });

        foreach (self::TABLES as $name) {
            if (DB::connection()->getDriverName() === 'sqlite') {
                DB::unprepared("CREATE TRIGGER {$name}_immutable_update BEFORE UPDATE ON {$name} BEGIN SELECT RAISE(ABORT, 'Tender technical recommendation history is immutable'); END");
                DB::unprepared("CREATE TRIGGER {$name}_immutable_delete BEFORE DELETE ON {$name} BEGIN SELECT RAISE(ABORT, 'Tender technical recommendation history is immutable'); END");
            } else {
                DB::unprepared("CREATE TRIGGER {$name}_immutable_update BEFORE UPDATE ON {$name} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender technical recommendation history is immutable'");
                DB::unprepared("CREATE TRIGGER {$name}_immutable_delete BEFORE DELETE ON {$name} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender technical recommendation history is immutable'");
            }
        }
    }

    public function down(): void
    {
        foreach (self::TABLES as $name) {
            DB::unprepared("DROP TRIGGER IF EXISTS {$name}_immutable_update");
            DB::unprepared("DROP TRIGGER IF EXISTS {$name}_immutable_delete");
        }
        // TABLES is deliberately child-to-parent for the immutable triggers. MySQL must drop
        // the referencing decision/item tables before the parent recommendation table.
        foreach (self::TABLES as $name) {
            Schema::dropIfExists($name);
        }
    }
};
