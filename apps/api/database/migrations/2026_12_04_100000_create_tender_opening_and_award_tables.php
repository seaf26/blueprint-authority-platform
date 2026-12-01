<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** @var list<string> */
    private const APPEND_ONLY = [
        'tender_opening_sessions',
        'tender_opening_session_bids',
        'tender_opening_minutes',
        'tender_opening_minute_confirmations',
        'tender_price_access_audits',
    ];

    public function up(): void
    {
        // One opening per tender: the moment the committee opened the sealed envelopes together.
        Schema::create('tender_opening_sessions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('tender_package_id')->unique()->constrained('tender_packages')->restrictOnDelete();
            $table->uuid('opening_configuration_id');
            $table->foreign('opening_configuration_id', 'tender_opening_session_config_fk')->references('id')->on('tender_opening_configurations')->restrictOnDelete();
            $table->uuid('opened_by_customer_account_id');
            $table->foreign('opened_by_customer_account_id', 'tender_opening_session_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->unsignedInteger('bid_count');
            $table->timestampTz('opened_at');
            $table->timestampTz('created_at');
        });

        // The exact bids (and current financial envelopes) that were opened; later revisions cannot change this set.
        Schema::create('tender_opening_session_bids', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('session_id');
            $table->foreign('session_id', 'tender_opening_session_bid_session_fk')->references('id')->on('tender_opening_sessions')->restrictOnDelete();
            $table->uuid('sealed_bid_id');
            $table->foreign('sealed_bid_id', 'tender_opening_session_bid_bid_fk')->references('id')->on('tender_sealed_bids')->restrictOnDelete();
            $table->uuid('company_id');
            $table->foreign('company_id', 'tender_opening_session_bid_company_fk')->references('id')->on('companies')->restrictOnDelete();
            $table->uuid('financial_envelope_id');
            $table->foreign('financial_envelope_id', 'tender_opening_session_bid_env_fk')->references('id')->on('tender_bid_draft_financial_envelopes')->restrictOnDelete();
            $table->char('content_sha256', 64);
            $table->timestampTz('server_received_at');
            $table->timestampTz('created_at');
            $table->unique(['session_id', 'sealed_bid_id'], 'tender_opening_session_bid_once');
        });

        // Minutes are versioned until every attendee has confirmed the exact latest version.
        Schema::create('tender_opening_minutes', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('session_id');
            $table->foreign('session_id', 'tender_opening_minutes_session_fk')->references('id')->on('tender_opening_sessions')->restrictOnDelete();
            $table->unsignedInteger('version');
            $table->uuid('recorded_by_customer_account_id');
            $table->foreign('recorded_by_customer_account_id', 'tender_opening_minutes_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->json('entries');
            $table->text('notes')->nullable();
            $table->timestampTz('created_at');
            $table->unique(['session_id', 'version'], 'tender_opening_minutes_version_unique');
        });

        Schema::create('tender_opening_minute_confirmations', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('minutes_id');
            $table->foreign('minutes_id', 'tender_opening_confirm_minutes_fk')->references('id')->on('tender_opening_minutes')->restrictOnDelete();
            $table->uuid('customer_account_id');
            $table->foreign('customer_account_id', 'tender_opening_confirm_account_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->timestampTz('confirmed_at');
            $table->timestampTz('created_at');
            $table->unique(['minutes_id', 'customer_account_id'], 'tender_opening_confirm_once');
        });

        // The Owner CEO's award doubles as the Letter of Award; the contractor then accepts or declines it.
        Schema::create('tender_letters_of_award', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->uuid('session_id');
            $table->foreign('session_id', 'tender_loa_session_fk')->references('id')->on('tender_opening_sessions')->restrictOnDelete();
            $table->uuid('minutes_id');
            $table->foreign('minutes_id', 'tender_loa_minutes_fk')->references('id')->on('tender_opening_minutes')->restrictOnDelete();
            $table->uuid('sealed_bid_id');
            $table->foreign('sealed_bid_id', 'tender_loa_bid_fk')->references('id')->on('tender_sealed_bids')->restrictOnDelete();
            $table->uuid('company_id');
            $table->foreign('company_id', 'tender_loa_company_fk')->references('id')->on('companies')->restrictOnDelete();
            $table->unsignedBigInteger('amount_minor');
            $table->char('currency', 3);
            $table->text('reason');
            $table->uuid('awarded_by_customer_account_id');
            $table->foreign('awarded_by_customer_account_id', 'tender_loa_awarder_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->string('state', 16);
            $table->uuid('responded_by_account_id')->nullable();
            $table->foreign('responded_by_account_id', 'tender_loa_responder_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->timestampTz('responded_at')->nullable();
            $table->text('response_reason')->nullable();
            $table->unsignedInteger('business_version')->default(1);
            $table->unsignedInteger('record_version')->default(1);
            $table->timestampTz('awarded_at');
            $table->timestamps();
            $table->index(['tender_package_id', 'state'], 'tender_loa_package_state_idx');
            $table->index(['company_id', 'state'], 'tender_loa_company_state_idx');
        });

        Schema::create('tender_price_access_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('session_id');
            $table->uuid('sealed_bid_id');
            $table->uuid('customer_account_id');
            $table->string('role_reference', 128);
            $table->unsignedBigInteger('byte_count');
            $table->timestampTz('accessed_at');
            $table->timestampTz('created_at');
            $table->index(['session_id', 'sealed_bid_id'], 'tender_price_access_lookup');
        });

        $driver = DB::connection()->getDriverName();
        foreach (self::APPEND_ONLY as $table) {
            if ($driver === 'sqlite') {
                DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} BEGIN SELECT RAISE(ABORT, 'Tender opening records are append only'); END");
                DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} BEGIN SELECT RAISE(ABORT, 'Tender opening records are append only'); END");
            } else {
                DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender opening records are append only'");
                DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender opening records are append only'");
            }
        }
    }

    public function down(): void
    {
        foreach (self::APPEND_ONLY as $table) {
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_update");
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_delete");
        }
        Schema::dropIfExists('tender_price_access_audits');
        Schema::dropIfExists('tender_letters_of_award');
        Schema::dropIfExists('tender_opening_minute_confirmations');
        Schema::dropIfExists('tender_opening_minutes');
        Schema::dropIfExists('tender_opening_session_bids');
        Schema::dropIfExists('tender_opening_sessions');
    }
};
