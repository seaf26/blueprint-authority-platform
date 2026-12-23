<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Spec 371: HR part 2, attendance of a company's own people. Never read across companies, and no location anywhere.
 * Reasons are encrypted. The history keeps every value a mark ever had, so a correction never hides the old time.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('company_attendance_days', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('project_id')->nullable()->constrained('projects')->restrictOnDelete();
            // The project's id, or "office": a unique key cannot rely on an empty project.
            $table->string('place_key', 36);
            $table->date('day');
            $table->string('state', 10);
            $table->timestamp('closed_at')->nullable();
            $table->uuid('closed_by_account_id')->nullable();
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->unique(['company_id', 'place_key', 'day'], 'company_attendance_days_place_unique');
            $table->index(['company_id', 'state', 'day']);
        });

        Schema::create('company_attendance_marks', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('attendance_day_id')->constrained('company_attendance_days')->restrictOnDelete();
            $table->foreignUuid('person_id')->constrained('company_people')->restrictOnDelete();
            $table->date('day');
            $table->string('status', 10);
            // Clock times in Egypt. A time out that is not after the time in belongs to the next day.
            $table->char('came_at', 5)->nullable();
            $table->char('left_at', 5)->nullable();
            $table->string('source', 10);
            $table->timestamp('saved_on_phone_at')->nullable();
            $table->timestamp('received_at');
            $table->uuid('marked_by_account_id');
            $table->text('reason_encrypted')->nullable();
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->unique(['person_id', 'day'], 'company_attendance_marks_person_day_unique');
        });

        Schema::create('company_attendance_history', function (Blueprint $table): void {
            $table->id();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('mark_id')->constrained('company_attendance_marks')->restrictOnDelete();
            $table->foreignUuid('person_id')->constrained('company_people')->restrictOnDelete();
            $table->string('action', 20);
            $table->string('source', 10);
            $table->json('before')->nullable();
            $table->json('after');
            $table->text('reason_encrypted')->nullable();
            $table->timestamp('saved_on_phone_at')->nullable();
            $table->uuid('actor_account_id');
            $table->timestamp('occurred_at', 6);
            $table->index(['mark_id', 'id']);
            $table->index(['person_id', 'action', 'id']);
        });

        Schema::create('company_attendance_codes', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->string('code', 40);
            $table->foreignUuid('person_id')->constrained('company_people')->restrictOnDelete();
            $table->timestamps();
            $table->unique(['company_id', 'code']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('company_attendance_codes');
        Schema::dropIfExists('company_attendance_history');
        Schema::dropIfExists('company_attendance_marks');
        Schema::dropIfExists('company_attendance_days');
    }
};
