<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // One append-only trail for Design Consultant (project) and Execution Consultant (contract) appointments.
        Schema::create('consultant_appointment_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('kind', 16);
            $table->uuid('appointment_id');
            $table->uuid('project_id');
            $table->uuid('contract_id')->nullable();
            $table->uuid('consultant_company_id');
            $table->string('action', 16);
            $table->uuid('actor_customer_account_id');
            $table->string('role_reference', 128);
            $table->timestampTz('occurred_at');
            $table->timestamps();
            $table->index(['kind', 'appointment_id', 'occurred_at'], 'consultant_appointment_audit_lookup');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('consultant_appointment_audits');
    }
};
