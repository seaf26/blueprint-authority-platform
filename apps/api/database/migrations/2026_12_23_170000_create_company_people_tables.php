<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Spec 368: HR part 1, a company's own people and their papers. Never read across companies. Paper numbers, correction
 * texts and the files themselves are encrypted; the history keeps names of changed fields, never their values.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('company_hr_settings', function (Blueprint $table): void {
            $table->foreignUuid('company_id')->primary()->constrained('companies')->restrictOnDelete();
            $table->boolean('enabled');
            $table->unsignedInteger('record_version');
            $table->uuid('changed_by_account_id');
            $table->timestamps();
        });

        Schema::create('company_people', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('customer_account_id')->nullable()->unique()->constrained('customer_accounts')->restrictOnDelete();
            $table->string('name_ar', 160)->nullable();
            $table->string('name_en', 160)->nullable();
            $table->string('job_ar', 120)->nullable();
            $table->string('job_en', 120)->nullable();
            $table->foreignUuid('project_id')->nullable()->constrained('projects')->restrictOnDelete();
            $table->date('started_on')->nullable();
            $table->date('left_on')->nullable();
            $table->unsignedInteger('record_version');
            $table->uuid('created_by_account_id');
            $table->timestamps();
            $table->index(['company_id', 'left_on']);
        });

        Schema::create('company_person_papers', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('person_id')->constrained('company_people')->restrictOnDelete();
            $table->uuid('series_id')->index();
            $table->string('kind', 30);
            $table->string('title', 120)->nullable();
            $table->boolean('is_safety');
            $table->text('number_encrypted')->nullable();
            $table->date('valid_until')->nullable();
            $table->string('file_name', 200)->nullable();
            $table->string('file_media_type', 40)->nullable();
            $table->unsignedInteger('file_bytes')->nullable();
            $table->char('file_sha256', 64)->nullable();
            $table->string('state', 10);
            $table->unsignedInteger('record_version');
            $table->uuid('created_by_account_id');
            $table->timestamps();
            $table->index(['person_id', 'state']);
            $table->index(['company_id', 'state', 'valid_until']);
        });

        Schema::create('company_person_corrections', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('person_id')->constrained('company_people')->restrictOnDelete();
            $table->text('message_encrypted');
            $table->string('state', 10);
            $table->text('answer_encrypted')->nullable();
            $table->unsignedInteger('record_version');
            $table->timestamp('decided_at')->nullable();
            $table->uuid('decided_by_account_id')->nullable();
            $table->timestamps();
            $table->index(['company_id', 'state']);
        });

        // The running number keeps the order of events even when the clock of the server is set back.
        Schema::create('company_people_history', function (Blueprint $table): void {
            $table->id();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('person_id')->nullable()->constrained('company_people')->restrictOnDelete();
            $table->uuid('paper_id')->nullable();
            $table->string('action', 30);
            $table->json('details')->nullable();
            $table->uuid('actor_account_id');
            $table->timestamp('occurred_at', 6);
            $table->index(['person_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('company_people_history');
        Schema::dropIfExists('company_person_corrections');
        Schema::dropIfExists('company_person_papers');
        Schema::dropIfExists('company_people');
        Schema::dropIfExists('company_hr_settings');
    }
};
