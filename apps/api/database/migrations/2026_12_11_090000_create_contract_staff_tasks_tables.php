<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Staff tasks on a contract's site (owner decision 11 Dec 2026): a site manager (consultant resident engineer or
 * contractor site manager) gives a task to one of their own company's site staff, who marks it done. Files given with
 * the task or sent back with the result are kept as controlled evidence and listed here; every change is a history row.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('contract_staff_tasks', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('project_id');
            $table->uuid('contract_id');
            $table->uuid('company_id');
            $table->unsignedInteger('task_number');
            $table->string('title', 200);
            $table->text('notes')->nullable();
            $table->date('due_date')->nullable();
            $table->string('link_label', 200)->nullable();
            $table->string('link_href', 500)->nullable();
            $table->uuid('assigned_to_customer_account_id');
            $table->uuid('assigned_by_customer_account_id');
            $table->string('status', 20);
            $table->text('done_note')->nullable();
            $table->timestamp('done_at')->nullable();
            $table->unsignedInteger('record_version')->default(1);
            $table->timestamps();
            $table->unique(['contract_id', 'company_id', 'task_number'], 'staff_tasks_number_unique');
            $table->index(['contract_id', 'company_id', 'status'], 'staff_tasks_company_status_index');
            $table->index(['assigned_to_customer_account_id', 'status'], 'staff_tasks_assignee_status_index');
        });
        Schema::create('contract_staff_task_files', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('task_id')->index();
            $table->uuid('file_version_id')->unique();
            $table->string('kind', 20);
            $table->string('filename', 255);
            $table->uuid('by_customer_account_id');
            $table->timestamp('added_at', 6);
        });
        Schema::create('contract_staff_task_events', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('task_id');
            // Order of the entries in one task's history; times can tie within a second.
            $table->unsignedInteger('sequence');
            $table->unique(['task_id', 'sequence'], 'staff_task_events_sequence_unique');
            $table->uuid('contract_id');
            $table->string('action', 20);
            $table->json('details');
            $table->uuid('by_customer_account_id');
            $table->timestamp('occurred_at', 6);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('contract_staff_task_events');
        Schema::dropIfExists('contract_staff_task_files');
        Schema::dropIfExists('contract_staff_tasks');
    }
};
