<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Spec 375 (owner request 2026-12-23): bookings of a contractor's machines for its projects, the photo and hour meter of
 * each arrival and return, and the hours, fuel and operator recorded with a daily report. Kept apart from the daily
 * report's own tables, because the owner company and the consultant read those.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('equipment_bookings', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            // Null until the Equipment Manager chooses one.
            $table->foreignUuid('machine_id')->nullable()->constrained('equipment_machines')->restrictOnDelete();
            $table->string('wanted', 120);
            $table->string('purpose', 200)->nullable();
            $table->date('from_on');
            $table->date('until_on');
            $table->string('state', 10); // asked | approved | refused | cancelled | sent | arrived | returned
            $table->string('reason', 300)->nullable();
            $table->foreignUuid('asked_by_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->timestampTz('asked_at');
            $table->foreignUuid('decided_by_account_id')->nullable()->constrained('customer_accounts')->restrictOnDelete();
            $table->timestampTz('decided_at')->nullable();
            $table->foreignUuid('sent_by_account_id')->nullable()->constrained('customer_accounts')->restrictOnDelete();
            $table->timestampTz('sent_at')->nullable();
            $table->unsignedInteger('record_version');
            $table->timestampsTz();
            $table->index(['company_id', 'state', 'from_on'], 'equipment_bookings_company_lookup');
            $table->index(['machine_id', 'state', 'from_on'], 'equipment_bookings_machine_lookup');
            $table->index(['contract_id', 'state'], 'equipment_bookings_contract_lookup');
        });

        Schema::create('equipment_moves', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('booking_id')->constrained('equipment_bookings')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('machine_id')->constrained('equipment_machines')->restrictOnDelete();
            $table->string('kind', 8); // arrival | return
            $table->decimal('hour_meter', 9, 1)->nullable(); // null: the machine has no meter
            $table->string('note', 300)->nullable();
            $table->uuid('object_version_id')->unique();
            $table->char('checksum_sha256', 64);
            $table->string('media_type', 60);
            $table->foreignUuid('recorded_by_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->timestampTz('recorded_at');
            $table->unique(['booking_id', 'kind'], 'equipment_moves_booking_kind_unique');
        });

        // Keyed by the daily report's id with no foreign key: on a phone the sheet is sent just before its report.
        Schema::create('equipment_day_sheets', function (Blueprint $table): void {
            $table->uuid('daily_report_id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->foreignUuid('author_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->unsignedInteger('record_version');
            $table->timestampsTz();
            $table->index(['company_id', 'contract_id'], 'equipment_day_sheets_company_lookup');
        });

        Schema::create('equipment_day_entries', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('daily_report_id');
            $table->foreign('daily_report_id', 'equipment_day_entries_sheet_fk')->references('daily_report_id')->on('equipment_day_sheets')->restrictOnDelete();
            $table->foreignUuid('machine_id')->constrained('equipment_machines')->restrictOnDelete();
            $table->decimal('worked_hours', 4, 2);
            $table->decimal('idle_hours', 4, 2);
            $table->decimal('fuel_litres', 7, 1);
            $table->string('operator_name', 160)->nullable();
            // The HR record the name was picked from, when HR is on.
            $table->foreignUuid('operator_person_id')->nullable()->constrained('company_people')->restrictOnDelete();
            $table->string('note', 300)->nullable();
            $table->unique(['daily_report_id', 'machine_id'], 'equipment_day_entries_machine_unique');
            $table->index('machine_id', 'equipment_day_entries_machine_lookup');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('equipment_day_entries');
        Schema::dropIfExists('equipment_day_sheets');
        Schema::dropIfExists('equipment_moves');
        Schema::dropIfExists('equipment_bookings');
    }
};
