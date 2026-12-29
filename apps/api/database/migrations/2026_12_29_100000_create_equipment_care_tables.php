<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Spec 376 (owner request 2026-12-29): breakdowns and planned maintenance of a contractor's machines. Private to the
 * contractor's company; no price or cost is kept here.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('equipment_breakdowns', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('machine_id')->constrained('equipment_machines')->restrictOnDelete();
            // The machine again while the breakdown is open, then null: a machine has one open breakdown at most.
            $table->uuid('open_machine_id')->nullable()->unique('equipment_breakdowns_one_open');
            $table->foreignUuid('contract_id')->nullable()->constrained('contracts')->restrictOnDelete(); // null: in the yard
            $table->boolean('rented');
            $table->string('rented_from', 160)->nullable();
            $table->string('state', 8); // open | fixed | off-list
            $table->string('choice', 14)->nullable(); // repair | swap | rental-company
            $table->string('part_note', 300)->nullable();
            $table->timestampTz('stopped_at');
            $table->foreignUuid('reported_by_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->timestampTz('reported_at');
            $table->foreignUuid('closed_by_account_id')->nullable()->constrained('customer_accounts')->restrictOnDelete();
            $table->timestampTz('closed_at')->nullable();
            $table->unsignedInteger('record_version');
            $table->timestampsTz();
            $table->index(['company_id', 'state', 'closed_at'], 'equipment_breakdowns_company_lookup');
            $table->index(['machine_id', 'stopped_at'], 'equipment_breakdowns_machine_lookup');
        });

        Schema::create('equipment_breakdown_steps', function (Blueprint $table): void {
            $table->uuid('id')->primary(); // a report's id is made on the phone, so a resend is never filed twice
            $table->foreignUuid('breakdown_id')->constrained('equipment_breakdowns')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->unsignedSmallInteger('position');
            $table->string('kind', 14); // reported | also-reported | by-hand | repair | swap | rental-company | replaced | time | fixed | off-list
            $table->string('note', 500)->nullable();
            $table->string('detail', 300)->nullable(); // the other machine and project of a replacement, or the part waited for
            $table->foreignUuid('by_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->timestampTz('at');
            $table->timestampTz('saved_on_phone_at')->nullable();
            $table->unique(['breakdown_id', 'position'], 'equipment_breakdown_steps_position');
        });

        Schema::create('equipment_service_plans', function (Blueprint $table): void {
            $table->foreignUuid('machine_id')->primary()->constrained('equipment_machines')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->unsignedSmallInteger('every_hours')->nullable();
            $table->unsignedSmallInteger('every_months')->nullable();
            $table->date('last_service_on');
            $table->decimal('last_service_meter', 9, 1)->nullable();
            $table->foreignUuid('updated_by_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->unsignedInteger('record_version');
            $table->timestampsTz();
            $table->index('company_id', 'equipment_service_plans_company_lookup');
        });

        Schema::create('equipment_services', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('machine_id')->constrained('equipment_machines')->restrictOnDelete();
            $table->string('state', 9); // planned | done | cancelled
            $table->date('from_on')->nullable(); // null: done without a planned day
            $table->date('until_on')->nullable();
            $table->string('note', 300)->nullable();
            $table->foreignUuid('planned_by_account_id')->nullable()->constrained('customer_accounts')->restrictOnDelete();
            $table->timestampTz('planned_at')->nullable();
            $table->date('done_on')->nullable();
            $table->boolean('by_rental_company')->default(false);
            $table->string('done_by', 160)->nullable();
            $table->string('work', 1000)->nullable();
            $table->string('parts_note', 500)->nullable();
            $table->decimal('hour_meter', 9, 1)->nullable();
            $table->foreignUuid('recorded_by_account_id')->nullable()->constrained('customer_accounts')->restrictOnDelete();
            $table->timestampTz('recorded_at')->nullable();
            $table->foreignUuid('corrected_by_account_id')->nullable()->constrained('customer_accounts')->restrictOnDelete();
            $table->timestampTz('corrected_at')->nullable();
            $table->unsignedInteger('record_version');
            $table->timestampsTz();
            $table->index(['machine_id', 'state', 'from_on'], 'equipment_services_machine_lookup');
            $table->index(['company_id', 'state'], 'equipment_services_company_lookup');
        });

        Schema::create('equipment_meter_readings', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('machine_id')->constrained('equipment_machines')->restrictOnDelete();
            $table->decimal('hour_meter', 9, 1);
            $table->foreignUuid('recorded_by_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->timestampTz('recorded_at');
            $table->index(['machine_id', 'recorded_at'], 'equipment_meter_readings_lookup');
        });

        Schema::create('equipment_care_files', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('breakdown_step_id')->nullable()->constrained('equipment_breakdown_steps')->restrictOnDelete();
            $table->foreignUuid('service_id')->nullable()->constrained('equipment_services')->restrictOnDelete();
            $table->string('kind', 5); // photo | voice
            $table->uuid('object_version_id')->unique();
            $table->char('checksum_sha256', 64);
            $table->string('media_type', 60);
            $table->foreignUuid('added_by_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->timestampTz('added_at');
        });

        Schema::table('equipment_bookings', function (Blueprint $table): void {
            // The booking whose work this one took over when its machine stopped.
            $table->foreignUuid('replaces_booking_id')->nullable()->constrained('equipment_bookings')->restrictOnDelete();
        });

        // A machine is stopped exactly while it has an open breakdown, so those marked by hand before today get one.
        foreach (DB::table('equipment_machines')->where('status', 'stopped')->where('on_list', true)->get() as $machine) {
            $id = (string) Str::uuid();
            DB::table('equipment_breakdowns')->insert([
                'id' => $id, 'company_id' => $machine->company_id, 'machine_id' => $machine->id, 'open_machine_id' => $machine->id,
                'contract_id' => $machine->contract_id, 'rented' => $machine->ownership === 'rented', 'rented_from' => $machine->rented_from, 'state' => 'open',
                'stopped_at' => $machine->updated_at, 'reported_by_account_id' => $machine->updated_by_account_id, 'reported_at' => $machine->updated_at,
                'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
            ]);
            DB::table('equipment_breakdown_steps')->insert([
                'id' => (string) Str::uuid(), 'breakdown_id' => $id, 'company_id' => $machine->company_id, 'position' => 1, 'kind' => 'by-hand',
                'by_account_id' => $machine->updated_by_account_id, 'at' => $machine->updated_at,
            ]);
        }
    }

    public function down(): void
    {
        Schema::table('equipment_bookings', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('replaces_booking_id');
        });
        Schema::dropIfExists('equipment_care_files');
        Schema::dropIfExists('equipment_meter_readings');
        Schema::dropIfExists('equipment_services');
        Schema::dropIfExists('equipment_service_plans');
        Schema::dropIfExists('equipment_breakdown_steps');
        Schema::dropIfExists('equipment_breakdowns');
    }
};
