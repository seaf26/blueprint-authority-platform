<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('contracts', function (Blueprint $table): void {
            // Money terms agreed from the Letter of Award; editable only while the contract is a Draft.
            // The completion date already exists (completion_date + completion_date_source_ref, used by the programme workflow).
            $table->char('currency', 3)->nullable();
            $table->unsignedSmallInteger('retention_basis_points')->default(0);
            $table->unsignedSmallInteger('payment_period_days')->nullable();
        });

        Schema::table('contract_work_items', function (Blueprint $table): void {
            $table->unsignedBigInteger('unit_rate_minor')->nullable()->after('contracted_quantity');
        });

        // Quantity and rate stay freely editable while the contract is a Draft and become immutable once it is signed.
        DB::unprepared('DROP TRIGGER IF EXISTS contract_work_item_signed_quantity_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS contract_work_item_signed_quantity_immutable_delete');
        DB::unprepared("CREATE TRIGGER contract_work_item_signed_quantity_immutable_update BEFORE UPDATE ON contract_work_items FOR EACH ROW BEGIN IF (NOT (NEW.contracted_quantity <=> OLD.contracted_quantity) OR NOT (NEW.unit_rate_minor <=> OLD.unit_rate_minor)) AND (SELECT state FROM contracts WHERE id = OLD.contract_id) <> 'Draft' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Signed Contract work-item quantity and rate are immutable'; END IF; END");
        DB::unprepared("CREATE TRIGGER contract_work_item_signed_quantity_immutable_delete BEFORE DELETE ON contract_work_items FOR EACH ROW BEGIN IF (SELECT state FROM contracts WHERE id = OLD.contract_id) <> 'Draft' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Signed Contract work items are immutable'; END IF; END");

        // In-app confirmation of the exact contract content (terms file, money terms and every BOQ line).
        Schema::create('contract_signatures', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->unsignedInteger('business_version');
            $table->string('role_reference', 64);
            $table->uuid('customer_account_id');
            $table->foreign('customer_account_id', 'contract_signature_account_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->uuid('company_id');
            $table->foreign('company_id', 'contract_signature_company_fk')->references('id')->on('companies')->restrictOnDelete();
            $table->char('content_digest', 64);
            $table->timestampTz('confirmed_at');
            $table->timestampTz('created_at');
            $table->unique(['contract_id', 'business_version', 'role_reference'], 'contract_signature_once_per_role');
        });
        DB::unprepared("CREATE TRIGGER contract_signatures_immutable_update BEFORE UPDATE ON contract_signatures FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Contract signatures are append only'");
        DB::unprepared("CREATE TRIGGER contract_signatures_immutable_delete BEFORE DELETE ON contract_signatures FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Contract signatures are append only'");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS contract_signatures_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS contract_signatures_immutable_delete');
        Schema::dropIfExists('contract_signatures');
        DB::unprepared('DROP TRIGGER IF EXISTS contract_work_item_signed_quantity_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS contract_work_item_signed_quantity_immutable_delete');
        DB::unprepared("CREATE TRIGGER contract_work_item_signed_quantity_immutable_update BEFORE UPDATE ON contract_work_items FOR EACH ROW BEGIN IF NOT (NEW.contracted_quantity <=> OLD.contracted_quantity) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Signed Contract work-item quantity is immutable'; END IF; END");
        DB::unprepared("CREATE TRIGGER contract_work_item_signed_quantity_immutable_delete BEFORE DELETE ON contract_work_items FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Signed Contract work items are immutable'");
        Schema::table('contract_work_items', function (Blueprint $table): void {
            $table->dropColumn('unit_rate_minor');
        });
        Schema::table('contracts', function (Blueprint $table): void {
            $table->dropColumn(['currency', 'retention_basis_points', 'payment_period_days']);
        });
    }
};
