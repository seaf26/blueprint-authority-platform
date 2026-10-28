<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('design_comments', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('drawing_id')->constrained('design_drawings')->restrictOnDelete();
            $table->foreignUuid('revision_id')->constrained('design_drawing_revisions')->restrictOnDelete();
            $table->string('discipline', 32);
            $table->string('classification', 8);
            $table->text('text');
            $table->string('state', 16);
            $table->foreignUuid('author_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('assigned_reviewer_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('assigned_engineer_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->unsignedInteger('record_version');
            $table->unsignedInteger('business_revision');
            $table->uuid('create_command_id')->unique();
            $table->char('create_command_fingerprint', 64);
            $table->timestampTz('recorded_at');
            $table->timestamps();
            $table->index(['project_id', 'state', 'created_at'], 'design_comment_project_state_lookup');
            $table->index(['assigned_reviewer_customer_account_id', 'state'], 'design_comment_reviewer_queue_lookup');
            $table->index(['assigned_engineer_customer_account_id', 'state'], 'design_comment_engineer_queue_lookup');
        });

        Schema::create('design_comment_responses', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('comment_id')->constrained('design_comments')->restrictOnDelete();
            $table->unsignedInteger('cycle_number');
            $table->foreignUuid('author_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->text('text');
            $table->foreignUuid('correcting_revision_id')->nullable()->constrained('design_drawing_revisions')->restrictOnDelete();
            $table->timestampTz('recorded_at');
            $table->timestamps();
            $table->unique(['comment_id', 'cycle_number'], 'design_comment_response_cycle_unique');
        });

        Schema::create('design_comment_commands', function (Blueprint $table): void {
            $table->uuid('command_id')->primary();
            $table->foreignUuid('comment_id')->constrained('design_comments')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });

        Schema::create('design_comment_history', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('comment_id')->constrained('design_comments')->restrictOnDelete();
            $table->unsignedInteger('sequence');
            $table->string('transition', 32);
            $table->string('from_state', 16)->nullable();
            $table->string('to_state', 16);
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->text('explanation')->nullable();
            $table->timestampTz('occurred_at');
            $table->unique(['comment_id', 'sequence'], 'design_comment_history_sequence_unique');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('design_comment_history');
        Schema::dropIfExists('design_comment_commands');
        Schema::dropIfExists('design_comment_responses');
        Schema::dropIfExists('design_comments');
    }
};
